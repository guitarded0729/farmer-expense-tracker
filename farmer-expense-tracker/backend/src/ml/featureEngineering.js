/**
 * Feature Engineering & Chronological Dataset Builder for KrishiKhaata ML
 *
 * Extracts only real features available in PostgreSQL / fallback storage.
 * Strictly prevents data leakage: season t features use only seasons < t
 * and pre-season plot context.
 */

export const EXPENSE_CATEGORIES = [
  'seeds',
  'fertilizer',
  'pesticides',
  'labor',
  'tractor_rental',
  'equipment',
  'irrigation',
  'transportation',
  'maintenance',
  'other',
];

export const AREA_TO_ACRES = {
  acres: 1,
  hectares: 2.47105,
  bighas: 0.619,
};

/**
 * Modular schema hooks for future external integrations (NOT populated with fake data).
 */
export const FUTURE_FEATURE_SCHEMA = [
  { key: 'rainfall_mm', group: 'weather', enabled: false, description: 'Historical/forecast seasonal rainfall (mm)' },
  { key: 'avg_temperature_c', group: 'weather', enabled: false, description: 'Mean seasonal temperature (°C)' },
  { key: 'humidity_pct', group: 'weather', enabled: false, description: 'Mean relative humidity (%)' },
  { key: 'mandi_price_index', group: 'market', enabled: false, description: 'Local Mandi crop price index (INR/quintal)' },
  { key: 'soil_ph', group: 'soil', enabled: false, description: 'Plot soil pH measurement' },
];

export function inferSeasonType(seasonName = '') {
  const s = String(seasonName).toLowerCase();
  if (/kharif|monsoon/.test(s)) return 'kharif';
  if (/rabi|winter/.test(s)) return 'rabi';
  if (/zaid|summer/.test(s)) return 'summer';
  return 'other';
}

export function inferSeasonYear(seasonName = '', fallbackDate = null) {
  const s = String(seasonName || '');
  const match4 = s.match(/\b(20\d{2}|19\d{2})\b/);
  if (match4) return Number(match4[1]);

  const match2 = s.match(/\b(\d{2})\b/);
  if (match2) {
    const yy = Number(match2[1]);
    if (yy >= 15 && yy <= 50) return 2000 + yy;
  }

  if (fallbackDate) {
    const d = new Date(fallbackDate);
    if (!Number.isNaN(d.getTime())) return d.getUTCFullYear();
  }
  return null;
}

function normalizeCrop(cropStr) {
  if (!cropStr || typeof cropStr !== 'string') return 'unknown';
  const c = cropStr.trim().toLowerCase();
  if (!c) return 'unknown';
  if (c.includes('basmati') || c.includes('rice') || c.includes('paddy')) return 'rice';
  if (c.includes('wheat')) return 'wheat';
  if (c.includes('cotton')) return 'cotton';
  if (c.includes('sugarcane')) return 'sugarcane';
  if (c.includes('maize') || c.includes('corn')) return 'maize';
  return c.slice(0, 32);
}

