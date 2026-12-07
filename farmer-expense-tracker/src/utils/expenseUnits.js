/**
 * Frontend Category-Specific Units, Conversions, Seed Extraction & Indian Formatting Utilities
 */

export const UNIT_ALIASES = {
  kgs: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  quintals: 'quintal',
  qtl: 'quintal',
  grams: 'gram',
  gm: 'gram',
  g: 'gram',
  bag: 'bags',
  litres: 'litre',
  liter: 'litre',
  liters: 'litre',
  l: 'litre',
  mls: 'ml',
  millilitre: 'ml',
  millilitres: 'ml',
  bottles: 'bottle',
  packets: 'packet',
  worker: 'workers',
  hour: 'hours',
  hr: 'hours',
  hrs: 'hours',
  day: 'days',
  'person-day': 'person-days',
  person_days: 'person-days',
  persondays: 'person-days',
  mandays: 'person-days',
  tractors: 'tractor',
  unit: 'units',
  piece: 'pieces',
  pcs: 'pieces',
  trip: 'trips',
  kilometre: 'km',
  kilometres: 'km',
  kilometer: 'km',
  kilometers: 'km',
  kms: 'km',
  service: 'services',
  acre: 'acres',
  bigha: 'bighas',
  hectare: 'hectares',
};

export const MASS_FACTORS = {
  gram: 1,
  kg: 1000,
  quintal: 100000,
};

export const VOLUME_FACTORS = {
  ml: 1,
  litre: 1000,
};

export const ALL_VALID_UNITS = new Set([
  'kg',
  'quintal',
  'gram',
  'bags',
  'packet',
  'ml',
  'litre',
  'bottle',
  'workers',
  'hours',
  'days',
  'person-days',
  'tractor',
  'units',
  'pieces',
  'trips',
  'km',
  'services',
  'acres',
  'bighas',
  'hectares',
]);

export const CATEGORY_UNITS = {
  seeds: ['kg', 'quintal', 'gram', 'packet', 'bags'],
  fertilizer: ['bags', 'kg', 'quintal'],
  pesticides: ['litre', 'ml', 'bottle', 'packet'],
  labor: ['person-days', 'workers', 'hours', 'days'],
  tractor_rental: ['hours', 'days', 'tractor', 'units', 'pieces', 'acres', 'bighas'],
  equipment: ['units', 'pieces', 'tractor', 'hours', 'days'],
  irrigation: ['hours', 'days', 'units'],
  transportation: ['trips', 'km', 'quintal', 'hours'],
  maintenance: ['services', 'hours', 'days', 'units', 'pieces'],
  other: ['units', 'pieces', 'kg', 'quintal', 'litre', 'ml', 'hours', 'days', 'bags', 'trips', 'km'],
  // Income categories
  crop_sale: ['quintal', 'kg', 'bags', 'units'],
  produce_sale: ['litre', 'kg', 'quintal', 'units', 'bags'],
  subsidy: ['units'],
};

export const UNIT_PRICING_DEFAULT_CATEGORIES = new Set([
  'seeds',
  'fertilizer',
  'pesticides',
  'labor',
  'tractor_rental',
  'equipment',
  'irrigation',
  'transportation',
]);

export function normalizeUnit(unit) {
  if (typeof unit !== 'string') return null;
  const trimmed = unit.trim().toLowerCase();
  if (!trimmed) return null;
  const canonical = UNIT_ALIASES[trimmed] || trimmed;
  return ALL_VALID_UNITS.has(canonical) ? canonical : null;
}

export function getCategoryUnits(category, type = 'expense') {
  if (type === 'income' && category === 'other') {
    return ['units', 'kg', 'quintal', 'litre', 'bags'];
  }
  return CATEGORY_UNITS[category] || CATEGORY_UNITS.other;
}

export function getDefaultUnitForCategory(category, type = 'expense') {
  const list = getCategoryUnits(category, type);
  return list[0] || 'units';
}

export function getDefaultPricingModeForCategory(category, type = 'expense') {
  if (type === 'income') return 'fixed';
  return UNIT_PRICING_DEFAULT_CATEGORIES.has(category) ? 'unit' : 'fixed';
}

export function getUnitGroup(unit) {
  const norm = normalizeUnit(unit);
  if (!norm) return null;
  if (MASS_FACTORS[norm] !== undefined) return 'mass';
  if (VOLUME_FACTORS[norm] !== undefined) return 'volume';
  return norm;
}

export function areUnitsCompatible(quantityUnit, rateUnit) {
  const qNorm = normalizeUnit(quantityUnit);
  const rNorm = normalizeUnit(rateUnit);
  if (!qNorm || !rNorm) return false;
  if (qNorm === rNorm) return true;
  const qGroup = getUnitGroup(qNorm);
  const rGroup = getUnitGroup(rNorm);
  return qGroup !== null && qGroup === rGroup;
}

