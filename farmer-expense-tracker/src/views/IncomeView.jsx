import { useState, useMemo } from 'react';
import { Plus, Search, Filter, RefreshCw, Upload, Download, Layers } from 'lucide-react';
import { useTranslation } from '../context/LanguageContext';
import TransactionCard from '../components/TransactionCard';
import EmptyState from '../components/EmptyState';
import Modal from '../components/Modal';
import BatchTransactionForm from '../components/BatchTransactionForm';
import {
  getCategoryUnits,
  getDefaultUnitForCategory,
  getCompatibleRateUnits,
  areUnitsCompatible,
  calculateUnitAmount,
  formatNumberIN
} from '../utils/expenseUnits';

export default function IncomeView({
  transactions = [],
  fields = [],
  seasons = [],
  activeSeason,
  activeFarmer,
  onAddTransaction,
  onAddTransactionsBatch,
  onUpdateTransaction,
  onDeleteTransaction,
  onImportCsv,
  onExportCsv,
  INCOME_CATEGORIES,
  fmt
}) {
  const { t, lang } = useTranslation();
  const [showAddModal, setShowAddModal] = useState(false);
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [editingTx, setEditingTx] = useState(null);

  // Filter States
  const [search, setSearch] = useState('');
  const [cropFilter, setCropFilter] = useState('ALL');
  const [fieldFilter, setFieldFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Form States
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('');
  const [itemName, setItemName] = useState('');
  const [pricingMode, setPricingMode] = useState('fixed');
  const [quantity, setQuantity] = useState('');
  const [quantityUnit, setQuantityUnit] = useState('quintal');
  const [unitPrice, setUnitPrice] = useState('');
  const [rateUnit, setRateUnit] = useState('quintal');
  const [crop, setCrop] = useState('');
  const [fieldId, setFieldId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [note, setNote] = useState('');
  const [receiptBase64, setReceiptBase64] = useState(null);
  const [formError, setFormError] = useState('');

  // Modal Image Preview
  const [previewImage, setPreviewImage] = useState(null);

  const getIncomeCategoryLabel = (key) => {
    const k = `income_categories.${key}`;
    const v = t(k);
    return v !== k ? v : (INCOME_CATEGORIES[key]?.label || key);
  };

  const getUnitLabel = (u) => {
    if (!u) return '';
    const k = `units.${u}`;
    const v = t(k);
    return v !== k ? v : u;
  };

  const farmerFields = useMemo(() => {
    if (!activeFarmer) return [];
    return fields.filter((f) => f.farmerId === activeFarmer.id);
  }, [fields, activeFarmer]);

  // 1. Filter income transactions
  const incomeTxs = useMemo(() => {
    if (!activeSeason || !activeFarmer) return [];
    return transactions.filter(
      (tx) => tx.type === 'income' && tx.seasonId === activeSeason.id && tx.farmerId === activeFarmer.id
    );
  }, [transactions, activeSeason, activeFarmer]);

  const filteredTxs = useMemo(() => {
    return incomeTxs.filter((tx) => {
      if (search.trim() !== '') {
        const term = search.toLowerCase();
        const matchesNote = (tx.note || '').toLowerCase().includes(term);
        const matchesItem = (tx.itemName || '').toLowerCase().includes(term);
        const matchesCat = getIncomeCategoryLabel(tx.category).toLowerCase().includes(term);
        const matchesCrop = (tx.crop || '').toLowerCase().includes(term);
        if (!matchesNote && !matchesItem && !matchesCat && !matchesCrop) return false;
      }
      if (categoryFilter !== 'ALL' && tx.category !== categoryFilter) return false;
      if (cropFilter !== 'ALL' && tx.crop !== cropFilter) return false;
      if (fieldFilter !== 'ALL' && String(tx.fieldId) !== String(fieldFilter)) return false;
      if (startDate && tx.date < startDate) return false;
      if (endDate && tx.date > endDate) return false;

      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomeTxs, search, categoryFilter, cropFilter, fieldFilter, startDate, endDate, lang]);

  // Unique list of crops logged as income
  const cropsList = useMemo(() => {
    const set = new Set(incomeTxs.map((tx) => tx.crop).filter(Boolean));
    return Array.from(set);
  }, [incomeTxs]);

  const unitCalculation = useMemo(() => {
    if (pricingMode !== 'unit') return null;
    return calculateUnitAmount({
      quantity,
      quantityUnit,
      unitPrice,
      rateUnit,
    });
  }, [pricingMode, quantity, quantityUnit, unitPrice, rateUnit]);

  const categoryUnits = useMemo(
    () => getCategoryUnits(category || 'crop_sale', 'income'),
    [category]
  );

  const compatibleRateUnits = useMemo(
    () => getCompatibleRateUnits(quantityUnit, category),
    [quantityUnit, category]
  );

  const hasUnitConversion =
    pricingMode === 'unit' &&
    quantityUnit &&
    rateUnit &&
    quantityUnit !== rateUnit &&
    areUnitsCompatible(quantityUnit, rateUnit);

  // Handle receipt/invoice loading
  const handleReceiptUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      alert(t('expenses.file_size_error') || 'File size exceeds the 2MB limit. Please upload a smaller image.');
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setReceiptBase64(reader.result);
    };
    reader.readAsDataURL(file);
  };

  // Open Form for Adding
  const handleOpenAdd = () => {
    const defaultCat = Object.keys(INCOME_CATEGORIES)[0];
    const defaultUnit = getDefaultUnitForCategory(defaultCat, 'income');
    setAmount('');
    setCategory(defaultCat);
    setItemName('');
    setPricingMode('fixed');
    setQuantity('');
    setQuantityUnit(defaultUnit);
    setUnitPrice('');
    setRateUnit(defaultUnit);
    setCrop('');
    setFieldId('');
    setDate(new Date().toISOString().split('T')[0]);
    setNote('');
    setReceiptBase64(null);
    setFormError('');
    setEditingTx(null);
    setShowAddModal(true);
  };

  // Open Form for Editing
  const handleOpenEdit = (tx) => {
    const defaultUnit = getDefaultUnitForCategory(tx.category, 'income');
    const isUnitMode = tx.pricingMode === 'unit' && tx.quantity && tx.unitPrice;
    setAmount(String(tx.amount ?? ''));
    setCategory(tx.category);
    setItemName(tx.itemName || '');
    setPricingMode(isUnitMode ? 'unit' : 'fixed');
    setQuantity(isUnitMode ? String(tx.quantity) : '');
    setQuantityUnit(tx.quantityUnit || defaultUnit);
    setUnitPrice(isUnitMode ? String(tx.unitPrice) : '');
    setRateUnit(tx.rateUnit || tx.quantityUnit || defaultUnit);
    setCrop(tx.crop || '');
    setFieldId(tx.fieldId || '');
    setDate(tx.date);
    setNote(tx.note || '');
    setReceiptBase64(tx.receipt || null);
    setFormError('');

    setEditingTx(tx);
    setShowAddModal(true);
  };

  // Save Transaction
  const handleSave = async () => {
    let finalAmount;
    let unitPayload;

    if (pricingMode === 'unit') {
      const calc = calculateUnitAmount({
        quantity,
        quantityUnit,
        unitPrice,
        rateUnit,
      });
      if (!calc.valid) {
        setFormError(t(calc.errorKey) || 'Please enter valid positive quantity and unit price.');
        return;
      }
      finalAmount = calc.total;
      unitPayload = {
        pricingMode: 'unit',
        quantity: calc.quantity,
        quantityUnit: calc.quantityUnit,
        unitPrice: calc.unitPrice,
        rateUnit: calc.rateUnit,
      };
    } else {
      const num = Number(amount);
      if (!amount || !Number.isFinite(num) || num <= 0) {
        setFormError(t('validation.invalid_amount') || 'Please enter a valid positive income amount.');
        return;
      }
      finalAmount = Math.round((num + Number.EPSILON) * 100) / 100;
      unitPayload = {
        pricingMode: 'fixed',
        quantity: null,
        quantityUnit: null,
        unitPrice: null,
        rateUnit: null,
      };
    }

    const payload = {
      seasonId: activeSeason.id,
      farmerId: activeFarmer.id,
      type: 'income',
      category,
      itemName: itemName.trim() || null,
      amount: finalAmount,
      ...unitPayload,
      crop: crop.trim() || null,
      fieldId: fieldId || null,
      date,
      note: note.trim() || '',
      unusual: false,
      receipt: receiptBase64,
      splitNames: ''
    };

    try {
      if (editingTx) {
        await onUpdateTransaction(editingTx.id, payload);
      } else {
        await onAddTransaction(payload);
      }
      setShowAddModal(false);
    } catch (err) {
      setFormError(err?.message || t('common.error'));
    }
  };

  const handleImportCsv = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    onImportCsv(file);
  };

  const handleResetFilters = () => {
    setSearch('');
    setCategoryFilter('ALL');
    setCropFilter('ALL');
    setFieldFilter('ALL');
    setStartDate('');
    setEndDate('');
  };

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Header controls bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h3 className="display-font" style={{ fontSize: 18 }}>{t('income.title') || 'Income Records'}</h3>
          <p style={{ fontSize: 13, color: 'var(--text-soft)' }}>
            {t('income.subtitle', { count: filteredTxs.length, season: activeSeason?.name || '' }) ||
              `Total ${filteredTxs.length} income transaction(s) logged in ${activeSeason?.name}`}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <label className="btn btn-secondary" style={{ padding: '8px 12px', fontSize: 12, cursor: 'pointer' }}>
            <Upload size={13} /> {t('common.import_csv') || 'Import CSV'}
            <input type="file" accept=".csv" onChange={handleImportCsv} style={{ display: 'none' }} />
          </label>
          <button className="btn" style={{ padding: '8px 12px', fontSize: 12 }} onClick={() => onExportCsv('income')}>
            <Download size={13} /> {t('common.export_csv') || 'Export CSV'}
          </button>
          <button className="btn btn-secondary" onClick={() => setShowBatchModal(true)}>
            <Layers size={15} /> {t('batch.open_income_btn') || 'Multi-Row Income'}
          </button>
          <button className="btn btn-primary" onClick={handleOpenAdd}>
            <Plus size={16} /> {t('common.add_income')}
          </button>
        </div>
      </div>

      {/* Advanced Filters Card */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-soft)', fontSize: 12, fontWeight: 700, textTransform: 'uppercase' }}>
          <Filter size={14} /> {t('income.filters_heading') || 'Filters & Facets'}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
          <div>
            <span className="form-label">{t('income.search_label') || 'Search Description / Crop'}</span>
            <div style={{ position: 'relative' }}>
              <input
                className="form-input"
                style={{ paddingLeft: 30 }}
                placeholder={t('expenses.search_placeholder')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-soft)' }} />
            </div>
          </div>

          <div>
            <span className="form-label">{t('income.category_label') || 'Income Category'}</span>
            <select className="form-select" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="ALL">{t('common.all_categories')}</option>
              {Object.keys(INCOME_CATEGORIES).map((key) => (
                <option key={key} value={key}>
                  {getIncomeCategoryLabel(key)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="form-label">{t('income.filter_crop') || 'Filter by Crop'}</span>
            <select className="form-select" value={cropFilter} onChange={(e) => setCropFilter(e.target.value)}>
              <option value="ALL">{t('common.all_crops')}</option>
              {cropsList.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="form-label">{t('income.filter_field') || 'Filter by Field Plot'}</span>
            <select className="form-select" value={fieldFilter} onChange={(e) => setFieldFilter(e.target.value)}>
              <option value="ALL">{t('common.all_fields')}</option>
              {farmerFields.map((f) => (
                <option key={f.id} value={f.id}>
                  📍 {f.name} {f.crop ? `(${f.crop})` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          borderTop: '1px solid var(--line)',
          paddingTop: 12
        }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="form-label" style={{ margin: 0 }}>{t('common.start_date') || 'Start:'}</span>
              <input type="date" className="form-input" style={{ width: 'auto', minWidth: 130, padding: '6px 10px', fontSize: 13 }} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="form-label" style={{ margin: 0 }}>{t('common.end_date') || 'End:'}</span>
              <input type="date" className="form-input" style={{ width: 'auto', minWidth: 130, padding: '6px 10px', fontSize: 13 }} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
          </div>

          <button className="btn" style={{ padding: '8px 14px', fontSize: 13 }} onClick={handleResetFilters}>
            <RefreshCw size={13} /> {t('expenses.clear_filters')}
          </button>
        </div>
      </div>

      {/* Grid of Results */}
      {filteredTxs.length === 0 ? (
        <EmptyState
          title={`💰 ${t('income.empty_title') || 'No income transactions recorded'}`}
          description={t('income.empty_desc') || 'Try modifying search filter variables or add your yield crop sales.'}
          actionText={t('common.add_income')}
          onAction={handleOpenAdd}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {filteredTxs.map((tx) => (
            <TransactionCard
              key={tx.id}
              tx={tx}
              fields={farmerFields}
              INCOME_CATEGORIES={INCOME_CATEGORIES}
              fmt={fmt}
              onEdit={handleOpenEdit}
              onDelete={onDeleteTransaction}
              onViewReceipt={(item) => setPreviewImage(item.receipt)}
            />
          ))}
        </div>
      )}

      {/* Transaction Modal (Add / Edit Form) */}
      <Modal
        isOpen={showAddModal}
        title={editingTx ? `✏️ ${t('income.edit_title') || 'Edit Income Record'}` : `➕ ${t('income.add_title') || 'Add Income Record'}`}
        onClose={() => setShowAddModal(false)}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {formError && (
            <div style={{ color: 'var(--danger)', fontSize: 13, fontWeight: 600, backgroundColor: 'var(--danger-soft)', padding: 10, borderRadius: 4 }}>
              ⚠️ {formError}
            </div>
          )}

          {/* Pricing Mode Switcher */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <span className="form-label" style={{ margin: 0 }}>{t('expenses.calculation_mode') || 'Calculation'}</span>
            <div style={{ display: 'inline-flex', backgroundColor: 'var(--bg-dark)', padding: 3, borderRadius: 'var(--radius-md)', border: '1px solid var(--line)' }}>
              <button
                type="button"
                onClick={() => setPricingMode('fixed')}
                style={{
                  padding: '6px 12px',
                  fontSize: 12,
                  fontWeight: 700,
                  borderRadius: 'var(--radius-sm)',
                  border: 'none',
                  cursor: 'pointer',
                  backgroundColor: pricingMode === 'fixed' ? 'var(--positive)' : 'transparent',
                  color: pricingMode === 'fixed' ? '#fff' : 'var(--text-soft)',
                }}
              >
                ₹ {t('expenses.mode_fixed') || 'Fixed Amount'}
              </button>
              <button
                type="button"
                onClick={() => setPricingMode('unit')}
                style={{
                  padding: '6px 12px',
                  fontSize: 12,
                  fontWeight: 700,
                  borderRadius: 'var(--radius-sm)',
                  border: 'none',
                  cursor: 'pointer',
                  backgroundColor: pricingMode === 'unit' ? 'var(--positive)' : 'transparent',
                  color: pricingMode === 'unit' ? '#fff' : 'var(--text-soft)',
                }}
              >
                🧮 {t('expenses.mode_unit') || 'Quantity × Rate'}
              </button>
            </div>
          </div>

          {pricingMode === 'unit' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 12, backgroundColor: 'var(--bg-dark)', borderRadius: 'var(--radius-md)', border: '1px solid var(--line)' }}>
              <div className="form-row-2col">
                <div>
                  <span className="form-label">{t('expenses.quantity_label') || 'Quantity'} *</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    className="form-input"
                    value={quantity}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '' || Number(val) >= 0) setQuantity(val);
                    }}
                  />
                </div>
                <div>
                  <span className="form-label">{t('expenses.quantity_unit_label') || 'Quantity Unit'} *</span>
                  <select
                    className="form-select"
                    value={quantityUnit}
                    onChange={(e) => {
                      const newQ = e.target.value;
                      const prevQ = quantityUnit;
                      setQuantityUnit(newQ);
                      if (!(rateUnit && rateUnit !== prevQ && areUnitsCompatible(newQ, rateUnit))) {
                        setRateUnit(newQ);
                      }
                    }}
                  >
                    {categoryUnits.map((u) => (
                      <option key={u} value={u}>{getUnitLabel(u)}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="form-row-2col">
                <div>
                  <span className="form-label">{t('expenses.unit_price_label') || 'Price Per Unit (₹)'} *</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    className="form-input"
                    value={unitPrice}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '' || Number(val) >= 0) setUnitPrice(val);
                    }}
                  />
                </div>
                <div>
                  <span className="form-label">{t('expenses.rate_unit_label') || 'Rate Unit'} *</span>
                  <select className="form-select" value={rateUnit} onChange={(e) => setRateUnit(e.target.value)}>
                    {compatibleRateUnits.map((u) => (
                      <option key={u} value={u}>
                        {t('expenses.per_unit', { unit: getUnitLabel(u) }) || `Per ${getUnitLabel(u)}`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {hasUnitConversion && unitCalculation?.valid && (
                <div style={{ fontSize: 12, color: 'var(--primary-dark)', fontWeight: 600 }}>
                  🔄 {formatNumberIN(unitCalculation.quantity)} {getUnitLabel(unitCalculation.quantityUnit)} ={' '}
                  {formatNumberIN(unitCalculation.convertedQuantity)} {getUnitLabel(unitCalculation.rateUnit)} ×{' '}
                  {fmt(unitCalculation.unitPrice)}/{getUnitLabel(unitCalculation.rateUnit)}
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-soft)' }}>
                  {t('income.calculated_total') || 'Calculated Total Income'}:
                </span>
                <strong className="display-font tabular" style={{ fontSize: 20, color: 'var(--positive)' }}>
                  {fmt(unitCalculation?.valid ? unitCalculation.total : 0)}
                </strong>
              </div>
            </div>
          ) : (
            <div>
              <span className="form-label">{t('income.value_label') || 'Income Value (INR ₹)'} *</span>
              <input
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                className="form-input"
                style={{ fontSize: 16, fontWeight: 700 }}
                placeholder="e.g. 85000"
                value={amount}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '' || Number(val) >= 0) setAmount(val);
                }}
              />
            </div>
          )}

          <div className="form-row-2col">
            <div>
              <span className="form-label">{t('income.category_label') || 'Income Category'} *</span>
              <select
                className="form-select"
                value={category}
                onChange={(e) => {
                  const nextCat = e.target.value;
                  setCategory(nextCat);
                  const nextUnit = getDefaultUnitForCategory(nextCat, 'income');
                  setQuantityUnit(nextUnit);
                  setRateUnit(nextUnit);
                }}
              >
                {Object.keys(INCOME_CATEGORIES).map((key) => (
                  <option key={key} value={key}>
                    {getIncomeCategoryLabel(key)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="form-label">{t('income.date_received') || 'Date Received'} *</span>
              <input type="date" className="form-input" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          </div>

          <div>
            <span className="form-label">{t('expenses.item_name_label') || 'Item / Source Name'}</span>
            <input
              className="form-input"
              placeholder={t('income.item_name_placeholder') || 'e.g. Wheat Harvest Sale'}
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
            />
          </div>

          <div className="form-row-2col">
            <div>
              <span className="form-label">{t('income.crop_associated') || 'Crop Associated'}</span>
              <input
                className="form-input"
                placeholder={t('expenses.crop_placeholder') || 'e.g. Paddy'}
                value={crop}
                onChange={(e) => setCrop(e.target.value)}
              />
            </div>

            <div>
              <span className="form-label">{t('income.field_assignment') || 'Field Plot Assignment'}</span>
              <select className="form-select" value={fieldId} onChange={(e) => setFieldId(e.target.value)}>
                <option value="">{t('common.no_field')}</option>
                {farmerFields.map((f) => (
                  <option key={f.id} value={f.id}>
                    📍 {f.name} {f.crop ? `(${f.crop})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <span className="form-label">{t('common.description')}</span>
            <input
              className="form-input"
              placeholder={t('expenses.note_placeholder') || 'Optional notes...'}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <div>
            <span className="form-label">{t('income.receipt_label') || 'Invoice / Receipt Image Upload (Max 2MB)'}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <input
                type="file"
                accept="image/*"
                onChange={handleReceiptUpload}
                style={{ display: 'none' }}
                id="income-file-input"
              />
              <label htmlFor="income-file-input" className="btn" style={{ cursor: 'pointer' }}>
                📷 {t('income.select_invoice') || 'Select Invoice Image'}
              </label>
              {receiptBase64 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <img
                    src={receiptBase64}
                    alt={t('expenses.view_receipt')}
                    style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 4, border: '1px solid var(--line)' }}
                  />
                  <button className="btn btn-danger" style={{ padding: '2px 8px', fontSize: 10 }} onClick={() => setReceiptBase64(null)}>
                    {t('batch.remove') || 'Remove'}
                  </button>
                </div>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
            <button className="btn" style={{ flex: '1 1 100px' }} onClick={() => setShowAddModal(false)}>
              {t('common.cancel')}
            </button>
            <button className="btn btn-primary" style={{ flex: '1 1 140px' }} onClick={handleSave}>
              {t('common.save_income')}
            </button>
          </div>
        </div>
      </Modal>

      {/* Consolidated Multi-Row Batch Income Modal */}
      {showBatchModal && (
        <BatchTransactionForm
          key={`income-${activeFarmer?.id || 'none'}-${activeSeason?.id || 'none'}`}
          isOpen={showBatchModal}
          onClose={() => setShowBatchModal(false)}
          type="income"
          activeFarmer={activeFarmer}
          activeSeason={activeSeason}
          seasons={seasons}
          fields={fields}
          INCOME_CATEGORIES={INCOME_CATEGORIES}
          onSubmitBatch={onAddTransactionsBatch}
          fmt={fmt}
        />
      )}

      {/* Image Preview Modal */}
      <Modal
        isOpen={!!previewImage}
        title={`📷 ${t('expenses.view_receipt')}`}
        onClose={() => setPreviewImage(null)}
      >
        {previewImage && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
            <img
              src={previewImage}
              alt={t('expenses.view_receipt')}
              style={{ width: '100%', maxHeight: '60vh', objectFit: 'contain', borderRadius: 4, border: '1px solid var(--line)' }}
            />
            <button className="btn" onClick={() => setPreviewImage(null)}>
              {t('common.close') || 'Close Preview'}
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}
