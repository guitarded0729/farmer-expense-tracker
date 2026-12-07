import { useState } from 'react';
import { UserPlus, X } from 'lucide-react';
import { useTranslation } from '../context/LanguageContext';

export default function AddCoFarmerModal({
  activeFarmer,
  onClose,
  onAddFarmer,
  CATEGORY_OPTIONS = [],
  REGION_OPTIONS = [],
  SCALE_OPTIONS = []
}) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [farmName, setFarmName] = useState(activeFarmer ? activeFarmer.farmName : '');
  const [role, setRole] = useState('Co-Farmer');
  const [category, setCategory] = useState('');
  const [customCategory, setCustomCategory] = useState('');
  const [region, setRegion] = useState('');
  const [scale, setScale] = useState('');
  const [equity, setEquity] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');

  const optLabel = (group, val) => {
    const k = `options.${group}.${val}`;
    const res = t(k);
    return res !== k ? res : val;
  };

  const submit = () => {
    if (!name.trim()) {
      alert(t('co_farmer.name_required'));
      return;
    }
    const finalCategory = category === 'OTHER' ? customCategory.trim() : category;
    onAddFarmer({
      name: name.trim(),
      farmName: farmName.trim() || activeFarmer.farmName,
      role,
      category: finalCategory || 'General Agriculture',
      region: region || 'Unspecified Region',
      scale: scale || 'Standard Farm',
      equityShare: Number(equity) || 25,
      phone: phone.trim(),
      email: email.trim()
    });
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose} style={{
      position: 'fixed',
      inset: 0,
      backgroundColor: 'rgba(43, 35, 24, 0.55)',
      backdropFilter: 'blur(3px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 16,
      zIndex: 1000,
      animation: 'fadeIn 0.2s ease-out'
    }}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{
        backgroundColor: 'var(--surface)',
        border: '1px solid var(--line)',
        borderRadius: 'var(--radius-lg)',
        width: '100%',
        maxWidth: 500,
        boxShadow: 'var(--shadow-lg)',
        overflow: 'hidden',
        animation: 'fadeIn 0.25s cubic-bezier(0.16, 1, 0.3, 1)'
      }}>
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '16px 20px',
          borderBottom: '1px solid var(--line)',
          backgroundColor: 'var(--bg-dark)'
        }}>
          <h3 className="display-font" style={{ fontSize: 16, margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <UserPlus size={16} color="var(--primary)" /> {t('co_farmer.modal_title')}
          </h3>
          <button
            className="btn touch-target"
            style={{
              padding: 8,
              borderRadius: '50%',
              minWidth: 44,
              minHeight: 44,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer'
            }}
            onClick={onClose}
            aria-label={t('common.close')}
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: 18, overflowY: 'auto', WebkitOverflowScrolling: 'touch', maxHeight: 'calc(80dvh)' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <span className="form-label">{t('co_farmer.name_label')}</span>
              <input className="form-input" placeholder={t('co_farmer.name_placeholder')} value={name} onChange={(e) => setName(e.target.value)} />
            </div>

            <div>
              <span className="form-label">{t('co_farmer.farm_name_label')}</span>
              <input className="form-input" placeholder={t('co_farmer.farm_name_placeholder')} value={farmName} onChange={(e) => setFarmName(e.target.value)} />
            </div>

            <div className="form-row-2col">
              <div>
                <span className="form-label">{t('co_farmer.role_label')}</span>
                <select className="form-select" value={role} onChange={(e) => setRole(e.target.value)}>
                  <option value="Co-Farmer">{optLabel('roles', 'Co-Farmer')}</option>
                  <option value="Partner / Investor">{optLabel('roles', 'Partner / Investor')}</option>
                  <option value="Landowner">{optLabel('roles', 'Landowner')}</option>
                  <option value="Labor Partner">{optLabel('roles', 'Labor Partner')}</option>
                </select>
              </div>

              <div>
                <span className="form-label">{t('co_farmer.equity_label')}</span>
                <input className="form-input" type="number" inputMode="numeric" min="0" max="100" placeholder="e.g. 50" value={equity} onChange={(e) => setEquity(e.target.value)} />
              </div>
            </div>

            <div>
              <span className="form-label">{t('co_farmer.category_label')}</span>
              <select className="form-select" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">{t('co_farmer.select_category')}</option>
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c} value={c}>{optLabel('categories', c)}</option>
                ))}
                <option value="OTHER">{t('co_farmer.custom_category_option')}</option>
              </select>
            </div>

            {category === 'OTHER' && (
              <div>
                <span className="form-label">{t('co_farmer.custom_category_label')}</span>
                <input
                  className="form-input"
                  placeholder={t('co_farmer.custom_category_placeholder')}
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                />
              </div>
            )}

            <div className="form-row-2col">
              <div>
                <span className="form-label">{t('co_farmer.region_label')}</span>
                <select className="form-select" value={region} onChange={(e) => setRegion(e.target.value)}>
                  <option value="">{t('co_farmer.select_region')}</option>
                  {REGION_OPTIONS.map((r) => (
                    <option key={r} value={r}>{optLabel('regions', r)}</option>
                  ))}
                </select>
              </div>

              <div>
                <span className="form-label">{t('co_farmer.scale_label')}</span>
                <select className="form-select" value={scale} onChange={(e) => setScale(e.target.value)}>
                  <option value="">{t('co_farmer.select_scale')}</option>
                  {SCALE_OPTIONS.map((s) => (
                    <option key={s} value={s}>{optLabel('scales', s)}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-row-2col">
              <div>
                <span className="form-label">{t('co_farmer.phone_label')}</span>
                <input className="form-input" placeholder="+91 98765 00000" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div>
                <span className="form-label">{t('co_farmer.email_label')}</span>
                <input className="form-input" placeholder="farmer@kisan.in" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
            </div>

            <button
              className="btn btn-primary"
              style={{ width: '100%', marginTop: 8, height: 44, minHeight: 44, borderRadius: 'var(--radius-md)' }}
              onClick={submit}
              disabled={!name.trim()}
            >
              {t('co_farmer.submit_btn')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
