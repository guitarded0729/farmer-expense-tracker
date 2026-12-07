import { useState, useMemo } from 'react';
import { Plus, Grid, Pencil, Trash2, MapPin, Calculator, TrendingUp, TrendingDown } from 'lucide-react';
import { useTranslation } from '../context/LanguageContext';
import EmptyState from '../components/EmptyState';
import Modal from '../components/Modal';

export default function FieldsView({
  fields = [],
  transactions = [],
  seasons = [],
  activeSeason,
  activeFarmer,
  onAddField,
  onUpdateField,
  onDeleteField,
  fmt
}) {
  const { t } = useTranslation();
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingField, setEditingField] = useState(null);

  // Form States
  const [name, setName] = useState('');
  const [crop, setCrop] = useState('');
  const [area, setArea] = useState('');
  const [areaUnit, setAreaUnit] = useState('acres');
  const [location, setLocation] = useState('');

  // 1. Group active season transactions by fieldId
  const fieldExpenseMap = useMemo(() => {
    if (!activeSeason || !activeFarmer) return {};
    const map = {};
    transactions
      .filter((tx) => tx.type === 'expense' && tx.seasonId === activeSeason.id && tx.farmerId === activeFarmer.id && tx.fieldId)
      .forEach((tx) => {
        map[tx.fieldId] = (map[tx.fieldId] || 0) + Number(tx.amount);
      });
    return map;
  }, [transactions, activeSeason, activeFarmer]);

  // 2. Identify previous season to compute SoS cost changes
  const prevSeason = useMemo(() => {
    if (!activeSeason) return null;
    const sorted = [...seasons].sort((a, b) => (a.order ?? a.sortOrder ?? 0) - (b.order ?? b.sortOrder ?? 0));
    const currIdx = sorted.findIndex((s) => s.id === activeSeason.id);
    return currIdx > 0 ? sorted[currIdx - 1] : null;
  }, [seasons, activeSeason]);

  // Group previous season transaction costs by field name (since IDs might differ across seasons)
  const prevSeasonFieldExpenseMap = useMemo(() => {
    if (!prevSeason || !activeFarmer) return {};

    const prevFields = fields.filter((f) => f.seasonId === prevSeason.id && f.farmerId === activeFarmer.id);
    const fieldIdToName = {};
    prevFields.forEach((f) => {
      fieldIdToName[f.id] = f.name;
    });

    const map = {};
    transactions
      .filter((tx) => tx.type === 'expense' && tx.seasonId === prevSeason.id && tx.farmerId === activeFarmer.id && tx.fieldId)
      .forEach((tx) => {
        const fieldName = fieldIdToName[tx.fieldId];
        if (fieldName) {
          map[fieldName] = (map[fieldName] || 0) + Number(tx.amount);
        }
      });
    return map;
  }, [transactions, prevSeason, activeFarmer, fields]);

  const getAreaUnitLabel = (u) => {
    const unitKey = `fields.${u || 'acres'}`;
    const v = t(unitKey);
    return v !== unitKey ? v : (u || 'acres');
  };

  // Open Form for Adding
  const handleOpenAdd = () => {
    setName('');
    setCrop('');
    setArea('');
    setAreaUnit('acres');
    setLocation('');
    setEditingField(null);
    setShowAddModal(true);
  };

  // Open Form for Editing
  const handleOpenEdit = (f) => {
    setName(f.name);
    setCrop(f.crop || '');
    setArea(f.area || '');
    setAreaUnit(f.areaUnit || 'acres');
    setLocation(f.location || '');
    setEditingField(f);
    setShowAddModal(true);
  };

  // Save Field Plot
  const handleSave = () => {
    if (!name.trim()) {
      alert(t('fields.invalid_name'));
      return;
    }
    if (!area || isNaN(area) || Number(area) <= 0) {
      alert(t('fields.invalid_area'));
      return;
    }

    const payload = {
      seasonId: activeSeason.id,
      farmerId: activeFarmer.id,
      name: name.trim(),
      crop: crop.trim() || null,
      area: Number(area),
      areaUnit,
      location: location.trim() || ''
    };

    if (editingField) {
      onUpdateField(editingField.id, payload);
    } else {
      onAddField(payload);
    }
    setShowAddModal(false);
  };

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Header controls bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h3 className="display-font" style={{ fontSize: 18 }}>{t('fields.manager_title')}</h3>
          <p style={{ fontSize: 13, color: 'var(--text-soft)' }}>
            {t('fields.manager_subtitle', { season: activeSeason?.name || '' })}
          </p>
        </div>

        <button className="btn btn-primary" onClick={handleOpenAdd}>
          <Plus size={16} /> {t('fields.add_field')}
        </button>
      </div>

      {/* Grid list of plots */}
      {fields.length === 0 ? (
        <EmptyState
          icon={Grid}
          title={`🌾 ${t('fields.empty_title')}`}
          description={t('fields.empty_desc')}
          actionText={t('fields.add_first')}
          onAction={handleOpenAdd}
        />
      ) : (
        <div className="grid-responsive-cards">
          {fields.map((f) => {
            const spent = fieldExpenseMap[f.id] || 0;
            const sizeVal = Number(f.area || 0);
            const costPerUnit = sizeVal > 0 ? spent / sizeVal : 0;

            const prevSpent = prevSeasonFieldExpenseMap[f.name] || 0;
            const prevCostPerUnit = sizeVal > 0 ? prevSpent / sizeVal : 0;
            const diffPct = prevCostPerUnit > 0 ? ((costPerUnit - prevCostPerUnit) / prevCostPerUnit) * 100 : 0;
            const unitLabel = getAreaUnitLabel(f.areaUnit);

            return (
              <div key={f.id} className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14 }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <h4 className="display-font" style={{ fontSize: 16, wordBreak: 'break-word' }}>{f.name}</h4>
                      {f.location && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--text-soft)', marginTop: 2 }}>
                          <MapPin size={10} /> {f.location}
                        </div>
                      )}
                    </div>
                    {f.crop && (
                      <span className="badge badge-neutral">
                        🌾 {f.crop}
                      </span>
                    )}
                  </div>

                  {/* Size metadata */}
                  <div style={{ fontSize: 12, color: 'var(--text-soft)', marginTop: 8 }}>
                    {t('fields.size')} <strong>{f.area} {unitLabel}</strong>
                  </div>

                  {/* Core Metrics section */}
                  <div style={{
                    marginTop: 14,
                    padding: 10,
                    backgroundColor: 'var(--bg-dark)',
                    borderRadius: 'var(--radius-sm)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                      <span style={{ color: 'var(--text-soft)' }}>{t('fields.season_expenses')}</span>
                      <strong className="mono-font">{fmt(spent)}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, borderTop: '1px solid var(--line)', paddingTop: 6 }}>
                      <span style={{ color: 'var(--text-soft)', display: 'flex', alignItems: 'center', gap: 3 }}>
                        <Calculator size={11} /> {t('fields.cost_per_unit', { unit: unitLabel })}
                      </span>
                      <strong className="mono-font" style={{ color: 'var(--primary-dark)' }}>
                        {fmt(costPerUnit)}
                      </strong>
                    </div>
                  </div>

                  {/* Season-over-season change analysis */}
                  {prevCostPerUnit > 0 && (
                    <div style={{
                      marginTop: 10,
                      fontSize: 11,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                      color: diffPct > 0 ? 'var(--danger)' : 'var(--positive)',
                      fontWeight: 600
                    }}>
                      {diffPct > 0 ? (
                        <>
                          <TrendingUp size={12} />
                          <span>{t('fields.increased', { amount: diffPct.toFixed(1) })}</span>
                        </>
                      ) : (
                        <>
                          <TrendingDown size={12} />
                          <span>{t('fields.optimized', { amount: Math.abs(diffPct).toFixed(1) })}</span>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Card footer triggers */}
                <div style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: 8,
                  borderTop: '1px solid var(--line)',
                  paddingTop: 10,
                  marginTop: 4
                }}>
                  <button className="btn" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => handleOpenEdit(f)}>
                    <Pencil size={11} /> {t('common.edit')}
                  </button>
                  <button className="btn btn-danger" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => onDeleteField(f.id)}>
                    <Trash2 size={11} /> {t('common.delete')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Field CRUD Modal Form */}
      <Modal
        isOpen={showAddModal}
        title={editingField ? `✏️ ${t('fields.edit_field')}` : `➕ ${t('fields.add_field')}`}
        onClose={() => setShowAddModal(false)}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <span className="form-label">{t('fields.field_name')} *</span>
            <input
              className="form-input"
              placeholder={t('fields.field_name_placeholder')}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="form-row-2col">
            <div>
              <span className="form-label">{t('fields.area_size_label')} *</span>
              <input
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                className="form-input"
                placeholder="e.g. 2.5"
                value={area}
                onChange={(e) => setArea(e.target.value)}
              />
            </div>

            <div>
              <span className="form-label">{t('fields.unit_measure')}</span>
              <select className="form-select" value={areaUnit} onChange={(e) => setAreaUnit(e.target.value)}>
                <option value="acres">{t('fields.acres')}</option>
                <option value="hectares">{t('fields.hectares')}</option>
                <option value="bighas">{t('fields.bighas')}</option>
              </select>
            </div>
          </div>

          <div>
            <span className="form-label">{t('fields.crop_cultivated')}</span>
            <input
              className="form-input"
              placeholder={t('fields.crop_placeholder')}
              value={crop}
              onChange={(e) => setCrop(e.target.value)}
            />
          </div>

          <div>
            <span className="form-label">{t('fields.location')}</span>
            <input
              className="form-input"
              placeholder={t('fields.location_placeholder')}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
            <button className="btn" onClick={() => setShowAddModal(false)}>
              {t('common.cancel')}
            </button>
            <button className="btn btn-primary" onClick={handleSave}>
              {t('fields.save_plot')}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
