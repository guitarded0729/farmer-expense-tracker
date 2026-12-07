import { query, getClient } from '../config/database.js';
import { validateAndNormalizeTransaction } from '../utils/expenseCalculations.js';

const isUuid = (str) =>
  typeof str === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);

const mapTransaction = (row) => ({
  id: row.id,
  seasonId: row.season_id,
  farmerId: row.farmer_id,
  type: row.type,
  category: row.category,
  amount: Number(row.amount),
  note: row.note || '',
  date: row.date ? (typeof row.date === 'string' ? row.date.slice(0, 10) : row.date.toISOString().slice(0, 10)) : new Date().toISOString().slice(0, 10),
  unusual: Boolean(row.unusual),
  split: row.split_total !== null && row.split_total !== undefined ? {
    total: Number(row.split_total),
    peopleCount: Number(row.split_people_count),
    names: row.split_names || '',
  } : null,
  splitNames: row.split_names || '',
  crop: row.crop || null,
  fieldId: row.field_id || null,
  receipt: row.receipt || null,
  itemName: row.item_name || null,
  quantity: row.quantity !== null && row.quantity !== undefined ? Number(row.quantity) : null,
  quantityUnit: row.quantity_unit || null,
  unitPrice: row.unit_price !== null && row.unit_price !== undefined ? Number(row.unit_price) : null,
  rateUnit: row.rate_unit || null,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export const getTransactions = async (req, res, next) => {
  try {
    const { farmerId, seasonId, type } = req.query;
    const isUuid = (str) => typeof str === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);

    if (farmerId && !isUuid(farmerId)) {
      return res.json({ success: true, data: [] });
    }
    if (seasonId && !isUuid(seasonId)) {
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

export const getTransactionById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const isUuid = (str) => typeof str === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
    if (!isUuid(id)) {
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

export const getSeedNames = async (req, res, next) => {
  try {
    const result = await query(
      `SELECT DISTINCT item_name, note FROM transactions WHERE category = 'seeds' AND type = 'expense'`
    );
    const seen = new Map();
    for (const row of result.rows) {
      const candidate = (row.item_name || row.note || '').trim();
      if (!candidate) continue;
      const key = candidate.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, candidate);
      }
    }
    res.json({
      success: true,
      data: Array.from(seen.values()),
    });
  } catch (err) {
    next(err);
  }
};

export const createTransaction = async (req, res, next) => {
  try {
    const {
      id,
      seasonId,
      farmerId,
      type,
      category,
      amount,
      note = '',
      date = new Date().toISOString().slice(0, 10),
      unusual = false,
      split = null,
      splitNames: rawSplitNames = null,
      crop = null,
      fieldId = null,
      receipt = null,
      itemName = null,
      quantity = null,
      quantityUnit = null,
      unitPrice = null,
      rateUnit = null,
    } = req.body;

    const validation = validateAndNormalizeTransaction({
      type,
      category,
      amount,
      itemName,
      quantity,
      quantityUnit,
      unitPrice,
      rateUnit,
    });
    if (!validation.valid) {
      return res.status(400).json({ success: false, message: validation.message });
    }
    const norm = validation.normalized;

    // Resolve farmerId to a valid PostgreSQL UUID
    let validFarmerId = farmerId;
    if (!isUuid(validFarmerId)) {
      const fRes = await query('SELECT id FROM farmers LIMIT 1');
      if (fRes.rows.length > 0) {
        validFarmerId = fRes.rows[0].id;
      } else {
        return res.status(400).json({ success: false, message: 'No valid farmer profile found in database.' });
      }
    }

    // Resolve seasonId to a valid PostgreSQL UUID
    let validSeasonId = seasonId;
    if (!isUuid(validSeasonId)) {
      const sRes = await query('SELECT id FROM seasons ORDER BY sort_order ASC LIMIT 1');
      if (sRes.rows.length > 0) {
        validSeasonId = sRes.rows[0].id;
      } else {
        const newS = await query(`INSERT INTO seasons (name, sort_order) VALUES ('Kharif 2026', 1) RETURNING id`);
        validSeasonId = newS.rows[0].id;
      }
    }

    const splitTotal = split ? split.total : null;
    const splitPeopleCount = split ? split.peopleCount : null;
    const splitNames = split ? split.names : (rawSplitNames || null);
    const validFieldId = fieldId && isUuid(fieldId) ? fieldId : null;

    let result;
    if (id && isUuid(id)) {
      result = await query(
        `INSERT INTO transactions (id, season_id, farmer_id, type, category, amount, note, date, unusual, split_total, split_people_count, split_names, crop, field_id, receipt, item_name, quantity, quantity_unit, unit_price, rate_unit)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
         RETURNING *`,
        [id, validSeasonId, validFarmerId, type, category, norm.amount, note, date, unusual, splitTotal, splitPeopleCount, splitNames, crop, validFieldId, receipt, norm.itemName, norm.quantity, norm.quantityUnit, norm.unitPrice, norm.rateUnit]
      );
    } else {
      result = await query(
        `INSERT INTO transactions (season_id, farmer_id, type, category, amount, note, date, unusual, split_total, split_people_count, split_names, crop, field_id, receipt, item_name, quantity, quantity_unit, unit_price, rate_unit)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
         RETURNING *`,
        [validSeasonId, validFarmerId, type, category, norm.amount, note, date, unusual, splitTotal, splitPeopleCount, splitNames, crop, validFieldId, receipt, norm.itemName, norm.quantity, norm.quantityUnit, norm.unitPrice, norm.rateUnit]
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
  const rows = Array.isArray(req.body?.transactions) ? req.body.transactions : [];
  if (rows.length === 0) {
    return res.status(400).json({ success: false, message: 'At least one transaction row is required.' });
  }

  const defaultFarmerId = req.body.farmerId || null;
  const defaultSeasonId = req.body.seasonId || null;
  const defaultFieldId = req.body.fieldId || null;

  // Validate all rows upfront before starting DB transaction
  const normalizedRows = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowValidation = validateAndNormalizeTransaction(row);
    if (!rowValidation.valid) {
      return res.status(400).json({
        success: false,
        message: `Row ${i + 1}: ${rowValidation.message}`,
      });
    }
    normalizedRows.push({
      ...row,
      norm: rowValidation.normalized,
      farmerId: row.farmerId || defaultFarmerId,
      seasonId: row.seasonId || defaultSeasonId,
      fieldId: row.fieldId !== undefined ? row.fieldId : defaultFieldId,
    });
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');

    // Resolve default farmer & season if needed
    let fallbackFarmerId = null;
    let fallbackSeasonId = null;

    const created = [];
    for (let i = 0; i < normalizedRows.length; i++) {
      const row = normalizedRows[i];
      let validFarmerId = row.farmerId;
      if (!isUuid(validFarmerId)) {
        if (!fallbackFarmerId) {
          const fRes = await client.query('SELECT id FROM farmers LIMIT 1');
          if (fRes.rows.length > 0) {
            fallbackFarmerId = fRes.rows[0].id;
          } else {
            throw Object.assign(new Error('No valid farmer profile found in database.'), { statusCode: 400 });
          }
        }
        validFarmerId = fallbackFarmerId;
      }

      let validSeasonId = row.seasonId;
      if (!isUuid(validSeasonId)) {
        if (!fallbackSeasonId) {
          const sRes = await client.query('SELECT id FROM seasons ORDER BY sort_order ASC LIMIT 1');
          if (sRes.rows.length > 0) {
            fallbackSeasonId = sRes.rows[0].id;
          } else {
            throw Object.assign(new Error('No valid season found in database.'), { statusCode: 400 });
          }
        }
        validSeasonId = fallbackSeasonId;
      }

      const validFieldId = row.fieldId && isUuid(row.fieldId) ? row.fieldId : null;
      const splitTotal = row.split ? row.split.total : null;
      const splitPeopleCount = row.split ? row.split.peopleCount : null;
      const splitNames = row.split ? row.split.names : (row.splitNames || null);
      const date = row.date || new Date().toISOString().slice(0, 10);

      const insRes = await client.query(
        `INSERT INTO transactions (season_id, farmer_id, type, category, amount, note, date, unusual, split_total, split_people_count, split_names, crop, field_id, receipt, item_name, quantity, quantity_unit, unit_price, rate_unit)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
         RETURNING *`,
        [
          validSeasonId,
          validFarmerId,
          row.type,
          row.category,
          row.norm.amount,
          row.note || '',
          date,
          Boolean(row.unusual),
          splitTotal,
          splitPeopleCount,
          splitNames,
          row.crop || null,
          validFieldId,
          row.receipt || null,
          row.norm.itemName,
          row.norm.quantity,
          row.norm.quantityUnit,
          row.norm.unitPrice,
          row.norm.rateUnit,
        ]
      );
      created.push(mapTransaction(insRes.rows[0]));
    }

    await client.query('COMMIT');
    res.status(201).json({
      success: true,
      data: created,
    });
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* ignore rollback error */
    }
    next(err);
  } finally {
    client.release();
  }
};

export const updateTransaction = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) {
      return res.status(404).json({ success: false, message: 'Transaction not found' });
    }

    const {
      seasonId,
      farmerId,
      type,
      category,
      amount,
      note,
      date,
      unusual,
      split,
      splitNames: rawSplitNames,
      crop,
      fieldId,
      receipt,
      itemName,
      quantity,
      quantityUnit,
      unitPrice,
      rateUnit,
    } = req.body;

    const existing = await query('SELECT * FROM transactions WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Transaction not found' });
    }

    const current = existing.rows[0];
    const updatedSeasonId = seasonId !== undefined ? seasonId : current.season_id;
    const updatedFarmerId = farmerId !== undefined ? farmerId : current.farmer_id;
    const updatedType = type !== undefined ? type : current.type;
    const updatedCategory = category !== undefined ? category : current.category;
    const updatedNote = note !== undefined ? note : current.note;
    const updatedDate = date !== undefined ? date : current.date;
    const updatedUnusual = unusual !== undefined ? unusual : current.unusual;
    const updatedCrop = crop !== undefined ? crop : current.crop;
    const updatedFieldId = fieldId !== undefined ? (fieldId && isUuid(fieldId) ? fieldId : null) : current.field_id;
    const updatedReceipt = receipt !== undefined ? receipt : current.receipt;

    const candidateItemName = itemName !== undefined ? itemName : current.item_name;
    const candidateQuantity = quantity !== undefined ? quantity : current.quantity;
    const candidateQuantityUnit = quantityUnit !== undefined ? quantityUnit : current.quantity_unit;
    const candidateUnitPrice = unitPrice !== undefined ? unitPrice : current.unit_price;
    const candidateRateUnit = rateUnit !== undefined ? rateUnit : current.rate_unit;
    const candidateAmount = amount !== undefined ? amount : current.amount;

    const validation = validateAndNormalizeTransaction({
      type: updatedType,
      category: updatedCategory,
      amount: candidateAmount,
      itemName: candidateItemName,
      quantity: candidateQuantity,
      quantityUnit: candidateQuantityUnit,
      unitPrice: candidateUnitPrice,
      rateUnit: candidateRateUnit,
    });
    if (!validation.valid) {
      return res.status(400).json({ success: false, message: validation.message });
    }
    const norm = validation.normalized;

    let updatedSplitTotal = current.split_total;
    let updatedSplitPeopleCount = current.split_people_count;
    let updatedSplitNames = current.split_names;

    if (split !== undefined) {
      updatedSplitTotal = split ? split.total : null;
      updatedSplitPeopleCount = split ? split.peopleCount : null;
      updatedSplitNames = split ? split.names : null;
    } else if (rawSplitNames !== undefined) {
      updatedSplitNames = rawSplitNames || null;
    }

    const result = await query(
      `UPDATE transactions
       SET season_id = $1, farmer_id = $2, type = $3, category = $4, amount = $5,
           note = $6, date = $7, unusual = $8, split_total = $9, split_people_count = $10,
           split_names = $11, crop = $12, field_id = $13, receipt = $14,
           item_name = $15, quantity = $16, quantity_unit = $17, unit_price = $18, rate_unit = $19
       WHERE id = $20
       RETURNING *`,
      [
        updatedSeasonId,
        updatedFarmerId,
        updatedType,
        updatedCategory,
        norm.amount,
        updatedNote,
        updatedDate,
        updatedUnusual,
        updatedSplitTotal,
        updatedSplitPeopleCount,
        updatedSplitNames,
        updatedCrop,
        updatedFieldId,
        updatedReceipt,
        norm.itemName,
        norm.quantity,
        norm.quantityUnit,
        norm.unitPrice,
        norm.rateUnit,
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
    const isUuid = (str) => typeof str === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
    if (!isUuid(id)) {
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
