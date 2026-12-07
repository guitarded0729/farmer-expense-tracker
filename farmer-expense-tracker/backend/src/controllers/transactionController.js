import { query, getClient, checkPgConnection } from '../config/database.js';
import { calculateUnitAmount, isMeasurementOnlyNote } from '../utils/expenseUnits.js';

const isUuid = (str) =>
  typeof str === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);

const mapTransaction = (row) => {
  const quantity = row.quantity !== null && row.quantity !== undefined ? Number(row.quantity) : null;
  const unitPrice = row.unit_price !== null && row.unit_price !== undefined ? Number(row.unit_price) : null;
  const pricingMode = row.pricing_mode || (quantity !== null ? 'unit' : 'fixed');

  return {
    id: row.id,
    seasonId: row.season_id,
    farmerId: row.farmer_id,
    type: row.type,
    category: row.category,
    amount: Number(row.amount),
    itemName: row.item_name || null,
    quantity,
    quantityUnit: row.quantity_unit || null,
    unitPrice,
    rateUnit: row.rate_unit || null,
    pricingMode,
    note: row.note || '',
    date: row.date
      ? typeof row.date === 'string'
        ? row.date.slice(0, 10)
        : row.date.toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10),
    unusual: Boolean(row.unusual),
    split:
      row.split_total !== null && row.split_total !== undefined
        ? {
            total: Number(row.split_total),
            peopleCount: Number(row.split_people_count),
            names: row.split_names || '',
          }
        : null,
    splitNames: row.split_names || '',
    crop: row.crop || null,
    fieldId: row.field_id || null,
    receipt: row.receipt || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
};

function validateAndNormalizeTransactionInput(raw, { defaultFarmerId = null, defaultSeasonId = null } = {}) {
  const {
    id,
    seasonId = defaultSeasonId,
    farmerId = defaultFarmerId,
    type,
    category,
    amount,
    itemName = null,
    quantity = null,
    quantityUnit = null,
    unitPrice = null,
    rateUnit = null,
    pricingMode,
    note = '',
    date = new Date().toISOString().slice(0, 10),
    unusual = false,
    split = null,
    splitNames = null,
    crop = null,
    fieldId = null,
    receipt = null,
  } = raw || {};

  if (!type || (type !== 'expense' && type !== 'income')) {
    return { error: 'Transaction type must be expense or income' };
  }
  const cleanCategory = typeof category === 'string' ? category.trim() : '';
  if (!cleanCategory) {
    return { error: 'Category is required' };
  }

  const cleanDate = typeof date === 'string' ? date.slice(0, 10) : new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate) || Number.isNaN(Date.parse(cleanDate))) {
    return { error: 'Date must be a valid YYYY-MM-DD date' };
  }

  const hasUnitInputs =
    pricingMode === 'unit' ||
    (pricingMode !== 'fixed' &&
      ((quantity !== null && quantity !== undefined && quantity !== '') ||
        (unitPrice !== null && unitPrice !== undefined && unitPrice !== '')));

  let finalAmount;
  let finalQuantity = null;
  let finalQuantityUnit = null;
  let finalUnitPrice = null;
  let finalRateUnit = null;
  let finalPricingMode = 'fixed';

  if (hasUnitInputs) {
    const calc = calculateUnitAmount({
      quantity,
      quantityUnit,
      unitPrice,
      rateUnit: rateUnit || quantityUnit,
    });
    if (calc.error) {
      return { error: calc.error };
    }
    if (amount !== undefined && amount !== null && amount !== '') {
      const submittedAmount = Number(amount);
      if (!Number.isFinite(submittedAmount) || submittedAmount <= 0) {
        return { error: 'Submitted amount must be a positive number' };
      }
      if (Math.abs(submittedAmount - calc.amount) > 0.05) {
        return { error: 'Submitted total does not match Quantity × Price Per Unit calculation' };
      }
    }
    finalAmount = calc.amount;
    finalQuantity = calc.quantity;
    finalQuantityUnit = calc.quantityUnit;
    finalUnitPrice = calc.unitPrice;
    finalRateUnit = calc.rateUnit;
    finalPricingMode = 'unit';
  } else {
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return { error: 'Amount must be a positive number' };
    }
    finalAmount = Math.round((numericAmount + Number.EPSILON) * 100) / 100;
    finalPricingMode = 'fixed';
  }

  const cleanItemName = typeof itemName === 'string' && itemName.trim() !== '' ? itemName.trim() : null;
  const cleanCrop = typeof crop === 'string' && crop.trim() !== '' ? crop.trim() : null;
  const cleanNote = typeof note === 'string' ? note.trim() : '';

  const splitTotal = split ? split.total : null;
  const splitPeopleCount = split ? split.peopleCount : null;
  const resolvedSplitNames = split ? split.names : splitNames || null;

  return {
    data: {
      id,
      seasonId,
      farmerId,
      type,
      category: cleanCategory,
      amount: finalAmount,
      itemName: cleanItemName,
      quantity: finalQuantity,
      quantityUnit: finalQuantityUnit,
      unitPrice: finalUnitPrice,
      rateUnit: finalRateUnit,
      pricingMode: finalPricingMode,
      note: cleanNote,
      date: cleanDate,
      unusual: Boolean(unusual),
      splitTotal,
      splitPeopleCount,
      splitNames: resolvedSplitNames,
      crop: cleanCrop,
      fieldId: fieldId || null,
      receipt: receipt || null,
    },
  };
}

