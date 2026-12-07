/**
 * Isolated Synthetic Agricultural Dataset Generator for KrishiKhaata ML Testing
 *
 * STRICTLY ISOLATED FROM PRODUCTION POSTGRESQL AND REAL FARMER RECORDS.
 * Generates 12 farmers x 2 plots x 8 consecutive seasons (192 plot-season observations,
 * 96 farmer-season observations, 84 farmer transitions / 168 plot transitions)
 * with realistic Indian agricultural expense categories, crops, plot units, and
 * nonlinear agronomic cost dynamics using a deterministic seed.
 */

import { createRng } from '../randomForest.js';
import { AREA_TO_ACRES } from '../featureEngineering.js';

export const SYNTHETIC_SEED = 20261207;

const FARMER_PROFILES = [
  { name: 'Sim Farmer 01 (Rajesh Patidar)', region: 'Malwa, MP', baseScale: 0.94, intensity: 0.95, rotation: 'soybean_wheat' },
  { name: 'Sim Farmer 02 (Harpreet Gill)', region: 'Ludhiana, PB', baseScale: 1.18, intensity: 1.16, rotation: 'rice_wheat' },
  { name: 'Sim Farmer 03 (Suresh Deshmukh)', region: 'Vidarbha, MH', baseScale: 1.02, intensity: 1.04, rotation: 'cotton_wheat' },
  { name: 'Sim Farmer 04 (Mahesh Yadav)', region: 'Varanasi, UP', baseScale: 0.88, intensity: 0.90, rotation: 'rice_maize' },
  { name: 'Sim Farmer 05 (Devendra Choudhary)', region: 'Karnal, HR', baseScale: 1.14, intensity: 1.10, rotation: 'rice_wheat' },
  { name: 'Sim Farmer 06 (Anirban Mondal)', region: 'Bardhaman, WB', baseScale: 0.86, intensity: 0.92, rotation: 'rice_maize' },
  { name: 'Sim Farmer 07 (Prakash Solanki)', region: 'Rajkot, GJ', baseScale: 1.08, intensity: 1.07, rotation: 'cotton_wheat' },
  { name: 'Sim Farmer 08 (Ramesh Kulkarni)', region: 'Kolhapur, MH', baseScale: 1.22, intensity: 1.18, rotation: 'sugarcane_maize' },
  { name: 'Sim Farmer 09 (Vijay Verma)', region: 'Indore, MP', baseScale: 0.96, intensity: 0.98, rotation: 'maize_wheat' },
  { name: 'Sim Farmer 10 (Gurmeet Sandhu)', region: 'Patiala, PB', baseScale: 1.16, intensity: 1.12, rotation: 'rice_wheat' },
  { name: 'Sim Farmer 11 (Santosh Tiwari)', region: 'Rewa, MP', baseScale: 0.83, intensity: 0.86, rotation: 'maize_wheat' },
  { name: 'Sim Farmer 12 (Nitin Bhosale)', region: 'Satara, MH', baseScale: 1.05, intensity: 1.03, rotation: 'sugarcane_wheat' },
];

const SEASONS_DEF = [
  { id: 'syn-s1', name: 'Kharif 2022', sort_order: 1, type: 'kharif', year: 2022, month: '07', inflation: 1.00 },
  { id: 'syn-s2', name: 'Rabi 2022', sort_order: 2, type: 'rabi', year: 2022, month: '11', inflation: 1.03 },
  { id: 'syn-s3', name: 'Kharif 2023', sort_order: 3, type: 'kharif', year: 2023, month: '07', inflation: 1.06 },
  { id: 'syn-s4', name: 'Rabi 2023', sort_order: 4, type: 'rabi', year: 2023, month: '11', inflation: 1.09 },
  { id: 'syn-s5', name: 'Kharif 2024', sort_order: 5, type: 'kharif', year: 2024, month: '07', inflation: 1.13 },
  { id: 'syn-s6', name: 'Rabi 2024', sort_order: 6, type: 'rabi', year: 2024, month: '11', inflation: 1.16 },
  { id: 'syn-s7', name: 'Kharif 2025', sort_order: 7, type: 'kharif', year: 2025, month: '07', inflation: 1.20 },
  { id: 'syn-s8', name: 'Rabi 2025', sort_order: 8, type: 'rabi', year: 2025, month: '11', inflation: 1.24 },
];

