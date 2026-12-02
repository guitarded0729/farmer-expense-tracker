import React, { useState, useMemo } from 'react';
import { Plus, Trash2, CheckCircle2, RotateCcw, Layers } from 'lucide-react';
import { useTranslation } from '../context/LanguageContext';
import Modal from './Modal';
import SearchableSeedDropdown from './SearchableSeedDropdown';
import {
  getUnitsForCategory,
  getDefaultPricingMode,
  getDefaultUnitForCategory,
  getCompatibleRateUnits,
  areUnitsCompatible,
  calculateUnitTotal,
  getConversionRatio
} from '../utils/expenseUnits';

const makeEmptyRow = (type, categoryKey, defaultDate, defaultFieldId) => {
  const pricingMode = getDefaultPricingMode(type, categoryKey);
  const defaultUnit = getDefaultUnitForCategory(type, categoryKey);
  return {
    rowId: Math.random().toString(36).slice(2, 10),
    category: categoryKey,
    itemName: '',
    pricingMode,
    quantity: '',
    quantityUnit: defaultUnit,
    unitPrice: '',
    rateUnit: defaultUnit,
    fixedAmount: '',
    crop: '',
    fieldId: defaultFieldId || '',
    date: defaultDate,
    note: ''
  };
};

export default function BatchTransactionModal({
  isOpen,
  onClose,
  type = 'expense',
  CATEGORIES = {},
  INCOME_CATEGORIES = {},
  fields = [],
  activeFarmer,
  activeSeason,
  seedOptions = [],
  onSubmitBatch,
  fmt
}) {
  const { t } = useTranslation();
  const isExpense = type === 'expense';
  const categoryMap = isExpense ? CATEGORIES : INCOME_CATEGORIES;
  const categoryKeys = Object.keys(categoryMap);
  const defaultCategory = categoryKeys[0] || (isExpense ? 'seeds' : 'crop_sale');
  const today = new Date().toISOString().split('T')[0];

  const [defaultDate, setDefaultDate] = useState(today);
  const [defaultFieldId, setDefaultFieldId] = useState('');
  const [rows, setRows] = useState(() => [makeEmptyRow(type, defaultCategory, today, '')]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedSummary, setSavedSummary] = useState(null);

  const resetBatch = () => {
    setRows([makeEmptyRow(type, defaultCategory, defaultDate, defaultFieldId)]);
    setErrorMsg('');
    setSavedSummary(null);
  };

  const handleClose = () => {
    setErrorMsg('');
    setSavedSummary(null);
    onClose();
  };

  const updateRow = (rowId, updater) => {
    setRows((prev) =>
      prev.map((row) => (row.rowId === rowId ? updater(row) : row))
    );
    setErrorMsg('');
  };

  const handleCategoryChange = (rowId, newCategory) => {
    updateRow(rowId, (row) => {
      const units = getUnitsForCategory(type, newCategory);
      const nextPricingMode = units.length === 0 ? 'fixed' : getDefaultPricingMode(type, newCategory);
      const nextUnit = getDefaultUnitForCategory(type, newCategory);
      return {
        ...row,
        category: newCategory,
        pricingMode: nextPricingMode,
        quantityUnit: nextUnit,
        rateUnit: nextUnit
      };
    });
  };

  const handleQuantityUnitChange = (rowId, newQtyUnit) => {
    updateRow(rowId, (row) => {
      const nextRateUnit = areUnitsCompatible(newQtyUnit, row.rateUnit)
        ? row.rateUnit
        : newQtyUnit;
      return {
        ...row,
        quantityUnit: newQtyUnit,
        rateUnit: nextRateUnit
      };
    });
  };

  const handleAddRow = () => {
    setRows((prev) => [...prev, makeEmptyRow(type, defaultCategory, defaultDate, defaultFieldId)]);
  };

  const handleRemoveRow = (rowId) => {
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.rowId !== rowId) : prev));
  };

  const getRowTotal = (row) => {
    if (row.pricingMode === 'fixed') {
      const val = Number(row.fixedAmount);
      return Number.isFinite(val) && val > 0 ? Math.round(val * 100) / 100 : 0;
    }
    return calculateUnitTotal(row.quantity, row.quantityUnit, row.unitPrice, row.rateUnit);
  };

  const overallTotal = useMemo(() => {
    return rows.reduce((sum, r) => sum + getRowTotal(r), 0);
  }, [rows]);

  const handleSubmit = async () => {
    if (!activeFarmer || !activeSeason) {
      setErrorMsg(t('expenses.missing_context'));
      return;
    }

    const preparedRows = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rowNum = i + 1;
      if (row.pricingMode === 'fixed') {
        const amt = Number(row.fixedAmount);
        if (!Number.isFinite(amt) || amt <= 0) {
          setErrorMsg(`${t('batch.row')} ${rowNum}: ${t('expenses.valid_amount_required')}`);
          return;
        }
        preparedRows.push({
          seasonId: activeSeason.id,
          farmerId: activeFarmer.id,
          type,
          category: row.category,
          amount: Math.round(amt * 100) / 100,
          itemName: row.itemName.trim() || null,
          quantity: null,
          quantityUnit: null,
          unitPrice: null,
          rateUnit: null,
          crop: row.crop.trim() || null,
          fieldId: row.fieldId || defaultFieldId || null,
          date: row.date || defaultDate,
          note: row.note.trim() || (row.itemName.trim() ? row.itemName.trim() : ''),
          unusual: false,
          receipt: null,
          splitNames: ''
        });
      } else {
        const qty = Number(row.quantity);
        const price = Number(row.unitPrice);
        if (!Number.isFinite(qty) || qty <= 0) {
          setErrorMsg(`${t('batch.row')} ${rowNum}: ${t('expenses.valid_quantity_required')}`);
          return;
        }
        if (!Number.isFinite(price) || price < 0) {
          setErrorMsg(`${t('batch.row')} ${rowNum}: ${t('expenses.valid_price_required')}`);
          return;
        }
        if (!areUnitsCompatible(row.quantityUnit, row.rateUnit)) {
          setErrorMsg(`${t('batch.row')} ${rowNum}: ${t('expenses.incompatible_units')}`);
          return;
        }
        const total = calculateUnitTotal(qty, row.quantityUnit, price, row.rateUnit);
        if (!Number.isFinite(total) || total <= 0) {
          setErrorMsg(`${t('batch.row')} ${rowNum}: ${t('expenses.valid_total_required')}`);
          return;
        }
        preparedRows.push({
          seasonId: activeSeason.id,
          farmerId: activeFarmer.id,
          type,
          category: row.category,
          amount: total,
          itemName: row.itemName.trim() || null,
          quantity: qty,
          quantityUnit: row.quantityUnit,
          unitPrice: price,
          rateUnit: row.rateUnit,
          crop: row.crop.trim() || null,
          fieldId: row.fieldId || defaultFieldId || null,
          date: row.date || defaultDate,
          note: row.note.trim() || (row.itemName.trim() ? row.itemName.trim() : ''),
          unusual: false,
          receipt: null,
          splitNames: ''
        });
      }
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      await onSubmitBatch({
        transactions: preparedRows,
        farmerId: activeFarmer.id,
        seasonId: activeSeason.id,
        fieldId: defaultFieldId || null
      });
      setSavedSummary({
        count: preparedRows.length,
        total: preparedRows.reduce((s, r) => s + r.amount, 0)
      });
    } catch (err) {
      setErrorMsg(err.message || t('batch.save_failed'));
    } finally {
      setSubmitting(false);
    }
  };

  const getCategoryLabel = (key) =>
    isExpense ? t(`categories.${key}`) : t(`income_categories.${key}`);

  const getUnitLabel = (unit) => t(`units.${unit}`) || unit;

  return (
    <Modal
      isOpen={isOpen}
      title={isExpense ? `📋 ${t('batch.title_expense')}` : `📋 ${t('batch.title_income')}`}
      onClose={handleClose}
      maxWidth={860}
    >
      {savedSummary ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '12px 4px', textAlign: 'center' }}>
          <div style={{ display: 'flex', justifyContent: 'center', color: 'var(--positive)' }}>
            <CheckCircle2 size={44} />
          </div>
          <h3 className="display-font" style={{ fontSize: 18, margin: 0 }}>
            {t('batch.success_title')}
          </h3>
          <p style={{ fontSize: 14, color: 'var(--text-soft)', margin: 0 }}>
            {t('batch.success_message', {
              count: savedSummary.count,
              amount: fmt(savedSummary.total)
            })}
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 8 }}>
            <button type="button" className="btn btn-primary" onClick={resetBatch}>
              <RotateCcw size={15} /> {t('batch.add_another')}
            </button>
            <button type="button" className="btn" onClick={handleClose}>
              {t('common.close')}
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {errorMsg && (
            <div style={{ color: 'var(--danger)', fontSize: 13, fontWeight: 600, backgroundColor: 'var(--danger-soft)', padding: 10, borderRadius: 'var(--radius-sm)' }}>
              ⚠️ {errorMsg}
            </div>
          )}

          {/* Batch Context Bar: Farmer, Season, Default Plot & Date */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: 10,
            padding: 12,
            backgroundColor: 'var(--bg-dark)',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--line)'
          }}>
            <div>
              <span className="form-label">{t('batch.default_date')}</span>
              <input
                type="date"
                className="form-input"
                value={defaultDate}
                onChange={(e) => {
                  const val = e.target.value;
                  setDefaultDate(val);
                  setRows((prev) => prev.map((r) => ({ ...r, date: val })));
                }}
              />
            </div>
            <div>
              <span className="form-label">{t('batch.default_plot')}</span>
              <select
                className="form-select"
                value={defaultFieldId}
                onChange={(e) => {
                  const val = e.target.value;
                  setDefaultFieldId(val);
                  setRows((prev) => prev.map((r) => ({ ...r, fieldId: r.fieldId || val })));
                }}
              >
                <option value="">{t('common.no_field')}</option>
                {fields.map((f) => (
                  <option key={f.id} value={f.id}>
                    📍 {f.name}{f.crop ? ` (${f.crop})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Multi-Row Items */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {rows.map((row, idx) => {
              const catUnits = getUnitsForCategory(type, row.category);
              const compatibleRates = getCompatibleRateUnits(row.quantityUnit);
              const rowTotal = getRowTotal(row);
              const ratio =
                row.pricingMode === 'unit'
                  ? getConversionRatio(row.quantityUnit, row.rateUnit)
                  : null;
              const showConversionHint =
                row.pricingMode === 'unit' &&
                row.quantity &&
                Number(row.quantity) > 0 &&
                row.quantityUnit !== row.rateUnit &&
                ratio !== null;

              return (
                <div
                  key={row.rowId}
                  style={{
                    border: '1px solid var(--line)',
                    borderRadius: 'var(--radius-md)',
                    padding: 12,
                    backgroundColor: 'var(--surface)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10
                  }}
                >
                  {/* Row Header */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="badge badge-neutral">
                        <Layers size={11} /> {t('batch.row')} #{idx + 1}
                      </span>
                      {catUnits.length > 0 && (
                        <div style={{ display: 'inline-flex', borderRadius: 'var(--radius-sm)', border: '1px solid var(--line)', overflow: 'hidden' }}>
                          <button
                            type="button"
                            onClick={() => updateRow(row.rowId, (r) => ({ ...r, pricingMode: 'unit' }))}
                            style={{
                              padding: '4px 10px',
                              fontSize: 11,
                              fontWeight: 700,
                              border: 'none',
                              cursor: 'pointer',
                              backgroundColor: row.pricingMode === 'unit' ? 'var(--primary-soft)' : 'transparent',
                              color: row.pricingMode === 'unit' ? 'var(--primary-dark)' : 'var(--text-soft)'
                            }}
                          >
                            {t('expenses.mode_unit')}
                          </button>
                          <button
                            type="button"
                            onClick={() => updateRow(row.rowId, (r) => ({ ...r, pricingMode: 'fixed' }))}
                            style={{
                              padding: '4px 10px',
                              fontSize: 11,
                              fontWeight: 700,
                              border: 'none',
                              borderLeft: '1px solid var(--line)',
                              cursor: 'pointer',
                              backgroundColor: row.pricingMode === 'fixed' ? 'var(--primary-soft)' : 'transparent',
                              color: row.pricingMode === 'fixed' ? 'var(--primary-dark)' : 'var(--text-soft)'
                            }}
                          >
                            {t('expenses.mode_fixed')}
                          </button>
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <strong className="tabular" style={{ fontSize: 15, color: isExpense ? 'var(--danger)' : 'var(--positive)' }}>
                        {fmt(rowTotal)}
                      </strong>
                      {rows.length > 1 && (
                        <button
                          type="button"
                          className="btn btn-danger"
                          style={{ padding: '4px 8px', minHeight: 34, fontSize: 12 }}
                          onClick={() => handleRemoveRow(row.rowId)}
                          aria-label={t('batch.remove_row')}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Category + Item Name */}
                  <div className="form-row-2col">
                    <div>
                      <span className="form-label">{t('expenses.category_label')} *</span>
                      <select
                        className="form-select"
                        value={row.category}
                        onChange={(e) => handleCategoryChange(row.rowId, e.target.value)}
                      >
                        {categoryKeys.map((k) => (
                          <option key={k} value={k}>
                            {getCategoryLabel(k)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <span className="form-label">{t('expenses.item_name_label')}</span>
                      {isExpense && row.category === 'seeds' ? (
                        <SearchableSeedDropdown
                          value={row.itemName}
                          onChange={(val) => updateRow(row.rowId, (r) => ({ ...r, itemName: val }))}
                          seedOptions={seedOptions}
                        />
                      ) : (
                        <input
                          className="form-input"
                          placeholder={t('expenses.item_name_placeholder')}
                          value={row.itemName}
                          onChange={(e) => updateRow(row.rowId, (r) => ({ ...r, itemName: e.target.value }))}
                        />
                      )}
                    </div>
                  </div>

                  {/* Quantity + Unit + Rate + Rate Unit OR Fixed Amount */}
                  {row.pricingMode === 'unit' && catUnits.length > 0 ? (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8 }}>
                      <div>
                        <span className="form-label">{t('expenses.quantity_label')} *</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="any"
                          className="form-input"
                          placeholder="0"
                          value={row.quantity}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val !== '' && Number(val) < 0) return;
                            updateRow(row.rowId, (r) => ({ ...r, quantity: val }));
                          }}
                        />
                      </div>

                      <div>
                        <span className="form-label">{t('expenses.quantity_unit_label')}</span>
                        <select
                          className="form-select"
                          value={row.quantityUnit}
                          onChange={(e) => handleQuantityUnitChange(row.rowId, e.target.value)}
                        >
                          {catUnits.map((u) => (
                            <option key={u} value={u}>
                              {getUnitLabel(u)}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <span className="form-label">{t('expenses.unit_price_label')} *</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="any"
                          className="form-input"
                          placeholder="0"
                          value={row.unitPrice}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val !== '' && Number(val) < 0) return;
                            updateRow(row.rowId, (r) => ({ ...r, unitPrice: val }));
                          }}
                        />
                      </div>

                      <div>
                        <span className="form-label">{t('expenses.rate_unit_label')}</span>
                        <select
                          className="form-select"
                          value={row.rateUnit}
                          onChange={(e) => updateRow(row.rowId, (r) => ({ ...r, rateUnit: e.target.value }))}
                        >
                          {compatibleRates.map((u) => (
                            <option key={u} value={u}>
                              {t('expenses.per_unit_prefix')} {getUnitLabel(u)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <span className="form-label">{t('common.amount')} *</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        className="form-input"
                        placeholder="e.g. 5000"
                        value={row.fixedAmount}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val !== '' && Number(val) < 0) return;
                          updateRow(row.rowId, (r) => ({ ...r, fixedAmount: val }));
                        }}
                      />
                    </div>
                  )}

                  {showConversionHint && (
                    <div style={{ fontSize: 11, color: 'var(--primary-dark)', backgroundColor: 'var(--primary-soft)', padding: '6px 10px', borderRadius: 'var(--radius-sm)' }}>
                      {Number(row.quantity)} {getUnitLabel(row.quantityUnit)} = {(Number(row.quantity) * ratio).toLocaleString('en-IN', { maximumFractionDigits: 4 })} {getUnitLabel(row.rateUnit)}
                    </div>
                  )}

                  {/* Plot, Crop & Note */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
                    <div>
                      <span className="form-label">{t('common.field')}</span>
                      <select
                        className="form-select"
                        value={row.fieldId}
                        onChange={(e) => updateRow(row.rowId, (r) => ({ ...r, fieldId: e.target.value }))}
                      >
                        <option value="">{t('common.no_field')}</option>
                        {fields.map((f) => (
                          <option key={f.id} value={f.id}>
                            📍 {f.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <span className="form-label">{t('common.crop')}</span>
                      <input
                        className="form-input"
                        placeholder={t('expenses.crop_placeholder')}
                        value={row.crop}
                        onChange={(e) => updateRow(row.rowId, (r) => ({ ...r, crop: e.target.value }))}
                      />
                    </div>
                    <div>
                      <span className="form-label">{t('common.note')}</span>
                      <input
                        className="form-input"
                        placeholder={t('expenses.note_placeholder')}
                        value={row.note}
                        onChange={(e) => updateRow(row.rowId, (r) => ({ ...r, note: e.target.value }))}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Add Row Button */}
          <button
            type="button"
            className="btn btn-secondary"
            style={{ width: '100%', justifyContent: 'center' }}
            onClick={handleAddRow}
          >
            <Plus size={16} /> {isExpense ? t('batch.add_expense_row') : t('batch.add_income_row')}
          </button>

          {/* Prominent Overall Total Summary */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '14px 16px',
            borderRadius: 'var(--radius-md)',
            backgroundColor: isExpense ? 'var(--danger-soft)' : 'var(--positive-soft)',
            border: `1px solid ${isExpense ? 'rgba(211,47,47,0.2)' : 'rgba(46,125,50,0.2)'}`,
            flexWrap: 'wrap',
            gap: 8
          }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-soft)', textTransform: 'uppercase' }}>
                {isExpense ? t('batch.overall_expense') : t('batch.overall_income')} ({rows.length} {t('batch.items')})
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-soft)' }}>
                {t('batch.individual_records_note')}
              </div>
            </div>
            <strong
              className="tabular"
              style={{
                fontSize: 24,
                fontWeight: 800,
                color: isExpense ? 'var(--danger)' : 'var(--positive)'
              }}
            >
              {fmt(overallTotal)}
            </strong>
          </div>

          {/* Actions */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className="btn" style={{ flex: '1 1 120px' }} onClick={handleClose} disabled={submitting}>
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              style={{
                flex: '1 1 180px',
                backgroundColor: isExpense ? 'var(--primary)' : 'var(--positive)',
                borderColor: isExpense ? 'var(--primary-dark)' : 'var(--positive)'
              }}
              onClick={handleSubmit}
              disabled={submitting}
            >
              {submitting ? t('common.saving') : `${t('batch.save_all')} (${rows.length})`}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
