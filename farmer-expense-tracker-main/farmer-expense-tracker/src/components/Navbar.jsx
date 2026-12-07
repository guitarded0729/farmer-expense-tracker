import React from 'react';
import { Menu, Share2 } from 'lucide-react';
import { useTranslation, LANGUAGE_OPTIONS } from '../context/LanguageContext';

export default function Navbar({
  activeTab,
  farmers = [],
  activeFarmer,
  onSelectFarmer,
  onOpenShareModal,
  onMenuToggle
}) {
  const { t, lang, setLang } = useTranslation();

  const getPageTitle = (tab) => {
    switch (tab) {
      case 'dashboard':
      case 'home':
        return `🏠 ${t('nav.home') || 'Home'}`;
      case 'expenses':
        return `💰 ${t('nav.expenses') || 'Expenses'}`;
      case 'income':
        return `💵 ${t('nav.income')}`;
      case 'fields':
        return `📍 ${t('nav.plots')}`;
      case 'seasons':
        return `📅 ${t('nav.seasons')}`;
      case 'budgets':
        return `🎯 ${t('nav.budgets')}`;
      case 'prediction':
        return `🔮 ${t('nav.prediction')}`;
      case 'unusual':
        return `⚠️ ${t('nav.outliers')}`;
      case 'analytics':
      case 'reports':
        return `📈 ${t('nav.reports') || 'Reports'}`;
      case 'settings':
        return `⚙️ ${t('nav.settings') || 'Settings'}`;
      default:
        return t('nav.home') || 'KrishiKhaata';
    }
  };

  return (
    <header
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: 'calc(10px + var(--sat)) 16px 10px',
        backgroundColor: 'var(--surface)',
        borderBottom: '1px solid var(--line)',
        position: 'sticky',
        top: 0,
        zIndex: 40,
        minHeight: 'calc(56px + var(--sat))'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        {/* Mobile menu trigger */}
        <button
          className="btn nav-mobile-toggle touch-target"
          style={{
            padding: 8,
            border: 'none',
            background: 'transparent',
            cursor: 'pointer',
            minWidth: 44,
            minHeight: 44,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
          aria-label={t('nav.open_menu')}
          onClick={onMenuToggle}
        >
          <Menu size={22} />
        </button>

        <div style={{ minWidth: 0, overflow: 'hidden' }}>
          <h2
            className="display-font"
            style={{
              fontSize: 17,
              margin: 0,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}
          >
            {getPageTitle(activeTab)}
          </h2>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
        {/* Language selector */}
        <select
          className="form-select"
          style={{
            width: 'auto',
            minHeight: 38,
            height: 38,
            padding: '4px 24px 4px 10px',
            fontSize: 13,
            fontWeight: 700,
            cursor: 'pointer',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--line)',
            backgroundColor: 'var(--primary-soft)',
            color: 'var(--primary-dark)',
            touchAction: 'manipulation'
          }}
          value={lang}
          aria-label={t('settings.language')}
          onChange={(e) => setLang(e.target.value)}
        >
          {LANGUAGE_OPTIONS.map((opt) => (
            <option key={opt.code} value={opt.code}>
              {opt.native}
            </option>
          ))}
        </select>

        {/* Mobile profile switcher if multiple farmers exist */}
        {activeFarmer && farmers.length > 1 && (
          <div className="nav-mobile-profile">
            <select
              className="form-select"
              style={{
                width: 115,
                height: 38,
                padding: '4px 20px 4px 6px',
                fontSize: 11,
                fontWeight: 600,
                borderRadius: 'var(--radius-md)'
              }}
              value={activeFarmer.id}
              onChange={(e) => onSelectFarmer(e.target.value)}
              aria-label={t('nav.switch_farmer') || 'Switch Farmer Profile'}
            >
              {farmers.map((f) => {
                const displayName = (f.name || '').trim() || t('common.unnamed_farmer') || 'Unnamed Farmer';
                return (
                  <option key={f.id} value={f.id}>
                    👨‍🌾 {displayName.split(' ')[0]}
                  </option>
                );
              })}
            </select>
          </div>
        )}

        {/* Desktop Farmer & Co-Farmer Switcher (Plot Name kept separate from Farmer Name) */}
        {activeFarmer && farmers.length > 0 && (() => {
          const sameFarmFarmers = farmers.filter(
            (f) => (f.farmName || '').trim() === (activeFarmer.farmName || '').trim()
          );
          const activeFarmName = (activeFarmer.farmName || '').trim();
          const getFarmerDisplayName = (f) =>
            (f.name || '').trim() || t('common.unnamed_farmer') || 'Unnamed Farmer';

          return (
            <div className="nav-desktop-profile" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {activeFarmName && (
                  <span
                    className="badge badge-neutral"
                    style={{ fontSize: 11, padding: '4px 8px', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis' }}
                    title={activeFarmName}
                  >
                    🌾 {activeFarmName}
                  </span>
                )}
                <select
                  className="form-select"
                  style={{ padding: '4px 28px 4px 10px', fontSize: 13, width: 220, height: 36, borderRadius: 'var(--radius-md)', fontWeight: 600 }}
                  value={activeFarmer.id}
                  onChange={(e) => onSelectFarmer(e.target.value)}
                  aria-label={t('nav.select_farmer') || 'Select Farmer / Co-Farmer'}
                >
                  {farmers.map((f) => {
                    const farmerName = getFarmerDisplayName(f);
                    const farmSuffix = f.farmName && f.farmName !== activeFarmName ? ` — ${f.farmName}` : '';
                    return (
                      <option key={f.id} value={f.id}>
                        👨‍🌾 {farmerName}{f.role ? ` (${t(`roles.${f.role}`) || f.role})` : ''}{farmSuffix}
                      </option>
                    );
                  })}
                </select>
              </div>
              {sameFarmFarmers.length > 1 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6, fontSize: 10, color: 'var(--text-soft)', lineHeight: 1.2, marginRight: 4 }}>
                  {sameFarmFarmers.map((f) => (
                    <span
                      key={f.id}
                      style={{
                        whiteSpace: 'nowrap',
                        fontWeight: f.id === activeFarmer.id ? 700 : 500,
                        color: f.id === activeFarmer.id ? 'var(--primary-dark)' : 'var(--text-soft)'
                      }}
                    >
                      {getFarmerDisplayName(f)} ({f.role ? (t(`roles.${f.role}`) || f.role) : t('common.co_farmer')})
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        {onOpenShareModal && (
          <button 
            className="btn btn-secondary touch-target" 
            style={{
              padding: '6px 12px',
              fontSize: 12,
              minHeight: 38,
              height: 38,
              borderRadius: 'var(--radius-md)',
              minWidth: 44
            }} 
            onClick={onOpenShareModal}
            aria-label={t('nav.share')}
          >
            <Share2 size={14} /> <span className="desktop-only">{t('nav.share')}</span>
          </button>
        )}
      </div>
    </header>
  );
}