function getPlotContextForSeason(farmerFields, seasonId, seasonOrderMap, targetSeasonOrder, fallbackCrop) {
  if (!farmerFields.length) {
    return {
      plotAreaAcres: 0,
      plotCount: 0,
      areaUnit: 'none',
      cropType: normalizeCrop(fallbackCrop),
    };
  }

  // Prefer plots mapped to target season; otherwise plots mapped to prior seasons or unmapped
  const exactPlots = farmerFields.filter((f) => f.season_id === seasonId || f.seasonId === seasonId);
  const eligiblePlots =
    exactPlots.length > 0
      ? exactPlots
      : farmerFields.filter((f) => {
          const sid = f.season_id || f.seasonId;
          if (!sid) return true;
          const ord = seasonOrderMap.get(sid);
          return ord !== undefined && ord <= targetSeasonOrder;
        });

  const chosen = eligiblePlots.length > 0 ? eligiblePlots : farmerFields;
  let totalAcres = 0;
  const unitCounts = {};
  const cropCounts = {};

  for (const f of chosen) {
    const area = Number(f.area || 0);
    const unit = String(f.area_unit || f.areaUnit || 'acres').toLowerCase();
    const factor = AREA_TO_ACRES[unit] || 1;
    if (Number.isFinite(area) && area > 0) {
      totalAcres += area * factor;
    }
    unitCounts[unit] = (unitCounts[unit] || 0) + 1;
    const normC = normalizeCrop(f.crop);
    if (normC !== 'unknown') {
      cropCounts[normC] = (cropCounts[normC] || 0) + 1;
    }
  }

  const topUnit = Object.entries(unitCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'acres';
  const topCrop = Object.entries(cropCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || normalizeCrop(fallbackCrop);

  return {
    plotAreaAcres: Math.round(totalAcres * 100) / 100,
    plotCount: chosen.length,
    areaUnit: topUnit,
    cropType: topCrop,
  };
}

/**
 * Aggregate raw DB rows into per-farmer ordered seasonal summaries.
 */
export function buildFarmerSeasonSummaries({ farmers = [], seasons = [], fields = [], transactions = [] }) {
  const sortedSeasons = [...seasons].sort(
    (a, b) => Number(a.sort_order ?? a.order ?? 0) - Number(b.sort_order ?? b.order ?? 0)
  );
  const seasonOrderMap = new Map(sortedSeasons.map((s, idx) => [s.id, Number(s.sort_order ?? s.order ?? idx + 1)]));

  const farmerSummaries = new Map();

  for (const farmer of farmers) {
    const fId = farmer.id;
    const farmerTxs = transactions.filter((t) => (t.farmer_id || t.farmerId) === fId);
    const farmerFields = fields.filter((f) => (f.farmer_id || f.farmerId) === fId);

    const activeSeasons = [];

    for (const season of sortedSeasons) {
      const sTxs = farmerTxs.filter((t) => (t.season_id || t.seasonId) === season.id);
      const expenseTxs = sTxs.filter((t) => t.type === 'expense');
      const incomeTxs = sTxs.filter((t) => t.type === 'income');

      const totalExpense = expenseTxs.reduce((sum, t) => sum + Number(t.amount || 0), 0);
      if (totalExpense <= 0) continue;

      const totalIncome = incomeTxs.reduce((sum, t) => sum + Number(t.amount || 0), 0);
      const byCategory = {};
      for (const cat of EXPENSE_CATEGORIES) byCategory[cat] = 0;

      const cropFreq = {};
      let earliestDate = null;

      for (const tx of expenseTxs) {
        const cat = EXPENSE_CATEGORIES.includes(tx.category) ? tx.category : 'other';
        byCategory[cat] += Number(tx.amount || 0);
        const normC = normalizeCrop(tx.crop);
        if (normC !== 'unknown') cropFreq[normC] = (cropFreq[normC] || 0) + 1;
        if (tx.date && (!earliestDate || tx.date < earliestDate)) earliestDate = tx.date;
      }

      const dominantTxCrop = Object.entries(cropFreq).sort((a, b) => b[1] - a[1])[0]?.[0] || 'unknown';
      const order = Number(season.sort_order ?? season.order ?? activeSeasons.length + 1);
      const plotCtx = getPlotContextForSeason(farmerFields, season.id, seasonOrderMap, order, dominantTxCrop);

      activeSeasons.push({
        farmerId: fId,
        farmerName: farmer.name,
        seasonId: season.id,
        seasonName: season.name,
        order,
        seasonType: inferSeasonType(season.name),
        seasonYear: inferSeasonYear(season.name, earliestDate || season.created_at),
        totalExpense: Math.round(totalExpense * 100) / 100,
        totalIncome: Math.round(totalIncome * 100) / 100,
        byCategory,
        dominantCrop: dominantTxCrop !== 'unknown' ? dominantTxCrop : plotCtx.cropType,
        plotAreaAcres: plotCtx.plotAreaAcres,
        plotCount: plotCtx.plotCount,
        areaUnit: plotCtx.areaUnit,
        earliestDate: earliestDate || season.created_at || null,
      });
    }

    farmerSummaries.set(fId, activeSeasons);
  }

  return { sortedSeasons, seasonOrderMap, farmerSummaries };
}

function buildFeatureRawObject(priorSeasons, targetMeta) {
  const count = priorSeasons.length;
  const last = priorSeasons[count - 1];
  const prev2 = count >= 2 ? priorSeasons[count - 2] : null;

  const avgExpense = priorSeasons.reduce((s, r) => s + r.totalExpense, 0) / count;
  const avgIncome = priorSeasons.reduce((s, r) => s + r.totalIncome, 0) / count;
  const expenseTrend = prev2 ? last.totalExpense - prev2.totalExpense : 0;

  return {
    prev_total_expense: last.totalExpense,
    hist_avg_expense: Math.round(avgExpense * 100) / 100,
    prev_expense_trend: Math.round(expenseTrend * 100) / 100,
    prev_seeds_expense: last.byCategory.seeds || 0,
    prev_fertilizer_expense: last.byCategory.fertilizer || 0,
    prev_pesticides_expense: last.byCategory.pesticides || 0,
    prev_labor_expense: last.byCategory.labor || 0,
    prev_machinery_expense: (last.byCategory.tractor_rental || 0) + (last.byCategory.equipment || 0),
    prev_irrigation_expense: last.byCategory.irrigation || 0,
    prev_transportation_expense: last.byCategory.transportation || 0,
    prev_other_expense: (last.byCategory.maintenance || 0) + (last.byCategory.other || 0),
    prev_income_total: last.totalIncome,
    hist_avg_income: Math.round(avgIncome * 100) / 100,
    plot_area_acres: targetMeta.plotAreaAcres,
    plot_count: targetMeta.plotCount,
    season_number: count + 1,
    prev_seasons_count: count,
    season_year: targetMeta.seasonYear,
    crop_type: targetMeta.cropType || last.dominantCrop || 'unknown',
    area_unit: targetMeta.areaUnit || last.areaUnit || 'none',
    season_type: targetMeta.seasonType || 'other',
  };
}

/**
 * Build supervised chronological training samples across farmers (no future leakage).
 */
export function buildTrainingSamples({ farmers = [], seasons = [], fields = [], transactions = [] }, targetFarmerId = null) {
  const { farmerSummaries, sortedSeasons, seasonOrderMap } = buildFarmerSeasonSummaries({
    farmers,
    seasons,
    fields,
    transactions,
  });

  const samples = [];
  for (const [fId, activeSeasons] of farmerSummaries.entries()) {
    if (targetFarmerId && fId !== targetFarmerId) continue;
    if (activeSeasons.length < 2) continue;

    for (let i = 1; i < activeSeasons.length; i++) {
      const prior = activeSeasons.slice(0, i);
      const target = activeSeasons[i];

      const rawFeatures = buildFeatureRawObject(prior, {
        plotAreaAcres: target.plotAreaAcres,
        plotCount: target.plotCount,
        seasonYear: target.seasonYear,
        cropType: target.dominantCrop,
        areaUnit: target.areaUnit,
        seasonType: target.seasonType,
      });

      samples.push({
        farmerId: fId,
        seasonId: target.seasonId,
        seasonName: target.seasonName,
        seasonOrder: target.order,
        sortTimestamp: target.earliestDate ? new Date(target.earliestDate).getTime() : target.order,
        rawFeatures,
        targetTotal: target.totalExpense,
        targetByCategory: { ...target.byCategory },
      });
    }
  }

  // Chronological order across dataset for time-series split integrity
  samples.sort((a, b) => a.seasonOrder - b.seasonOrder || a.sortTimestamp - b.sortTimestamp);

  return {
    samples,
    farmerSummaries,
    sortedSeasons,
    seasonOrderMap,
  };
}

/**
 * Build next-season prediction sample for a specific farmer using strictly past data.
 */
export function buildNextSeasonSample({ farmers = [], seasons = [], fields = [], transactions = [] }, farmerId) {
  const { farmerSummaries, sortedSeasons, seasonOrderMap } = buildFarmerSeasonSummaries({
    farmers,
    seasons,
    fields,
    transactions,
  });

  const activeSeasons = farmerSummaries.get(farmerId) || [];
  if (activeSeasons.length === 0) return null;

  const farmerFields = fields.filter((f) => (f.farmer_id || f.farmerId) === farmerId);
  const lastSeason = activeSeasons[activeSeasons.length - 1];
  const nextOrder = (sortedSeasons[sortedSeasons.length - 1]?.sort_order ?? sortedSeasons.length) + 1;
  const plotCtx = getPlotContextForSeason(farmerFields, null, seasonOrderMap, nextOrder, lastSeason.dominantCrop);

  const nextYear = lastSeason.seasonYear ? lastSeason.seasonYear + (lastSeason.seasonType === 'rabi' ? 1 : 0) : new Date().getFullYear();

  const rawFeatures = buildFeatureRawObject(activeSeasons, {
    plotAreaAcres: plotCtx.plotAreaAcres || lastSeason.plotAreaAcres,
    plotCount: plotCtx.plotCount || lastSeason.plotCount,
    seasonYear: nextYear,
    cropType: plotCtx.cropType !== 'unknown' ? plotCtx.cropType : lastSeason.dominantCrop,
    areaUnit: plotCtx.areaUnit !== 'none' ? plotCtx.areaUnit : lastSeason.areaUnit,
    seasonType: lastSeason.seasonType === 'kharif' ? 'rabi' : lastSeason.seasonType === 'rabi' ? 'kharif' : 'other',
  });

  return {
    rawFeatures,
    activeSeasons,
    lastSeason,
  };
}

const NUMERIC_FEATURE_KEYS = [
  'prev_total_expense',
  'hist_avg_expense',
  'prev_expense_trend',
  'prev_seeds_expense',
  'prev_fertilizer_expense',
  'prev_pesticides_expense',
  'prev_labor_expense',
  'prev_machinery_expense',
  'prev_irrigation_expense',
  'prev_transportation_expense',
  'prev_other_expense',
  'prev_income_total',
  'hist_avg_income',
  'plot_area_acres',
  'plot_count',
  'season_number',
  'prev_seasons_count',
  'season_year',
];

function median(nums, fallback = 0) {
  const valid = nums.filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (!valid.length) return fallback;
  const mid = Math.floor(valid.length / 2);
  return valid.length % 2 === 0 ? (valid[mid - 1] + valid[mid]) / 2 : valid[mid];
}

export function fitFeatureEncoder(samples) {
  const cropSet = new Set();
  const areaUnitSet = new Set(['acres', 'hectares', 'bighas', 'none']);
  const seasonTypeSet = new Set(['kharif', 'rabi', 'summer', 'other']);

  const years = [];
  const areas = [];

  for (const s of samples) {
    const f = s.rawFeatures;
    if (f.crop_type && f.crop_type !== 'unknown') cropSet.add(f.crop_type);
    if (f.area_unit) areaUnitSet.add(f.area_unit);
    if (f.season_type) seasonTypeSet.add(f.season_type);
    if (typeof f.season_year === 'number' && Number.isFinite(f.season_year)) years.push(f.season_year);
    if (typeof f.plot_area_acres === 'number' && Number.isFinite(f.plot_area_acres)) areas.push(f.plot_area_acres);
  }

  const cropCategories = Array.from(cropSet).sort().slice(0, 8);
  const areaUnitCategories = Array.from(areaUnitSet).sort();
  const seasonTypeCategories = Array.from(seasonTypeSet).sort();

  const featureNames = [
    ...NUMERIC_FEATURE_KEYS,
    ...cropCategories.map((c) => `crop_${c}`),
    ...areaUnitCategories.map((u) => `area_unit_${u}`),
    ...seasonTypeCategories.map((st) => `season_type_${st}`),
  ];

  return {
    numericKeys: NUMERIC_FEATURE_KEYS,
    cropCategories,
    areaUnitCategories,
    seasonTypeCategories,
    medians: {
      season_year: median(years, new Date().getFullYear()),
      plot_area_acres: median(areas, 0),
    },
    featureNames,
  };
}

export function transformRawFeatures(rawFeatures, encoder) {
  const vec = [];
  for (const key of encoder.numericKeys) {
    let val = rawFeatures[key];
    if (val === null || val === undefined || !Number.isFinite(Number(val))) {
      val = encoder.medians[key] ?? 0;
    }
    vec.push(Number(val));
  }

  for (const c of encoder.cropCategories) {
    vec.push(rawFeatures.crop_type === c ? 1 : 0);
  }
  for (const u of encoder.areaUnitCategories) {
    vec.push(rawFeatures.area_unit === u ? 1 : 0);
  }
  for (const st of encoder.seasonTypeCategories) {
    vec.push(rawFeatures.season_type === st ? 1 : 0);
  }

  return vec;
}

export function transformSamples(samples, encoder) {
  const X = samples.map((s) => transformRawFeatures(s.rawFeatures, encoder));
  return { X, featureNames: encoder.featureNames };
}
