import React, { useState, useMemo } from 'react';
import { Plus, Search, Filter, RefreshCw, Upload, Download, Layers } from 'lucide-react';
import { useTranslation } from '../context/LanguageContext';
import TransactionCard from '../components/TransactionCard';
import EmptyState from '../components/EmptyState';
import Modal from '../components/Modal';
import BatchTransactionModal from '../components/BatchTransactionModal';
import {
  getUnitsForCategory,
  getDefaultPricingMode,
  getDefaultUnitForCategory,
  getCompatibleRateUnits,
  areUnitsCompatible,
  calculateUnitTotal,
  getConversionRatio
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
  const { t } = useTranslation();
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

  // 1. Filter income transactions
  const incomeTxs = useMemo(() => {
    if (!activeSeason || !activeFarmer) return [];
    return transactions.filter(
      (t) => t.type === 'income' && t.seasonId === activeSeason.id && t.farmerId === activeFarmer.id
    );
  }, [transactions, activeSeason, activeFarmer]);

  const filteredTxs = useMemo(() => {
    return incomeTxs.filter((t) => {
      if (search.trim() !== '') {
        const term = search.toLowerCase();
        const matchesNote = (t.note || '').toLowerCase().includes(term);
        const matchesItem = (t.itemName || '').toLowerCase().includes(term);
        const matchesCat = t.category.toLowerCase().includes(term);
        const matchesCrop = (t.crop || '').toLowerCase().includes(term);
        if (!matchesNote && !matchesItem && !matchesCat && !matchesCrop) return false;
      }
      if (categoryFilter !== 'ALL' && t.category !== categoryFilter) return false;
      if (cropFilter !== 'ALL' && t.crop !== cropFilter) return false;
      if (fieldFilter !== 'ALL' && String(t.fieldId) !== String(fieldFilter)) return false;
      if (startDate && t.date < startDate) return false;
      if (endDate && t.date > endDate) return false;
      return true;
    });
  }, [incomeTxs, search, categoryFilter, cropFilter, fieldFilter, startDate, endDate]);

  const cropsList = useMemo(() => {
    const set = new Set(incomeTxs.map((t) => t.crop).filter(Boolean));
    return Array.from(set);
  }, [incomeTxs]);

  const categoryUnits = useMemo(
    () => getUnitsForCategory('income', category),
    [category]
  );

  const compatibleRateUnits = useMemo(
    () => getCompatibleRateUnits(quantityUnit),
    [quantityUnit]
  );

  const computedUnitTotal = useMemo(() => {
    if (pricingMode !== 'unit') return Number(amount) || 0;
    return calculateUnitTotal(quantity, quantityUnit, unitPrice, rateUnit);
  }, [pricingMode, amount, quantity, quantityUnit, unitPrice, rateUnit]);

  const conversionRatio = useMemo(
    () => getConversionRatio(quantityUnit, rateUnit),
    [quantityUnit, rateUnit]
  );

  const getUnitLabel = (unit) => (unit ? t(`units.${unit}`) || unit : '');

  const handleCategoryChange = (newCat) => {
    setCategory(newCat);
    const units = getUnitsForCategory('income', newCat);
    const nextMode = units.length === 0 ? 'fixed' : getDefaultPricingMode('income', newCat);
    const nextUnit = getDefaultUnitForCategory('income', newCat);
    setPricingMode(nextMode);
    setQuantityUnit(nextUnit);
    setRateUnit(nextUnit);
  };

  const handleQuantityUnitChange = (newQtyUnit) => {
    setQuantityUnit(newQtyUnit);
    if (!areUnitsCompatible(newQtyUnit, rateUnit)) {
      setRateUnit(newQtyUnit);
    }
  };

  const handleReceiptUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      alert(t('expenses.file_size_limit'));
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setReceiptBase64(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleOpenAdd = () => {
    const defaultCat = Object.keys(INCOME_CATEGORIES)[0];
    const defaultUnit = getDefaultUnitForCategory('income', defaultCat);
    setAmount('');
    setCategory(defaultCat);
    setItemName('');
    setPricingMode(getDefaultPricingMode('income', defaultCat));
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

  const handleOpenEdit = (tx) => {
    setAmount(tx.amount);
    setCategory(tx.category);
    setItemName(tx.itemName || '');
    const hasQty = tx.quantity !== null && tx.quantity !== undefined && tx.unitPrice !== null && tx.unitPrice !== undefined;
    if (hasQty) {
      setPricingMode('unit');
      setQuantity(String(tx.quantity));
      setQuantityUnit(tx.quantityUnit || getDefaultUnitForCategory('income', tx.category));
      setUnitPrice(String(tx.unitPrice));
      setRateUnit(tx.rateUnit || tx.quantityUnit || getDefaultUnitForCategory('income', tx.category));
    } else {
      setPricingMode('fixed');
      const fallbackUnit = getDefaultUnitForCategory('income', tx.category);
      setQuantity('');
      setQuantityUnit(fallbackUnit);
      setUnitPrice('');
      setRateUnit(fallbackUnit);
    }
    setCrop(tx.crop || '');
    setFieldId(tx.fieldId || '');
    setDate(tx.date);
    setNote(tx.note || '');
    setReceiptBase64(tx.receipt || null);
    setFormError('');
    setEditingTx(tx);
    setShowAddModal(true);
  };

  const handleSave = async () => {
    let finalAmount = 0;
    let qtyPayload = null;
    let qtyUnitPayload = null;
    let unitPricePayload = null;
    let rateUnitPayload = null;

    if (pricingMode === 'unit' && categoryUnits.length > 0) {
      const qtyNum = Number(quantity);
      const priceNum = Number(unitPrice);
      if (!quantity || !Number.isFinite(qtyNum) || qtyNum <= 0) {
        setFormError(t('expenses.valid_quantity_required'));
        return;
      }
      if (unitPrice === '' || !Number.isFinite(priceNum) || priceNum < 0) {
        setFormError(t('expenses.valid_price_required'));
        return;
      }
      if (!areUnitsCompatible(quantityUnit, rateUnit)) {
        setFormError(t('expenses.incompatible_units'));
        return;
      }
      finalAmount = calculateUnitTotal(qtyNum, quantityUnit, priceNum, rateUnit);
      if (!Number.isFinite(finalAmount) || finalAmount <= 0) {
        setFormError(t('expenses.valid_total_required'));
        return;
      }
      qtyPayload = qtyNum;
      qtyUnitPayload = quantityUnit;
      unitPricePayload = priceNum;
      rateUnitPayload = rateUnit;
    } else {
      const amtNum = Number(amount);
      if (!amount || !Number.isFinite(amtNum) || amtNum <= 0) {
        setFormError(t('income.valid_amount_required'));
        return;
      }
      finalAmount = Math.round(amtNum * 100) / 100;
    }

    const cleanItemName = itemName.trim() || null;
    const payload = {
      seasonId: activeSeason.id,
      farmerId: activeFarmer.id,
      type: 'income',
      category,
      amount: finalAmount,
      itemName: cleanItemName,
      quantity: qtyPayload,
      quantityUnit: qtyUnitPayload,
      unitPrice: unitPricePayload,
      rateUnit: rateUnitPayload,
      crop: crop.trim() || null,
      fieldId: fieldId || null,
      date,
      note: note.trim() || (cleanItemName || ''),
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
    } catch {
      /* error already surfaced */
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
          <h3 className="display-font" style={{ fontSize: 18 }}>{t('income.records_title')}</h3>
          <p style={{ fontSize: 13, color: 'var(--text-soft)' }}>
            {t('income.logged_count', { count: filteredTxs.length, season: activeSeason?.name || '' })}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <label className="btn btn-secondary" style={{ padding: '8px 12px', fontSize: 12, cursor: 'pointer' }}>
            <Upload size={13} /> {t('common.import_csv')}
            <input type="file" accept=".csv" onChange={handleImportCsv} style={{ display: 'none' }} />
          </label>
          <button className="btn" style={{ padding: '8px 12px', fontSize: 12 }} onClick={() => onExportCsv('income')}>
            <Download size={13} /> {t('common.export_csv')}
          </button>
          {onAddTransactionsBatch && (
            <button className="btn btn-secondary" onClick={() => setShowBatchModal(true)}>
              <Layers size={15} /> {t('batch.open_income')}
            </button>
          )}
          <button className="btn btn-primary" onClick={handleOpenAdd}>
            <Plus size={16} /> {t('common.add_income')}
          </button>
        </div>
      </div>

      {/* Advanced Filters Card */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-soft)', fontSize: 12, fontWeight: 700, textTransform: 'uppercase' }}>
          <Filter size={14} /> {t('expenses.filters')}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
          <div>
            <span className="form-label">{t('expenses.search_label')}</span>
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
            <span className="form-label">{t('income.category_label')}</span>
            <select className="form-select" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="ALL">{t('common.all_categories')}</option>
              {Object.keys(INCOME_CATEGORIES).map((key) => (
                <option key={key} value={key}>
                  {t(`income_categories.${key}`)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="form-label">{t('income.filter_crop')}</span>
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
            <span className="form-label">{t('income.filter_field')}</span>
            <select className="form-select" value={fieldFilter} onChange={(e) => setFieldFilter(e.target.value)}>
              <option value="ALL">{t('common.all_fields')}</option>
              {fields.map((f) => (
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
              <span className="form-label" style={{ margin: 0 }}>{t('income.start_date')}</span>
              <input type="date" className="form-input" style={{ width: 'auto', minWidth: 130, padding: '6px 10px', fontSize: 13 }} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="form-label" style={{ margin: 0 }}>{t('income.end_date')}</span>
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
          title={`💰 ${t('income.empty_title')}`}
          description={t('income.empty_desc')}
          actionText={t('common.add_income')}
          onAction={handleOpenAdd}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {filteredTxs.map((tx) => (
            <TransactionCard
              key={tx.id}
              tx={tx}
              fields={fields}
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
        title={editingTx ? `✏️ ${t('income.edit_title')}` : `➕ ${t('income.add_title')}`}
        onClose={() => setShowAddModal(false)}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {formError && (
            <div style={{ color: 'var(--danger)', fontSize: 13, fontWeight: 600, backgroundColor: 'var(--danger-soft)', padding: 10, borderRadius: 4 }}>
              ⚠️ {formError}
            </div>
          )}

          <div className="form-row-2col">
            <div>
              <span className="form-label">{t('income.category_label')} *</span>
              <select className="form-select" value={category} onChange={(e) => handleCategoryChange(e.target.value)}>
                {Object.keys(INCOME_CATEGORIES).map((key) => (
                  <option key={key} value={key}>
                    {t(`income_categories.${key}`)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="form-label">{t('income.date_received')} *</span>
              <input type="date" className="form-input" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          </div>

          <div>
            <span className="form-label">{t('expenses.item_name_label')}</span>
            <input
              className="form-input"
              placeholder={t('income.item_placeholder')}
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
            />
          </div>

          {categoryUnits.length > 0 && (
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className={`btn ${pricingMode === 'unit' ? 'btn-primary' : ''}`}
                style={{ flex: 1, minHeight: 38, fontSize: 12, padding: '6px 10px' }}
                onClick={() => setPricingMode('unit')}
              >
                {t('expenses.mode_unit')}
              </button>
              <button
                type="button"
                className={`btn ${pricingMode === 'fixed' ? 'btn-primary' : ''}`}
                style={{ flex: 1, minHeight: 38, fontSize: 12, padding: '6px 10px' }}
                onClick={() => setPricingMode('fixed')}
              >
                {t('expenses.mode_fixed')}
              </button>
            </div>
          )}

          {pricingMode === 'unit' && categoryUnits.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 12, backgroundColor: 'var(--bg-dark)', borderRadius: 'var(--radius-md)', border: '1px solid var(--line)' }}>
              <div className="form-row-2col">
                <div>
                  <span className="form-label">{t('expenses.quantity_label')} *</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    className="form-input"
                    placeholder="e.g. 30"
                    value={quantity}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val !== '' && Number(val) < 0) return;
                      setQuantity(val);
                    }}
                  />
                </div>
                <div>
                  <span className="form-label">{t('expenses.quantity_unit_label')}</span>
                  <select className="form-select" value={quantityUnit} onChange={(e) => handleQuantityUnitChange(e.target.value)}>
                    {categoryUnits.map((u) => (
                      <option key={u} value={u}>
                        {getUnitLabel(u)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-row-2col">
                <div>
                  <span className="form-label">{t('expenses.unit_price_label')} *</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    className="form-input"
                    placeholder="e.g. 2400"
                    value={unitPrice}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val !== '' && Number(val) < 0) return;
                      setUnitPrice(val);
                    }}
                  />
                </div>
                <div>
                  <span className="form-label">{t('expenses.rate_unit_label')}</span>
                  <select className="form-select" value={rateUnit} onChange={(e) => setRateUnit(e.target.value)}>
                    {compatibleRateUnits.map((u) => (
                      <option key={u} value={u}>
                        {t('expenses.per_unit_prefix')} {getUnitLabel(u)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {quantity && Number(quantity) > 0 && quantityUnit !== rateUnit && conversionRatio !== null && (
                <div style={{ fontSize: 12, color: 'var(--primary-dark)', fontWeight: 600 }}>
                  {Number(quantity)} {getUnitLabel(quantityUnit)} = {(Number(quantity) * conversionRatio).toLocaleString('en-IN', { maximumFractionDigits: 4 })} {getUnitLabel(rateUnit)}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, borderTop: '1px dashed var(--line)' }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-soft)' }}>
                  {t('expenses.calculated_income_total')}
                </span>
                <strong className="tabular" style={{ fontSize: 22, fontWeight: 800, color: 'var(--positive)' }}>
                  {fmt(computedUnitTotal)}
                </strong>
              </div>
            </div>
          ) : (
            <div>
              <span className="form-label">{t('income.value_label')} *</span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                className="form-input"
                style={{ fontSize: 18, fontWeight: 700 }}
                placeholder="e.g. 85000"
                value={amount}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val !== '' && Number(val) < 0) return;
                  setAmount(val);
                }}
              />
            </div>
          )}

          <div className="form-row-2col">
            <div>
              <span className="form-label">{t('common.crop')}</span>
              <input
                className="form-input"
                placeholder={t('expenses.crop_placeholder')}
                value={crop}
                onChange={(e) => setCrop(e.target.value)}
              />
            </div>

            <div>
              <span className="form-label">{t('common.field')}</span>
              <select className="form-select" value={fieldId} onChange={(e) => setFieldId(e.target.value)}>
                <option value="">{t('common.no_field')}</option>
                {fields.map((f) => (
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
              placeholder={t('income.note_placeholder')}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <div>
            <span className="form-label">{t('income.receipt_label')}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <input
                type="file"
                accept="image/*"
                onChange={handleReceiptUpload}
                style={{ display: 'none' }}
                id="income-file-input"
              />
              <label htmlFor="income-file-input" className="btn" style={{ cursor: 'pointer' }}>
                📷 {t('expenses.receipt_upload')}
              </label>
              {receiptBase64 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <img
                    src={receiptBase64}
                    alt={t('expenses.view_receipt')}
                    style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 4, border: '1px solid var(--line)' }}
                  />
                  <button className="btn btn-danger" style={{ padding: '2px 8px', fontSize: 10 }} onClick={() => setReceiptBase64(null)}>
                    {t('common.delete')}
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

      {/* Consolidated Multi-Row Income Batch Modal */}
      {onAddTransactionsBatch && (
        <BatchTransactionModal
          isOpen={showBatchModal}
          onClose={() => setShowBatchModal(false)}
          type="income"
          INCOME_CATEGORIES={INCOME_CATEGORIES}
          fields={fields}
          activeFarmer={activeFarmer}
          activeSeason={activeSeason}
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
              {t('common.close')}
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}
