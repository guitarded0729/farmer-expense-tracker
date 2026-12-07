import { useState, useMemo } from 'react';
import { Plus, Trash2, CheckCircle, AlertTriangle, RotateCcw, Layers } from 'lucide-react';
import { useTranslation } from '../context/LanguageContext';
import Modal from './Modal';
import SeedNameCombobox from './SeedNameCombobox';
import {
  getCategoryUnits,
  getDefaultUnitForCategory,
  getDefaultPricingModeForCategory,
  getCompatibleRateUnits,
  areUnitsCompatible,
  calculateUnitAmount,
  formatNumberIN,
} from '../utils/expenseUnits';

const makeRowUid = () => 'row-' + Math.random().toString(36).slice(2, 9);

function createEmptyRow({ type = 'expense', category, defaultDate, defaultFieldId }) {
  const defaultCat = category || (type === 'expense' ? 'seeds' : 'crop_sale');
  const qUnit = getDefaultUnitForCategory(defaultCat, type);
  return {
    rowId: makeRowUid(),
    category: defaultCat,
    itemName: '',
    pricingMode: getDefaultPricingModeForCategory(defaultCat, type),
    quantity: '',
    quantityUnit: qUnit,
    unitPrice: '',
    rateUnit: qUnit,
    fixedAmount: '',
    crop: '',
    fieldId: defaultFieldId || '',
    date: defaultDate || new Date().toISOString().slice(0, 10),
    note: '',
  };
}

export default function BatchTransactionForm(props) {
  if (!props.isOpen) return null;
  return <BatchTransactionFormInner key={`${props.type}-${props.activeSeason?.id || 'none'}`} {...props} />;
}

