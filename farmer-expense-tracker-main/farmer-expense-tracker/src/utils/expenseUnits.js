/**
 * Frontend Category-Specific Units, Conversions, and Total Calculation Utilities
 */

export const UNIT_DEFINITIONS = {
  kg: { group: 'weight', factor: 1 },
  quintal: { group: 'weight', factor: 100 },
  ml: { group: 'volume', factor: 1 },
  litre: { group: 'volume', factor: 1000 },
  bags: { group: 'bags', factor: 1 },
  bottle: { group: 'bottle', factor: 1 },
  workers: { group: 'workers', factor: 1 },
  hours: { group: 'hours', factor: 1 },
  days: { group: 'days', factor: 1 },
  'person-days': { group: 'person-days', factor: 1 },
  trips: { group: 'trips', factor: 1 },
  km: { group: 'km', factor: 1 },
  units: { group: 'units', factor: 1 },
  pieces: { group: 'pieces', factor: 1 },
  tractor: { group: 'tractor', factor: 1 },
};

export const EXPENSE_CATEGORY_UNITS = {
  seeds: ['kg', 'quintal'],
  fertilizer: ['bags', 'kg', 'quintal'],
  pesticides: ['litre', 'ml', 'bottle'],
  labor: ['person-days', 'workers', 'hours', 'days'],
  tractor_rental: ['hours', 'days'],
  equipment: ['units', 'pieces', 'tractor', 'hours', 'days'],
  irrigation: ['hours', 'days'],
  transportation: ['trips', 'km'],
  maintenance: ['units', 'hours', 'days'],
  other: ['units', 'pieces', 'kg', 'quintal', 'litre', 'ml', 'hours', 'days', 'trips'],
};

export const INCOME_CATEGORY_UNITS = {
  crop_sale: ['quintal', 'kg', 'bags', 'units'],
  produce_sale: ['litre', 'kg', 'quintal', 'units', 'pieces'],
  subsidy: [],
  other: ['units', 'pieces', 'kg', 'quintal', 'litre'],
};

export function getUnitsForCategory(type, category) {
  const map = type === 'income' ? INCOME_CATEGORY_UNITS : EXPENSE_CATEGORY_UNITS;
  return map[category] || [];
}

export function getDefaultPricingMode(type, category) {
  if (type === 'income') {
    return category === 'crop_sale' || category === 'produce_sale' ? 'unit' : 'fixed';
  }
  return category === 'other' || category === 'maintenance' ? 'fixed' : 'unit';
}

export function getDefaultUnitForCategory(type, category) {
  const units = getUnitsForCategory(type, category);
  return units.length > 0 ? units[0] : 'units';
}

export function getCompatibleRateUnits(quantityUnit) {
  if (!quantityUnit || !UNIT_DEFINITIONS[quantityUnit]) return [];
  const group = UNIT_DEFINITIONS[quantityUnit].group;
  return Object.keys(UNIT_DEFINITIONS).filter((u) => UNIT_DEFINITIONS[u].group === group);
}

export function areUnitsCompatible(quantityUnit, rateUnit) {
  if (!quantityUnit || !rateUnit) return false;
  if (quantityUnit === rateUnit) return true;
  const qDef = UNIT_DEFINITIONS[quantityUnit];
  const rDef = UNIT_DEFINITIONS[rateUnit];
  if (!qDef || !rDef) return false;
  return qDef.group === rDef.group;
}

export function getConversionRatio(quantityUnit, rateUnit) {
  const qDef = UNIT_DEFINITIONS[quantityUnit];
  const rDef = UNIT_DEFINITIONS[rateUnit];
  if (!qDef || !rDef || qDef.group !== rDef.group) return null;
  return qDef.factor / rDef.factor;
}

export function calculateUnitTotal(quantity, quantityUnit, unitPrice, rateUnit) {
  const qty = Number(quantity);
  const price = Number(unitPrice);
  if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price < 0) {
    return 0;
  }
  const effectiveRateUnit = rateUnit || quantityUnit;
  if (!areUnitsCompatible(quantityUnit, effectiveRateUnit)) {
    return 0;
  }
  const ratio = getConversionRatio(quantityUnit, effectiveRateUnit);
  if (ratio === null) return 0;
  return Math.round(qty * ratio * price * 100) / 100;
}

/**
 * Extracts unique, case-insensitive deduplicated seed names from existing transactions,
 * preserving original casing and without inventing any fake seed names.
 */
export function extractExistingSeedNames(transactions = []) {
  const seen = new Map();
  transactions.forEach((tx) => {
    if (tx.category !== 'seeds' || tx.type !== 'expense') return;
    const rawCandidate = (tx.itemName || tx.note || '').trim();
    if (!rawCandidate) return;
    const key = rawCandidate.toLowerCase();
    if (!seen.has(key)) {
      seen.set(key, rawCandidate);
    }
  });
  return Array.from(seen.values());
}