export function getCompatibleRateUnits(quantityUnit, category = null) {
  const qNorm = normalizeUnit(quantityUnit);
  if (!qNorm) return ['units'];
  const group = getUnitGroup(qNorm);
  if (group === 'mass') {
    const allowed = category === 'fertilizer' ? ['kg', 'quintal'] : ['kg', 'quintal', 'gram'];
    return allowed.includes(qNorm) ? allowed : [qNorm, ...allowed];
  }
  if (group === 'volume') {
    return ['litre', 'ml'];
  }
  return [qNorm];
}

export function getConversionFactor(quantityUnit, rateUnit) {
  const qNorm = normalizeUnit(quantityUnit);
  const rNorm = normalizeUnit(rateUnit);
  if (!qNorm || !rNorm) return null;
  if (qNorm === rNorm) return 1;
  if (MASS_FACTORS[qNorm] && MASS_FACTORS[rNorm]) {
    return MASS_FACTORS[qNorm] / MASS_FACTORS[rNorm];
  }
  if (VOLUME_FACTORS[qNorm] && VOLUME_FACTORS[rNorm]) {
    return VOLUME_FACTORS[qNorm] / VOLUME_FACTORS[rNorm];
  }
  return null;
}

export function calculateUnitAmount({ quantity, quantityUnit, unitPrice, rateUnit }) {
  const qty = Number(quantity);
  const price = Number(unitPrice);
  if (quantity === '' || quantity === null || quantity === undefined || !Number.isFinite(qty) || qty <= 0) {
    return { valid: false, total: 0, errorKey: 'validation.invalid_quantity' };
  }
  if (unitPrice === '' || unitPrice === null || unitPrice === undefined || !Number.isFinite(price) || price <= 0) {
    return { valid: false, total: 0, errorKey: 'validation.invalid_unit_price' };
  }

  const qNorm = normalizeUnit(quantityUnit);
  const rNorm = normalizeUnit(rateUnit || quantityUnit);
  if (!qNorm || !rNorm) {
    return { valid: false, total: 0, errorKey: 'validation.invalid_units' };
  }

  const factor = getConversionFactor(qNorm, rNorm);
  if (factor === null) {
    return { valid: false, total: 0, errorKey: 'validation.incompatible_units' };
  }

  const convertedQuantity = qty * factor;
  const total = Math.round((convertedQuantity * price + Number.EPSILON) * 100) / 100;
  if (!Number.isFinite(total) || total <= 0) {
    return { valid: false, total: 0, errorKey: 'validation.invalid_total' };
  }

  return {
    valid: true,
    quantity: qty,
    quantityUnit: qNorm,
    unitPrice: Math.round((price + Number.EPSILON) * 100) / 100,
    rateUnit: rNorm,
    conversionFactor: factor,
    convertedQuantity,
    total,
  };
}

export function isMeasurementOnlyNote(text) {
  if (!text) return true;
  const trimmed = text.trim();
  if (!trimmed) return true;
  return /^\d+(\.\d+)?\s*(kg|kgs|g|gm|gram|grams|qtl|quintal|quintals|bag|bags|l|ml|litre|litres|packet|packets)?$/i.test(trimmed);
}

export function extractSeedOptionsFromTransactions(transactions = [], farmerId = null) {
  const seedMap = new Map();
  const list = [...transactions]
    .filter((t) => t.category === 'seeds' && (!farmerId || t.farmerId === farmerId))
    .sort((a, b) => new Date(b.createdAt || b.date || 0) - new Date(a.createdAt || a.date || 0));

  for (const row of list) {
    const cropVal = typeof row.crop === 'string' && row.crop.trim() !== '' ? row.crop.trim() : null;
    let candidate = null;

    if (typeof row.itemName === 'string' && row.itemName.trim() !== '') {
      candidate = row.itemName.trim();
    } else if (typeof row.note === 'string' && row.note.trim() !== '' && !isMeasurementOnlyNote(row.note)) {
      candidate = row.note.trim();
    } else if (cropVal) {
      candidate = cropVal;
    }

    if (candidate) {
      const key = candidate.toLowerCase();
      if (!seedMap.has(key)) {
        seedMap.set(key, {
          name: candidate,
          crop: cropVal || candidate,
        });
      }
    }
  }
  return Array.from(seedMap.values());
}

export function formatINR(n) {
  const num = Number(n || 0);
  if (!Number.isFinite(num)) return '₹0';
  const hasDecimals = Math.abs(num % 1) > 0.001;
  return (
    '₹' +
    num.toLocaleString('en-IN', {
      minimumFractionDigits: hasDecimals ? 2 : 0,
      maximumFractionDigits: hasDecimals ? 2 : 0,
    })
  );
}

export function formatNumberIN(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString('en-IN', { maximumFractionDigits: 4 });
}

const LOCALE_MAP = {
  en: 'en-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
  bn: 'bn-IN',
};

export function formatDisplayDate(dateStr, lang = 'en') {
  if (!dateStr) return '';
  const parts = String(dateStr).slice(0, 10).split('-');
  if (parts.length !== 3) return dateStr;
  const year = Number(parts[0]);
  const month = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const d = new Date(year, month, day);
  if (Number.isNaN(d.getTime())) return dateStr;
  try {
    return d.toLocaleDateString(LOCALE_MAP[lang] || 'en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}