function BatchTransactionFormInner({
  isOpen,
  onClose,
  type = 'expense',
  activeFarmer,
  activeSeason,
  seasons = [],
  fields = [],
  CATEGORIES = {},
  INCOME_CATEGORIES = {},
  seedOptions = [],
  onSubmitBatch,
  fmt,
}) {
  const { t } = useTranslation();
  const isExpense = type === 'expense';
  const categoryMap = isExpense ? CATEGORIES : INCOME_CATEGORIES;
  const categoryKeys = Object.keys(categoryMap);

  const today = new Date().toISOString().slice(0, 10);
  const [selectedSeasonId, setSelectedSeasonId] = useState(activeSeason?.id || seasons[0]?.id || '');
  const [defaultFieldId, setDefaultFieldId] = useState('');
  const [defaultDate, setDefaultDate] = useState(today);
  const [rows, setRows] = useState(() => [
    createEmptyRow({
      type,
      category: categoryKeys[0],
      defaultDate: today,
      defaultFieldId: '',
    }),
  ]);
  const [rowErrors, setRowErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [saving, setSaving] = useState(false);
  const [successInfo, setSuccessInfo] = useState(null);

  const farmerFields = useMemo(() => {
    if (!activeFarmer) return [];
    return fields.filter((f) => f.farmerId === activeFarmer.id);
  }, [fields, activeFarmer]);

  const getCategoryLabel = (catKey) => {
    const key = isExpense ? `categories.${catKey}` : `income_categories.${catKey}`;
    const translated = t(key);
    return translated !== key ? translated : categoryMap[catKey]?.label || catKey;
  };

  const getUnitLabel = (unitKey) => {
    const key = `units.${unitKey}`;
    const translated = t(key);
    return translated !== key ? translated : unitKey;
  };

  const getRowCalculation = (row) => {
    if (row.pricingMode === 'unit') {
      return calculateUnitAmount({
        quantity: row.quantity,
        quantityUnit: row.quantityUnit,
        unitPrice: row.unitPrice,
        rateUnit: row.rateUnit,
      });
    }
    const amt = Number(row.fixedAmount);
    if (row.fixedAmount === '' || !Number.isFinite(amt) || amt <= 0) {
      return { valid: false, total: 0 };
    }
    return { valid: true, total: Math.round((amt + Number.EPSILON) * 100) / 100 };
  };

  const overallTotal = useMemo(() => {
    const sum = rows.reduce((acc, row) => {
      const calc = getRowCalculation(row);
      return acc + (calc.valid ? calc.total : 0);
    }, 0);
    return Math.round((sum + Number.EPSILON) * 100) / 100;
  }, [rows]);

  const handleDefaultFieldChange = (newFieldId) => {
    const prevFieldId = defaultFieldId;
    setDefaultFieldId(newFieldId);
    setRows((prev) =>
      prev.map((r) => (r.fieldId === '' || r.fieldId === prevFieldId ? { ...r, fieldId: newFieldId } : r))
    );
  };

  const handleDefaultDateChange = (newDate) => {
    const prevDate = defaultDate;
    setDefaultDate(newDate);
    setRows((prev) =>
      prev.map((r) => (r.date === prevDate ? { ...r, date: newDate } : r))
    );
  };

  const handleAddRow = () => {
    setRows((prev) => [
      ...prev,
      createEmptyRow({
        type,
        category: categoryKeys[0],
        defaultDate,
        defaultFieldId,
      }),
    ]);
    setSubmitError('');
  };

  const handleRemoveRow = (rowId) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((r) => r.rowId !== rowId));
    setRowErrors((prev) => {
      const copy = { ...prev };
      delete copy[rowId];
      return copy;
    });
  };

  const updateRow = (rowId, updater) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.rowId !== rowId) return r;
        return typeof updater === 'function' ? updater(r) : { ...r, ...updater };
      })
    );
    setRowErrors((prev) => {
      if (!prev[rowId]) return prev;
      const copy = { ...prev };
      delete copy[rowId];
      return copy;
    });
    setSubmitError('');
  };

  const handleCategoryChange = (rowId, newCategory) => {
    updateRow(rowId, (row) => {
      const nextUnit = getDefaultUnitForCategory(newCategory, type);
      const nextMode = getDefaultPricingModeForCategory(newCategory, type);
      return {
        ...row,
        category: newCategory,
        pricingMode: nextMode,
        quantityUnit: nextUnit,
        rateUnit: nextUnit,
      };
    });
  };

  const handleQuantityUnitChange = (rowId, newQtyUnit) => {
    updateRow(rowId, (row) => {
      const keepRate =
        row.rateUnit &&
        row.rateUnit !== row.quantityUnit &&
        areUnitsCompatible(newQtyUnit, row.rateUnit);
      return {
        ...row,
        quantityUnit: newQtyUnit,
        rateUnit: keepRate ? row.rateUnit : newQtyUnit,
      };
    });
  };

  const handleStartAnotherBatch = () => {
    setRows([
      createEmptyRow({
        type,
        category: categoryKeys[0],
        defaultDate,
        defaultFieldId,
      }),
    ]);
    setRowErrors({});
    setSubmitError('');
    setSuccessInfo(null);
  };

  const handleSubmit = async () => {
    if (!activeFarmer?.id || !selectedSeasonId) {
      setSubmitError(t('batch.missing_context') || 'Please select a valid farmer and season.');
      return;
    }

    const errors = {};
    const payloadRows = [];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.category) {
        errors[r.rowId] = t('validation.category_required') || 'Category is required.';
        continue;
      }
      if (!r.date) {
        errors[r.rowId] = t('validation.date_required') || 'Date is required.';
        continue;
      }

      if (r.pricingMode === 'unit') {
        const calc = calculateUnitAmount({
          quantity: r.quantity,
          quantityUnit: r.quantityUnit,
          unitPrice: r.unitPrice,
          rateUnit: r.rateUnit,
        });
        if (!calc.valid) {
          errors[r.rowId] = t(calc.errorKey) || 'Enter a valid positive quantity, price per unit, and compatible units.';
          continue;
        }
        payloadRows.push({
          type,
          category: r.category,
          itemName: r.itemName.trim() || null,
          pricingMode: 'unit',
          quantity: calc.quantity,
          quantityUnit: calc.quantityUnit,
          unitPrice: calc.unitPrice,
          rateUnit: calc.rateUnit,
          amount: calc.total,
          crop: r.crop.trim() || null,
          fieldId: r.fieldId || null,
          date: r.date,
          note: r.note.trim() || '',
          unusual: false,
        });
      } else {
        const amt = Number(r.fixedAmount);
        if (r.fixedAmount === '' || !Number.isFinite(amt) || amt <= 0) {
          errors[r.rowId] = t('validation.invalid_amount') || 'Please enter a valid positive amount in ₹.';
          continue;
        }
        payloadRows.push({
          type,
          category: r.category,
          itemName: r.itemName.trim() || null,
          pricingMode: 'fixed',
          quantity: null,
          quantityUnit: null,
          unitPrice: null,
          rateUnit: null,
          amount: Math.round((amt + Number.EPSILON) * 100) / 100,
          crop: r.crop.trim() || null,
          fieldId: r.fieldId || null,
          date: r.date,
          note: r.note.trim() || '',
          unusual: false,
        });
      }
    }

    if (Object.keys(errors).length > 0) {
      setRowErrors(errors);
      setSubmitError(
        t('batch.fix_row_errors', { count: Object.keys(errors).length }) ||
          'Please fix the highlighted rows before saving.'
      );
      return;
    }

    setSaving(true);
    setSubmitError('');
    try {
      const result = await onSubmitBatch({
        farmerId: activeFarmer.id,
        seasonId: selectedSeasonId,
        rows: payloadRows,
      });
      setSuccessInfo({
        count: result?.count || payloadRows.length,
        totalAmount: result?.totalAmount ?? overallTotal,
      });
    } catch (err) {
      setSubmitError(err?.message || t('batch.save_failed') || 'Failed to save batch transactions.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      maxWidth={1020}
      title={
        isExpense
          ? `📋 ${t('batch.expense_title') || 'Consolidated Multi-Row Expense Entry'}`
          : `📋 ${t('batch.income_title') || 'Consolidated Multi-Row Income Entry'}`
      }
      onClose={onClose}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {successInfo ? (
          <div
            className="animate-fade-in"
            style={{
              padding: '24px 20px',
              backgroundColor: 'var(--positive-soft)',
              border: '1px solid rgba(46, 125, 50, 0.25)',
              borderRadius: 'var(--radius-md)',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <CheckCircle size={40} color="var(--positive)" />
            <h4 className="display-font" style={{ fontSize: 18, margin: 0, color: 'var(--primary-dark)' }}>
              {t('batch.success_title') || 'Batch Saved Successfully!'}
            </h4>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--text)' }}>
              {t('batch.success_desc', {
                count: successInfo.count,
                amount: fmt(successInfo.totalAmount),
              }) ||
                `Saved ${successInfo.count} individual transaction(s) totaling ${fmt(successInfo.totalAmount)}.`}
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', marginTop: 6 }}>
              <button type="button" className="btn btn-primary" onClick={handleStartAnotherBatch}>
                <RotateCcw size={15} /> {t('batch.start_another') || 'Start Another Batch'}
              </button>
              <button type="button" className="btn" onClick={onClose}>
                {t('common.close') || 'Close'}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Top Context & Batch Defaults Bar */}
            <div
              style={{
                backgroundColor: 'var(--bg-dark)',
                border: '1px solid var(--line)',
                borderRadius: 'var(--radius-md)',
                padding: '12px 14px',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: 12,
              }}
            >
              <div>
                <span className="form-label" style={{ marginBottom: 4 }}>
                  {t('batch.farmer_label') || 'Farmer'}
                </span>
                <div
                  style={{
                    minHeight: 40,
                    display: 'flex',
                    alignItems: 'center',
                    padding: '6px 10px',
                    backgroundColor: 'var(--surface)',
                    border: '1px solid var(--line)',
                    borderRadius: 'var(--radius-md)',
                    fontSize: 13,
                    fontWeight: 700,
                    wordBreak: 'break-word',
                  }}
                >
                  👨‍🌾 {(activeFarmer?.name || '').trim() || t('common.unnamed_farmer') || 'Unnamed Farmer'}
                  {activeFarmer?.farmName ? ` • ${activeFarmer.farmName}` : ''}
                </div>
              </div>

              <div>
                <span className="form-label" style={{ marginBottom: 4 }}>
                  {t('batch.season_label') || 'Season'} *
                </span>
                <select
                  className="form-select"
                  style={{ minHeight: 40, height: 40, fontSize: 13 }}
                  value={selectedSeasonId}
                  onChange={(e) => setSelectedSeasonId(e.target.value)}
                >
                  {seasons.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="form-label" style={{ marginBottom: 4 }}>
                  {t('batch.default_plot') || 'Default Plot (Optional)'}
                </span>
                <select
                  className="form-select"
                  style={{ minHeight: 40, height: 40, fontSize: 13 }}
                  value={defaultFieldId}
                  onChange={(e) => handleDefaultFieldChange(e.target.value)}
                >
                  <option value="">{t('common.no_field') || 'No Field Associated'}</option>
                  {farmerFields.map((f) => (
                    <option key={f.id} value={f.id}>
                      📍 {f.name} {f.crop ? `(${f.crop})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="form-label" style={{ marginBottom: 4 }}>
                  {t('batch.default_date') || 'Default Date'}
                </span>
                <input
                  type="date"
                  className="form-input"
                  style={{ minHeight: 40, height: 40, fontSize: 13 }}
                  value={defaultDate}
                  onChange={(e) => handleDefaultDateChange(e.target.value)}
                />
              </div>
            </div>

            {submitError && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '10px 12px',
                  backgroundColor: 'var(--danger-soft)',
                  border: '1px solid rgba(211, 47, 47, 0.2)',
                  borderRadius: 'var(--radius-md)',
                  color: 'var(--danger)',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                <span>{submitError}</span>
              </div>
            )}

            {/* Rows List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {rows.map((row, idx) => {
                const calc = getRowCalculation(row);
                const categoryUnits = getCategoryUnits(row.category, type);
                const rateUnits = getCompatibleRateUnits(row.quantityUnit, row.category);
                const hasConversion =
                  row.pricingMode === 'unit' &&
                  row.rateUnit &&
                  row.quantityUnit &&
                  row.rateUnit !== row.quantityUnit &&
                  areUnitsCompatible(row.quantityUnit, row.rateUnit);
                const rowErr = rowErrors[row.rowId];

                return (
                  <div
                    key={row.rowId}
                    style={{
                      border: `1px solid ${rowErr ? 'var(--danger)' : 'var(--line)'}`,
                      borderLeft: `4px solid ${rowErr ? 'var(--danger)' : isExpense ? 'var(--primary)' : 'var(--positive)'}`,
                      borderRadius: 'var(--radius-md)',
                      padding: '12px 14px',
                      backgroundColor: 'var(--surface)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    {/* Row Header */}
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 8,
                        borderBottom: '1px solid var(--line)',
                        paddingBottom: 8,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span className="badge badge-neutral" style={{ fontSize: 11, fontWeight: 700 }}>
                          <Layers size={11} /> {t('batch.row_label', { number: idx + 1 }) || `Item #${idx + 1}`}
                        </span>

                        {/* Pricing Mode Switcher */}
                        <div
                          style={{
                            display: 'inline-flex',
                            backgroundColor: 'var(--bg-dark)',
                            borderRadius: 'var(--radius-sm)',
                            padding: 2,
                            border: '1px solid var(--line)',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => updateRow(row.rowId, { pricingMode: 'unit' })}
                            style={{
                              padding: '4px 10px',
                              fontSize: 11,
                              fontWeight: 700,
                              borderRadius: 'var(--radius-sm)',
                              border: 'none',
                              cursor: 'pointer',
                              backgroundColor: row.pricingMode === 'unit' ? 'var(--primary)' : 'transparent',
                              color: row.pricingMode === 'unit' ? '#fff' : 'var(--text-soft)',
                            }}
                          >
                            {t('expenses.mode_unit') || 'Qty × Rate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => updateRow(row.rowId, { pricingMode: 'fixed' })}
                            style={{
                              padding: '4px 10px',
                              fontSize: 11,
                              fontWeight: 700,
                              borderRadius: 'var(--radius-sm)',
                              border: 'none',
                              cursor: 'pointer',
                              backgroundColor: row.pricingMode === 'fixed' ? 'var(--primary)' : 'transparent',
                              color: row.pricingMode === 'fixed' ? '#fff' : 'var(--text-soft)',
                            }}
                          >
                            {t('expenses.mode_fixed') || 'Fixed Amount'}
                          </button>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span
                          className="tabular"
                          style={{
                            fontSize: 16,
                            fontWeight: 800,
                            color: calc.valid
                              ? isExpense
                                ? 'var(--primary-dark)'
                                : 'var(--positive)'
                              : 'var(--text-soft)',
                          }}
                        >
                          {fmt(calc.valid ? calc.total : 0)}
                        </span>
                        <button
                          type="button"
                          className="btn btn-danger"
                          disabled={rows.length <= 1}
                          onClick={() => handleRemoveRow(row.rowId)}
                          title={t('batch.remove_row') || 'Remove row'}
                          style={{ minHeight: 34, padding: '4px 10px', fontSize: 12 }}
                        >
                          <Trash2 size={13} /> {t('batch.remove') || 'Remove'}
                        </button>
                      </div>
                    </div>

                    {/* Primary Row Fields */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))',
                        gap: 10,
                      }}
                    >
                      {/* Category */}
                      <div>
                        <span className="form-label" style={{ fontSize: 11, marginBottom: 4 }}>
                          {t('expenses.category_label') || 'Category'} *
                        </span>
                        <select
                          className="form-select"
                          style={{ minHeight: 40, height: 40, fontSize: 13 }}
                          value={row.category}
                          onChange={(e) => handleCategoryChange(row.rowId, e.target.value)}
                        >
                          {categoryKeys.map((key) => (
                            <option key={key} value={key}>
                              {getCategoryLabel(key)}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Item Name (or Searchable Seed Dropdown for Seeds!) */}
                      <div>
                        <span className="form-label" style={{ fontSize: 11, marginBottom: 4 }}>
                          {isExpense && row.category === 'seeds'
                            ? t('expenses.seed_name_label') || 'Seed Name / Variety'
                            : t('expenses.item_name_label') || 'Item / Expense Name'}
                        </span>
                        {isExpense && row.category === 'seeds' ? (
                          <SeedNameCombobox
                            compact
                            value={row.itemName}
                            options={seedOptions}
                            onChange={(val, opt) =>
                              updateRow(row.rowId, (cur) => ({
                                ...cur,
                                itemName: val,
                                crop: opt?.crop && !cur.crop.trim() ? opt.crop : cur.crop,
                              }))
                            }
                          />
                        ) : (
                          <input
                            className="form-input"
                            style={{ minHeight: 40, height: 40, fontSize: 13 }}
                            placeholder={
                              isExpense
                                ? t('expenses.item_name_placeholder') || 'e.g. Urea, Insecticide, Rental'
                                : t('income.item_name_placeholder') || 'e.g. Wheat Harvest'
                            }
                            value={row.itemName}
                            onChange={(e) => updateRow(row.rowId, { itemName: e.target.value })}
                          />
                        )}
                      </div>

                      {row.pricingMode === 'unit' ? (
                        <>
                          {/* Quantity */}
                          <div>
                            <span className="form-label" style={{ fontSize: 11, marginBottom: 4 }}>
                              {t('expenses.quantity_label') || 'Quantity'} *
                            </span>
                            <input
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="any"
                              className="form-input"
                              style={{ minHeight: 40, height: 40, fontSize: 14, fontWeight: 700 }}
                              placeholder="0"
                              value={row.quantity}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === '' || Number(val) >= 0) {
                                  updateRow(row.rowId, { quantity: val });
                                }
                              }}
                            />
                          </div>

                          {/* Quantity Unit */}
                          <div>
                            <span className="form-label" style={{ fontSize: 11, marginBottom: 4 }}>
                              {t('expenses.quantity_unit_label') || 'Quantity Unit'} *
                            </span>
                            <select
                              className="form-select"
                              style={{ minHeight: 40, height: 40, fontSize: 13 }}
                              value={row.quantityUnit}
                              onChange={(e) => handleQuantityUnitChange(row.rowId, e.target.value)}
                            >
                              {categoryUnits.map((u) => (
                                <option key={u} value={u}>
                                  {getUnitLabel(u)}
                                </option>
                              ))}
                            </select>
                          </div>

                          {/* Price Per Unit */}
                          <div>
                            <span className="form-label" style={{ fontSize: 11, marginBottom: 4 }}>
                              {t('expenses.unit_price_label') || 'Price Per Unit (₹)'} *
                            </span>
                            <input
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="any"
                              className="form-input"
                              style={{ minHeight: 40, height: 40, fontSize: 14, fontWeight: 700 }}
                              placeholder="0"
                              value={row.unitPrice}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === '' || Number(val) >= 0) {
                                  updateRow(row.rowId, { unitPrice: val });
                                }
                              }}
                            />
                          </div>

                          {/* Rate Unit */}
                          <div>
                            <span className="form-label" style={{ fontSize: 11, marginBottom: 4 }}>
                              {t('expenses.rate_unit_label') || 'Rate Unit'} *
                            </span>
                            <select
                              className="form-select"
                              style={{ minHeight: 40, height: 40, fontSize: 13 }}
                              value={row.rateUnit}
                              onChange={(e) => updateRow(row.rowId, { rateUnit: e.target.value })}
                            >
                              {rateUnits.map((u) => (
                                <option key={u} value={u}>
                                  {t('expenses.per_unit', { unit: getUnitLabel(u) }) || `Per ${getUnitLabel(u)}`}
                                </option>
                              ))}
                            </select>
                          </div>
                        </>
                      ) : (
                        <div>
                          <span className="form-label" style={{ fontSize: 11, marginBottom: 4 }}>
                            {t('common.amount') || 'Amount (₹)'} *
                          </span>
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="any"
                            className="form-input"
                            style={{ minHeight: 40, height: 40, fontSize: 14, fontWeight: 700 }}
                            placeholder="0"
                            value={row.fixedAmount}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === '' || Number(val) >= 0) {
                                updateRow(row.rowId, { fixedAmount: val });
                              }
                            }}
                          />
                        </div>
                      )}
                    </div>

                    {/* Conversion hint if converting units */}
                    {hasConversion && calc.valid && (
                      <div
                        style={{
                          fontSize: 12,
                          color: 'var(--primary-dark)',
                          backgroundColor: 'var(--primary-soft)',
                          padding: '6px 10px',
                          borderRadius: 'var(--radius-sm)',
                          fontWeight: 600,
                        }}
                      >
                        🔄 {formatNumberIN(calc.quantity)} {getUnitLabel(calc.quantityUnit)} ={' '}
                        {formatNumberIN(calc.convertedQuantity)} {getUnitLabel(calc.rateUnit)} ×{' '}
                        {fmt(calc.unitPrice)}/{getUnitLabel(calc.rateUnit)} = {fmt(calc.total)}
                      </div>
                    )}

                    {/* Secondary Row Metadata: Plot, Crop, Date, Notes */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                        gap: 8,
                      }}
                    >
                      <div>
                        <span className="form-label" style={{ fontSize: 11, marginBottom: 4 }}>
                          {t('common.field') || 'Plot / Field'}
                        </span>
                        <select
                          className="form-select"
                          style={{ minHeight: 38, height: 38, fontSize: 12 }}
                          value={row.fieldId}
                          onChange={(e) => updateRow(row.rowId, { fieldId: e.target.value })}
                        >
                          <option value="">{t('common.no_field') || 'No Field Associated'}</option>
                          {farmerFields.map((f) => (
                            <option key={f.id} value={f.id}>
                              📍 {f.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <span className="form-label" style={{ fontSize: 11, marginBottom: 4 }}>
                          {t('common.crop') || 'Crop'}
                        </span>
                        <input
                          className="form-input"
                          style={{ minHeight: 38, height: 38, fontSize: 12 }}
                          placeholder={t('expenses.crop_placeholder') || 'e.g. Wheat'}
                          value={row.crop}
                          onChange={(e) => updateRow(row.rowId, { crop: e.target.value })}
                        />
                      </div>

                      <div>
                        <span className="form-label" style={{ fontSize: 11, marginBottom: 4 }}>
                          {t('common.date') || 'Date'}
                        </span>
                        <input
                          type="date"
                          className="form-input"
                          style={{ minHeight: 38, height: 38, fontSize: 12 }}
                          value={row.date}
                          onChange={(e) => updateRow(row.rowId, { date: e.target.value })}
                        />
                      </div>

                      <div>
                        <span className="form-label" style={{ fontSize: 11, marginBottom: 4 }}>
                          {t('common.note') || 'Notes (Optional)'}
                        </span>
                        <input
                          className="form-input"
                          style={{ minHeight: 38, height: 38, fontSize: 12 }}
                          placeholder={t('expenses.note_placeholder') || 'Optional note...'}
                          value={row.note}
                          onChange={(e) => updateRow(row.rowId, { note: e.target.value })}
                        />
                      </div>
                    </div>

                    {rowErr && (
                      <div style={{ fontSize: 12, color: 'var(--danger)', fontWeight: 600 }}>
                        ⚠️ {rowErr}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Add Row Button */}
            <div>
              <button type="button" className="btn btn-secondary" onClick={handleAddRow} style={{ width: '100%' }}>
                <Plus size={16} />{' '}
                {isExpense ? t('batch.add_expense_row') || 'Add Expense Row' : t('batch.add_income_row') || 'Add Income Row'}
              </button>
            </div>

            {/* Prominent Overall Total Summary & Save Bar */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12,
                padding: '14px 16px',
                backgroundColor: isExpense ? 'var(--primary-soft)' : 'var(--positive-soft)',
                border: `1.5px solid ${isExpense ? 'var(--primary)' : 'var(--positive)'}`,
                borderRadius: 'var(--radius-md)',
              }}
            >
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-soft)', textTransform: 'uppercase' }}>
                  {isExpense
                    ? t('batch.overall_expense') || 'Overall Expense'
                    : t('batch.overall_income') || 'Overall Income'}{' '}
                  ({rows.length} {rows.length === 1 ? t('batch.item_singular') || 'row' : t('batch.item_plural') || 'rows'})
                </div>
                <div
                  className="display-font tabular"
                  style={{
                    fontSize: 26,
                    fontWeight: 800,
                    color: isExpense ? 'var(--primary-dark)' : 'var(--positive)',
                    lineHeight: 1.2,
                  }}
                >
                  {fmt(overallTotal)}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <button type="button" className="btn" onClick={onClose} disabled={saving}>
                  {t('common.cancel') || 'Cancel'}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleSubmit}
                  disabled={saving}
                  style={{
                    minWidth: 170,
                    backgroundColor: isExpense ? 'var(--primary)' : 'var(--positive)',
                    borderColor: isExpense ? 'var(--primary-dark)' : 'var(--positive)',
                  }}
                >
                  {saving
                    ? t('common.saving') || 'Saving...'
                    : isExpense
                      ? t('batch.save_all_expenses') || 'Save All Expenses'
                      : t('batch.save_all_income') || 'Save All Income'}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
