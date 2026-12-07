/**
 * Shared Category-Specific Unit Definitions, Compatibility & Expense Calculation
 * Used on the backend to validate unit compatibility and compute authoritative rupee totals.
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
  quintal: 100000, // 1 quintal = 100 kg = 100,000 g
};

export const VOLUME_FACTORS = {
  ml: 1,
  litre: 1000, // 1 litre = 1000 ml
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
  // Income categories (optional unit pricing)
  crop_sale: ['quintal', 'kg', 'bags', 'units'],
  produce_sale: ['litre', 'kg', 'quintal', 'units', 'bags'],
  subsidy: ['units'],
};

export function normalizeUnit(unit) {
  if (typeof unit !== 'string') return null;
  const trimmed = unit.trim().toLowerCase();
  if (!trimmed) return null;
  const canonical = UNIT_ALIASES[trimmed] || trimmed;
  return ALL_VALID_UNITS.has(canonical) ? canonical : null;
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

/**
 * Compute authoritative expense/income total from quantity, unit price, and compatible units.
 */
export function calculateUnitAmount({ quantity, quantityUnit, unitPrice, rateUnit }) {
  const qty = Number(quantity);
  const price = Number(unitPrice);
  if (!Number.isFinite(qty) || qty <= 0) {
    return { error: 'Quantity must be a positive number' };
  }
  if (!Number.isFinite(price) || price <= 0) {
    return { error: 'Price per unit must be a positive number' };
  }

  const qNorm = normalizeUnit(quantityUnit);
  const rNorm = normalizeUnit(rateUnit || quantityUnit);
  if (!qNorm) {
    return { error: 'Valid quantity unit is required' };
  }
  if (!rNorm) {
    return { error: 'Valid rate unit is required' };
  }

  const factor = getConversionFactor(qNorm, rNorm);
  if (factor === null) {
    return { error: `Quantity unit "${qNorm}" is not compatible with rate unit "${rNorm}"` };
  }

  const convertedQuantity = qty * factor;
  const total = Math.round((convertedQuantity * price + Number.EPSILON) * 100) / 100;
  if (!Number.isFinite(total) || total <= 0) {
    return { error: 'Calculated total expense must be greater than zero' };
  }

  return {
    quantity: qty,
    quantityUnit: qNorm,
    unitPrice: Math.round((price + Number.EPSILON) * 100) / 100,
    rateUnit: rNorm,
    conversionFactor: factor,
    convertedQuantity,
    amount: total,
  };
}

/**
 * Extract meaningful seed names from legacy or structured `seeds` transaction rows.
 */
export function isMeasurementOnlyNote(text) {
  if (!text) return true;
  const trimmed = text.trim();
  if (!trimmed) return true;
  return /^\d+(\.\d+)?\s*(kg|kgs|g|gm|gram|grams|qtl|quintal|quintals|bag|bags|l|ml|litre|litres|packet|packets)?$/i.test(trimmed);
}