export const getTransactions = async (req, res, next) => {
  try {
    const { farmerId, seasonId, type } = req.query;

    if (farmerId && checkPgConnection() && !isUuid(farmerId)) {
      return res.json({ success: true, data: [] });
    }
    if (seasonId && checkPgConnection() && !isUuid(seasonId)) {
      return res.json({ success: true, data: [] });
    }

    let sql = 'SELECT * FROM transactions WHERE 1=1';
    const params = [];

    if (farmerId) {
      params.push(farmerId);
      sql += ` AND farmer_id = $${params.length}`;
    }
    if (seasonId) {
      params.push(seasonId);
      sql += ` AND season_id = $${params.length}`;
    }
    if (type) {
      params.push(type);
      sql += ` AND type = $${params.length}`;
    }

    sql += ' ORDER BY date DESC, created_at DESC';

    const result = await query(sql, params);
    res.json({
      success: true,
      data: result.rows.map(mapTransaction),
    });
  } catch (err) {
    next(err);
  }
};

export const getSeedOptions = async (req, res, next) => {
  try {
    const { farmerId } = req.query;

    if (farmerId && checkPgConnection() && !isUuid(farmerId)) {
      return res.json({ success: true, data: [] });
    }

    let sql = `SELECT item_name, crop, note FROM transactions WHERE category = 'seeds'`;
    const params = [];
    if (farmerId) {
      params.push(farmerId);
      sql += ` AND farmer_id = $${params.length}`;
    }
    sql += ' ORDER BY created_at DESC';

    const result = await query(sql, params);
    const seedMap = new Map();

    for (const row of result.rows) {
      const cropVal = typeof row.crop === 'string' && row.crop.trim() !== '' ? row.crop.trim() : null;
      let candidate = null;

      if (typeof row.item_name === 'string' && row.item_name.trim() !== '') {
        candidate = row.item_name.trim();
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

    res.json({
      success: true,
      data: Array.from(seedMap.values()),
    });
  } catch (err) {
    next(err);
  }
};

export const getTransactionById = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (checkPgConnection() && !isUuid(id)) {
      return res.status(404).json({ success: false, message: 'Transaction not found' });
    }
    const result = await query('SELECT * FROM transactions WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Transaction not found' });
    }
    res.json({
      success: true,
      data: mapTransaction(result.rows[0]),
    });
  } catch (err) {
    next(err);
  }
};

