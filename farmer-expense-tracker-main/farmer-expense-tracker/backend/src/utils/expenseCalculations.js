/**
 * Backend Expense & Income Unit Compatibility, Conversion, and Validation Engine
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

export function areUnitsCompatible(quantityUnit, rateUnit) {
  if (!quantityUnit || !rateUnit) return false;
  if (quantityUnit === rateUnit) return true;
  const qDef = UNIT_DEFINITIONS[quantityUnit];
  const rDef = UNIT_DEFINITIONS[rateUnit];
  if (!qDef || !rDef) return false;
  return qDef.group === rDef.group;
}

export function isValidUnitForCategory(type, category, unit) {
  if (!unit || !UNIT_DEFINITIONS[unit]) return false;
  const map = type === 'income' ? INCOME_CATEGORY_UNITS : EXPENSE_CATEGORY_UNITS;
  const allowed = map[category];
  if (!allowed || allowed.length === 0) {
    return true;
  }
  return allowed.includes(unit);
}

/**
 * Validates and normalizes a transaction payload.
 * Returns { valid: true, normalized } or { valid: false, message }.
 */
export function validateAndNormalizeTransaction(payload) {
  const {
    type,
    category,
    amount,
    itemName = null,
    quantity = null,
    quantityUnit = null,
    unitPrice = null,
    rateUnit = null,
  } = payload;

  if (type !== 'expense' && type !== 'income') {
    return { valid: false, message: 'Type must be expense or income.' };
  }
  if (!category || typeof category !== 'string' || !category.trim()) {
    return { valid: false, message: 'Category is required.' };
  }

  const hasQty = quantity !== null && quantity !== undefined && quantity !== '';
  const hasUnitPrice = unitPrice !== null && unitPrice !== undefined && unitPrice !== '';
  const hasAnyUnitField = hasQty || hasUnitPrice || Boolean(quantityUnit) || Boolean(rateUnit);

  if (hasAnyUnitField) {
    const qtyNum = Number(quantity);
    const priceNum = Number(unitPrice);

    if (!hasQty || !Number.isFinite(qtyNum) || qtyNum <= 0) {
      return { valid: false, message: 'Quantity must be a positive number.' };
    }
    if (!hasUnitPrice || !Number.isFinite(priceNum) || priceNum < 0) {
      return { valid: false, message: 'Price per unit must be zero or a positive number.' };
    }
    if (!quantityUnit || !UNIT_DEFINITIONS[quantityUnit]) {
      return { valid: false, message: 'A valid quantity unit is required.' };
    }
    const effectiveRateUnit = rateUnit || quantityUnit;
    if (!UNIT_DEFINITIONS[effectiveRateUnit]) {
      return { valid: false, message: 'A valid rate unit is required.' };
    }
    if (!areUnitsCompatible(quantityUnit, effectiveRateUnit)) {
      return {
        valid: false,
        message: `Quantity unit "${quantityUnit}" is not compatible with rate unit "${effectiveRateUnit}".`,
      };
    }

    const qFactor = UNIT_DEFINITIONS[quantityUnit].factor;
    const rFactor = UNIT_DEFINITIONS[effectiveRateUnit].factor;
    const convertedQty = qtyNum * (qFactor / rFactor);
    const computedAmount = Math.round(convertedQty * priceNum * 100) / 100;

    if (!Number.isFinite(computedAmount) || computedAmount <= 0) {
      return { valid: false, message: 'Calculated total expense must be greater than ₹0.' };
    }

    if (amount !== undefined && amount !== null && amount !== '') {
      const sentAmount = Number(amount);
      if (!Number.isFinite(sentAmount) || Math.abs(sentAmount - computedAmount) > 0.5) {
        return {
          valid: false,
          message: `Submitted amount (${sentAmount}) does not match calculated total (${computedAmount}).`,
        };
      }
    }

    return {
      valid: true,
      normalized: {
        itemName: itemName && typeof itemName === 'string' ? itemName.trim() || null : null,
        quantity: qtyNum,
        quantityUnit,
        unitPrice: priceNum,
        rateUnit: effectiveRateUnit,
        amount: computedAmount,
      },
    };
  }

  // Fixed-amount transaction (no quantity/unit pricing)
  const amtNum = Number(amount);
  if (!Number.isFinite(amtNum) || amtNum <= 0) {
    return { valid: false, message: 'Amount must be a positive number.' };
  }

  return {
    valid: true,
    normalized: {
      itemName: itemName && typeof itemName === 'string' ? itemName.trim() || null : null,
      quantity: null,
      quantityUnit: null,
      unitPrice: null,
      rateUnit: null,
      amount: Math.round(amtNum * 100) / 100,
    },
  };
}