const CROP_PARAMS = {
  rice: { seedRate: 2150, fertRate: 3600, pestRate: 1650, laborRate: 4900, tractorRate: 2100, irrigRate: 3400, transRate: 1150, otherRate: 850, revPerAcre: 34500 },
  wheat: { seedRate: 1850, fertRate: 3250, pestRate: 1100, laborRate: 3300, tractorRate: 2450, irrigRate: 2150, transRate: 1100, otherRate: 780, revPerAcre: 31000 },
  cotton: { seedRate: 2550, fertRate: 3900, pestRate: 3350, laborRate: 5400, tractorRate: 1950, irrigRate: 2300, transRate: 1250, otherRate: 920, revPerAcre: 39500 },
  sugarcane: { seedRate: 5200, fertRate: 5600, pestRate: 2100, laborRate: 7600, tractorRate: 2900, irrigRate: 4800, transRate: 2400, otherRate: 1350, revPerAcre: 64000 },
  maize: { seedRate: 1700, fertRate: 2700, pestRate: 1350, laborRate: 3000, tractorRate: 1850, irrigRate: 1600, transRate: 950, otherRate: 700, revPerAcre: 27000 },
};

function selectCropForPlot(rotation, seasonType, plotIdx) {
  // Primary and secondary plots can differ slightly in cropping choice
  if (rotation === 'rice_wheat') {
    if (seasonType === 'kharif') return plotIdx === 0 ? 'rice' : 'rice';
    return 'wheat';
  }
  if (rotation === 'cotton_wheat') {
    if (seasonType === 'kharif') return plotIdx === 0 ? 'cotton' : 'maize';
    return 'wheat';
  }
  if (rotation === 'rice_maize') {
    if (seasonType === 'kharif') return 'rice';
    return plotIdx === 0 ? 'maize' : 'wheat';
  }
  if (rotation === 'sugarcane_maize') {
    if (plotIdx === 0) return 'sugarcane';
    return seasonType === 'kharif' ? 'maize' : 'wheat';
  }
  if (rotation === 'sugarcane_wheat') {
    if (plotIdx === 0) return 'sugarcane';
    return seasonType === 'kharif' ? 'rice' : 'wheat';
  }
  if (rotation === 'soybean_wheat') {
    return seasonType === 'kharif' ? (plotIdx === 0 ? 'maize' : 'cotton') : 'wheat';
  }
  // maize_wheat
  return seasonType === 'kharif' ? 'maize' : 'wheat';
}

function gaussianNoise(rng, sigma = 0.08) {
  const u1 = Math.max(1e-9, rng());
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return 1 + Math.max(-0.28, Math.min(0.28, z * sigma));
}