export const createTransaction = async (req, res, next) => {
  try {
    const validation = validateAndNormalizeTransactionInput(req.body);
    if (validation.error) {
      return res.status(400).json({ success: false, message: validation.error });
    }
    const tx = validation.data;

    // Resolve farmerId to a valid PostgreSQL UUID
    let validFarmerId = tx.farmerId;
    if (checkPgConnection() && !isUuid(validFarmerId)) {
      const fRes = await query('SELECT id FROM farmers LIMIT 1');
      if (fRes.rows.length > 0) {
        validFarmerId = fRes.rows[0].id;
      } else {
        return res.status(400).json({ success: false, message: 'No valid farmer profile found in database.' });
      }
    }

    // Resolve seasonId to a valid PostgreSQL UUID
    let validSeasonId = tx.seasonId;
    if (checkPgConnection() && !isUuid(validSeasonId)) {
      const sRes = await query('SELECT id FROM seasons ORDER BY sort_order ASC LIMIT 1');
      if (sRes.rows.length > 0) {
        validSeasonId = sRes.rows[0].id;
      } else {
        const newS = await query(`INSERT INTO seasons (name, sort_order) VALUES ('Kharif 2026', 1) RETURNING id`);
        validSeasonId = newS.rows[0].id;
      }
    }

    const validFieldId = tx.fieldId && (!checkPgConnection() || isUuid(tx.fieldId)) ? tx.fieldId : null;

    let result;
    if (tx.id && (!checkPgConnection() || isUuid(tx.id))) {
      result = await query(
        `INSERT INTO transactions (
           id, season_id, farmer_id, type, category, amount, note, date, unusual,
           split_total, split_people_count, split_names, crop, field_id, receipt,
           item_name, quantity, quantity_unit, unit_price, rate_unit, pricing_mode
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)
         RETURNING *`,
        [
          tx.id,
          validSeasonId,
          validFarmerId,
          tx.type,
          tx.category,
          tx.amount,
          tx.note,
          tx.date,
          tx.unusual,
          tx.splitTotal,
          tx.splitPeopleCount,
          tx.splitNames,
          tx.crop,
          validFieldId,
          tx.receipt,
          tx.itemName,
          tx.quantity,
          tx.quantityUnit,
          tx.unitPrice,
          tx.rateUnit,
          tx.pricingMode,
        ]
      );
    } else {
      result = await query(
        `INSERT INTO transactions (
           season_id, farmer_id, type, category, amount, note, date, unusual,
           split_total, split_people_count, split_names, crop, field_id, receipt,
           item_name, quantity, quantity_unit, unit_price, rate_unit, pricing_mode
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
         RETURNING *`,
        [
          validSeasonId,
          validFarmerId,
          tx.type,
          tx.category,
          tx.amount,
          tx.note,
          tx.date,
          tx.unusual,
          tx.splitTotal,
          tx.splitPeopleCount,
          tx.splitNames,
          tx.crop,
          validFieldId,
          tx.receipt,
          tx.itemName,
          tx.quantity,
          tx.quantityUnit,
          tx.unitPrice,
          tx.rateUnit,
          tx.pricingMode,
        ]
      );
    }

    res.status(201).json({
      success: true,
      data: mapTransaction(result.rows[0]),
    });
  } catch (err) {
    next(err);
  }
};

export const createTransactionsBatch = async (req, res, next) => {
  const { farmerId, seasonId, rows, transactions: txRows } = req.body || {};
  const rawRows = Array.isArray(rows) ? rows : Array.isArray(txRows) ? txRows : null;

  if (!rawRows || rawRows.length === 0) {
    return res.status(400).json({
      success: false,
      message: 'At least one transaction row is required for batch submission.',
    });
  }
  if (rawRows.length > 100) {
    return res.status(400).json({
      success: false,
      message: 'Maximum 100 rows allowed per batch submission.',
    });
  }

  if (!farmerId || (checkPgConnection() && !isUuid(farmerId))) {
    return res.status(400).json({ success: false, message: 'Valid Farmer ID is required.' });
  }
  if (!seasonId || (checkPgConnection() && !isUuid(seasonId))) {
    return res.status(400).json({ success: false, message: 'Valid Season ID is required.' });
  }

  try {
    // Verify farmer & season exist
    const farmerCheck = await query('SELECT id FROM farmers WHERE id = $1', [farmerId]);
    if (farmerCheck.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Selected farmer not found.' });
    }
    const seasonCheck = await query('SELECT id FROM seasons WHERE id = $1', [seasonId]);
    if (seasonCheck.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Selected season not found.' });
    }

    // Validate every row before opening/committing DB transaction
    const validatedRows = [];
    const rowErrors = [];
    for (let i = 0; i < rawRows.length; i++) {
      const row = rawRows[i] || {};
      const resVal = validateAndNormalizeTransactionInput(
        {
          ...row,
          farmerId: row.farmerId || farmerId,
          seasonId: row.seasonId || seasonId,
        },
        { defaultFarmerId: farmerId, defaultSeasonId: seasonId }
      );
      if (resVal.error) {
        rowErrors.push({ rowIndex: i, message: resVal.error });
        continue;
      }
      if (resVal.data.farmerId !== farmerId || resVal.data.seasonId !== seasonId) {
        rowErrors.push({ rowIndex: i, message: 'Row farmerId/seasonId must match batch farmerId/seasonId.' });
        continue;
      }
      if (resVal.data.fieldId) {
        if (checkPgConnection() && !isUuid(resVal.data.fieldId)) {
          rowErrors.push({ rowIndex: i, message: 'Invalid field/plot ID.' });
          continue;
        }
        const fieldCheck = await query('SELECT * FROM fields WHERE id = $1', [resVal.data.fieldId]);
        const selectedField = fieldCheck.rows[0];
        if (!selectedField) {
          rowErrors.push({ rowIndex: i, message: 'Selected field plot not found.' });
          continue;
        }
        if (selectedField.farmer_id !== farmerId) {
          rowErrors.push({ rowIndex: i, message: 'Selected field plot does not belong to the selected farmer.' });
          continue;
        }
        if (selectedField.season_id && selectedField.season_id !== seasonId) {
          rowErrors.push({ rowIndex: i, message: 'Selected field plot is not associated with the selected season.' });
          continue;
        }
      }
      validatedRows.push(resVal.data);
    }

    if (rowErrors.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Row ${rowErrors[0].rowIndex + 1}: ${rowErrors[0].message}`,
        errors: rowErrors,
      });
    }

    const client = await getClient();
    const inserted = [];
    try {
      await client.query('BEGIN');

      for (const tx of validatedRows) {
        const result = await client.query(
          `INSERT INTO transactions (
             season_id, farmer_id, type, category, amount, note, date, unusual,
             split_total, split_people_count, split_names, crop, field_id, receipt,
             item_name, quantity, quantity_unit, unit_price, rate_unit, pricing_mode
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
           RETURNING *`,
          [
            tx.seasonId,
            tx.farmerId,
            tx.type,
            tx.category,
            tx.amount,
            tx.note,
            tx.date,
            tx.unusual,
            tx.splitTotal,
            tx.splitPeopleCount,
            tx.splitNames,
            tx.crop,
            tx.fieldId,
            tx.receipt,
            tx.itemName,
            tx.quantity,
            tx.quantityUnit,
            tx.unitPrice,
            tx.rateUnit,
            tx.pricingMode,
          ]
        );
        inserted.push(mapTransaction(result.rows[0]));
      }

      await client.query('COMMIT');
    } catch (txErr) {
      try {
        await client.query('ROLLBACK');
      } catch (rbErr) {
        console.error('[BATCH ROLLBACK ERROR]', rbErr);
      }
      throw txErr;
    } finally {
      client.release();
    }

    const totalAmount = Math.round((inserted.reduce((sum, t) => sum + Number(t.amount || 0), 0) + Number.EPSILON) * 100) / 100;

    res.status(201).json({
      success: true,
      data: inserted,
      count: inserted.length,
      totalAmount,
    });
  } catch (err) {
    next(err);
  }
};

export const updateTransaction = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (checkPgConnection() && !isUuid(id)) {
      return res.status(404).json({ success: false, message: 'Transaction not found' });
    }

    const existing = await query('SELECT * FROM transactions WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Transaction not found' });
    }

    const current = existing.rows[0];
    const body = req.body || {};

    // Merge current record with incoming patch so validation preserves existing fields
    const mergedPricingMode =
      body.pricingMode !== undefined
        ? body.pricingMode
        : body.quantity !== undefined || body.unitPrice !== undefined
          ? 'unit'
          : current.pricing_mode || (current.quantity !== null && current.quantity !== undefined ? 'unit' : 'fixed');

    const mergedRaw = {
      seasonId: body.seasonId !== undefined ? body.seasonId : current.season_id,
      farmerId: body.farmerId !== undefined ? body.farmerId : current.farmer_id,
      type: body.type !== undefined ? body.type : current.type,
      category: body.category !== undefined ? body.category : current.category,
      amount: body.amount !== undefined ? body.amount : mergedPricingMode === 'fixed' ? current.amount : undefined,
      itemName: body.itemName !== undefined ? body.itemName : current.item_name,
      quantity: body.quantity !== undefined ? body.quantity : current.quantity,
      quantityUnit: body.quantityUnit !== undefined ? body.quantityUnit : current.quantity_unit,
      unitPrice: body.unitPrice !== undefined ? body.unitPrice : current.unit_price,
      rateUnit: body.rateUnit !== undefined ? body.rateUnit : current.rate_unit,
      pricingMode: mergedPricingMode,
      note: body.note !== undefined ? body.note : current.note,
      date:
        body.date !== undefined
          ? body.date
          : typeof current.date === 'string'
            ? current.date.slice(0, 10)
            : current.date?.toISOString().slice(0, 10),
      unusual: body.unusual !== undefined ? body.unusual : current.unusual,
      crop: body.crop !== undefined ? body.crop : current.crop,
      fieldId:
        body.fieldId !== undefined
          ? body.fieldId && (!checkPgConnection() || isUuid(body.fieldId))
            ? body.fieldId
            : null
          : current.field_id,
      receipt: body.receipt !== undefined ? body.receipt : current.receipt,
      split: body.split,
      splitNames: body.splitNames !== undefined ? body.splitNames : current.split_names,
    };

    const validation = validateAndNormalizeTransactionInput(mergedRaw);
    if (validation.error) {
      return res.status(400).json({ success: false, message: validation.error });
    }
    const tx = validation.data;

    let updatedSplitTotal = current.split_total;
    let updatedSplitPeopleCount = current.split_people_count;
    let updatedSplitNames = tx.splitNames;

    if (body.split !== undefined) {
      updatedSplitTotal = body.split ? body.split.total : null;
      updatedSplitPeopleCount = body.split ? body.split.peopleCount : null;
      updatedSplitNames = body.split ? body.split.names : null;
    }

    const result = await query(
      `UPDATE transactions
       SET season_id = $1, farmer_id = $2, type = $3, category = $4, amount = $5,
           note = $6, date = $7, unusual = $8, split_total = $9, split_people_count = $10,
           split_names = $11, crop = $12, field_id = $13, receipt = $14,
           item_name = $15, quantity = $16, quantity_unit = $17, unit_price = $18,
           rate_unit = $19, pricing_mode = $20
       WHERE id = $21
       RETURNING *`,
      [
        tx.seasonId,
        tx.farmerId,
        tx.type,
        tx.category,
        tx.amount,
        tx.note,
        tx.date,
        tx.unusual,
        updatedSplitTotal,
        updatedSplitPeopleCount,
        updatedSplitNames,
        tx.crop,
        tx.fieldId,
        tx.receipt,
        tx.itemName,
        tx.quantity,
        tx.quantityUnit,
        tx.unitPrice,
        tx.rateUnit,
        tx.pricingMode,
        id,
      ]
    );

    res.json({
      success: true,
      data: mapTransaction(result.rows[0]),
    });
  } catch (err) {
    next(err);
  }
};

export const deleteTransaction = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (checkPgConnection() && !isUuid(id)) {
      return res.status(404).json({ success: false, message: 'Transaction not found' });
    }

    const result = await query('DELETE FROM transactions WHERE id = $1 RETURNING id', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Transaction not found' });
    }
    res.json({
      success: true,
      data: { id: result.rows[0].id },
    });
  } catch (err) {
    next(err);
  }
};