export function generateSyntheticAgriculturalDataset(seed = SYNTHETIC_SEED) {
  const rng = createRng(seed);
  const farmers = [];
  const fields = [];
  const seasons = SEASONS_DEF.map((s, idx) => ({
    id: s.id,
    name: s.name,
    sort_order: s.sort_order,
    order: s.sort_order,
    created_at: `${s.year}-${s.month}-01T06:00:00.000Z`,
    _metaIndex: idx,
  }));
  const transactions = [];
  const budgets = [];

  const areaUnitsPool = ['acres', 'hectares', 'bighas'];

  // Regional seasonal weather / pest regime anomalies across the 8 seasons
  const seasonWeatherShock = SEASONS_DEF.map(() => 0.94 + rng() * 0.16);
  const pestWaveBySeason = SEASONS_DEF.map((_, idx) => (idx === 2 || idx === 6 ? 1.38 : 0.92 + rng() * 0.18));

  FARMER_PROFILES.forEach((profile, fIdx) => {
    const farmerId = `syn-farmer-${String(fIdx + 1).padStart(2, '0')}`;
    farmers.push({
      id: farmerId,
      name: profile.name,
      farm_name: `${profile.name.split('(')[1].replace(')', '')} Agro Farm`,
      role: 'Primary Operator',
      region: profile.region,
      scale: profile.baseScale >= 1.12 ? 'Large Farm' : profile.baseScale <= 0.9 ? 'Smallholder' : 'Medium Farm',
      synthetic: true,
      created_at: '2022-06-01T00:00:00.000Z',
    });

    const farmerPlots = [];
    for (let pIdx = 0; pIdx < 2; pIdx++) {
      const unit = areaUnitsPool[(fIdx + pIdx) % areaUnitsPool.length];
      const targetAcres = (1.6 + rng() * 4.4) * profile.baseScale;
      const areaInUnit = Math.round((targetAcres / (AREA_TO_ACRES[unit] || 1)) * 100) / 100;
      const fieldId = `${farmerId}-plot-${pIdx + 1}`;
      const defaultCrop = selectCropForPlot(profile.rotation, 'kharif', pIdx);

      fields.push({
        id: fieldId,
        farmer_id: farmerId,
        name: `Plot ${pIdx + 1} (${profile.region.split(',')[0]})`,
        crop: defaultCrop,
        area: areaInUnit,
        area_unit: unit,
        location: profile.region,
        season_id: null,
        created_at: '2022-06-15T00:00:00.000Z',
      });

      farmerPlots.push({
        fieldId,
        acres: targetAcres,
        unit,
        prevSpend: 0,
        prevPest: 0,
      });
    }

    SEASONS_DEF.forEach((seasonDef, sIdx) => {
      const weatherShock = seasonWeatherShock[sIdx];
      const pestShock = pestWaveBySeason[sIdx];

      farmerPlots.forEach((plot, pIdx) => {
        const crop = selectCropForPlot(profile.rotation, seasonDef.type, pIdx);
        const cp = CROP_PARAMS[crop];
        const acres = plot.acres;
        const inf = seasonDef.inflation;

        // Nonlinear area scaling: threshold jump above 3.5 acres + diminishing economies on labor
        const areaFertFactor = acres > 3.5 ? Math.pow(acres, 1.18) * 1.12 : Math.pow(acres, 0.96);
        const areaLaborFactor = acres > 4.0 ? 2.8 + (acres - 4.0) * 1.35 : Math.pow(acres, 1.06);
        const carryoverFeedback = plot.prevSpend > 0 ? 0.92 + 0.12 * Math.tanh(plot.prevSpend / 65000) : 1.0;

        // Occasional seasonal cost shock (e.g., fertilizer hike, pump/tractor overhaul)
        const hasMachinerySpike = (sIdx + fIdx + pIdx) % 7 === 0 && sIdx > 0;
        const hasUnexpectedSurge = sIdx === 4 && crop === 'cotton' ? 1.28 : sIdx === 5 && profile.intensity > 1.1 ? 1.18 : 1.0;

        const seeds = Math.round(
          cp.seedRate * acres * profile.intensity * inf * (crop === 'rice' && seasonDef.type === 'kharif' ? 1.12 : 1.0) * gaussianNoise(rng, 0.06)
        );
        const fertilizer = Math.round(
          cp.fertRate * areaFertFactor * profile.intensity * inf * carryoverFeedback * gaussianNoise(rng, 0.07)
        );
        const pesticides = Math.round(
          cp.pestRate * acres * (crop === 'cotton' ? pestShock * 1.25 : pestShock) * (plot.prevPest > 6500 ? 1.15 : 0.97) * inf * gaussianNoise(rng, 0.11)
        );
        const labor = Math.round(
          cp.laborRate * areaLaborFactor * profile.intensity * inf * (seasonDef.type === 'kharif' ? 1.14 : 0.94) * gaussianNoise(rng, 0.08)
        );
        const tractorRental = Math.round(
          cp.tractorRate * Math.sqrt(acres) * 1.35 * inf * hasUnexpectedSurge * gaussianNoise(rng, 0.09)
        );
        const equipment = hasMachinerySpike
          ? Math.round((8500 + rng() * 14500) * inf)
          : (sIdx % 3 === 0 ? Math.round((1200 + rng() * 1800) * inf) : 0);

        // Irrigation varies nonlinearly by Kharif monsoon deficit vs Rabi dry season
        const rabiIrrigMultiplier = seasonDef.type === 'rabi' ? 1.32 : 0.82 * (weatherShock > 1.04 ? 1.45 : 0.92);
        const irrigation = Math.round(
          cp.irrigRate * acres * rabiIrrigMultiplier * inf * gaussianNoise(rng, 0.09)
        );
        const transportation = Math.round(
          cp.transRate * Math.pow(acres, 0.88) * inf * hasUnexpectedSurge * gaussianNoise(rng, 0.08)
        );
        const maintenance = Math.round(
          cp.otherRate * Math.sqrt(acres) * 1.25 * inf * gaussianNoise(rng, 0.09)
        );
        const other = Math.round(
          (450 + 280 * acres) * inf * gaussianNoise(rng, 0.10)
        );

        const catEntries = [
          ['seeds', seeds],
          ['fertilizer', fertilizer],
          ['pesticides', pesticides],
          ['labor', labor],
          ['tractor_rental', tractorRental],
          ['equipment', equipment],
          ['irrigation', irrigation],
          ['transportation', transportation],
          ['maintenance', maintenance],
          ['other', other],
        ];

        let plotTotal = 0;
        for (const [category, amount] of catEntries) {
          if (amount <= 0) continue;
          plotTotal += amount;
          transactions.push({
            id: `syn-tx-${farmerId}-p${pIdx + 1}-s${sIdx + 1}-${category}`,
            season_id: seasonDef.id,
            farmer_id: farmerId,
            field_id: plot.fieldId,
            type: 'expense',
            category,
            amount,
            crop,
            note: `Synthetic ${category} expense for ${crop} (${plot.unit})`,
            date: `${seasonDef.year}-${seasonDef.month}-15`,
            unusual: hasMachinerySpike && category === 'equipment',
            created_at: `${seasonDef.year}-${seasonDef.month}-15T10:00:00.000Z`,
          });
        }

        // Realistic seasonal crop harvest income
        const harvestIncome = Math.round(
          cp.revPerAcre * acres * inf * (2.05 - weatherShock * 0.95) * gaussianNoise(rng, 0.09)
        );
        transactions.push({
          id: `syn-tx-${farmerId}-p${pIdx + 1}-s${sIdx + 1}-income`,
          season_id: seasonDef.id,
          farmer_id: farmerId,
          field_id: plot.fieldId,
          type: 'income',
          category: 'harvest',
          amount: harvestIncome,
          crop,
          note: `Synthetic ${crop} harvest income`,
          date: `${seasonDef.year}-${seasonDef.type === 'kharif' ? '10' : '03'}-20`,
          created_at: `${seasonDef.year}-${seasonDef.month}-20T10:00:00.000Z`,
        });

        plot.prevSpend = plotTotal;
        plot.prevPest = pesticides;
      });
    });
  });

  return {
    _syntheticMetadata: {
      synthetic: true,
      isolatedFromProduction: true,
      seed,
      generatedAt: '2026-12-07T00:00:00.000Z',
      farmerCount: farmers.length,
      plotCount: fields.length,
      seasonsCount: seasons.length,
      plotSeasonObservations: fields.length * seasons.length,
      farmerSeasonObservations: farmers.length * seasons.length,
      transactionCount: transactions.length,
    },
    farmers,
    fields,
    seasons,
    transactions,
    budgets,
  };
}
