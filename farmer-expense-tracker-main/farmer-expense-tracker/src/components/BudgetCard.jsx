import React from 'react';
import { Pencil } from 'lucide-react';
import { useTranslation } from '../context/LanguageContext';
import StatusBadge from './StatusBadge';

export default function BudgetCard({ category, label, limit, spent, onEdit, fmt }) {
  const { t } = useTranslation();
  const pct = limit > 0 ? (spent / limit) * 100 : 0;
  const isOver = limit > 0 && spent > limit;
  const isNear = !isOver && limit > 0 && pct >= 80;
  
  let barColor = 'var(--primary)';
  let statusText = t('budget.on_track');
  let statusType = 'success';

  if (isOver) {
    barColor = 'var(--danger)';
    statusText = t('budget.over_budget_badge', { amount: fmt(spent - limit) });
    statusType = 'danger';
  } else if (isNear) {
    barColor = 'var(--warning)';
    statusText = t('budget.near_limit_badge');
    statusType = 'warning';
  }

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <h3 className="display-font" style={{ fontSize: 16 }}>{label}</h3>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <StatusBadge status={statusType} text={statusText} />
          {onEdit && (
            <button
              className="btn"
              style={{ padding: 6, borderRadius: '50%', minHeight: 34, minWidth: 34 }}
              onClick={onEdit}
              title={t('budget.edit_budget')}
              aria-label={t('budget.edit_budget')}
            >
              <Pencil size={12} />
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--text-soft)' }}>
        <div>
          {t('budget.spent_label')} <strong style={{ color: 'var(--text)' }} className="mono-font">{fmt(spent)}</strong>
        </div>
        <div>
          {t('budget.limit_short')} <span className="mono-font">{fmt(limit)}</span>
        </div>
      </div>

      <div style={{ width: '100%', height: 8, backgroundColor: 'var(--bg-dark)', borderRadius: 4, overflow: 'hidden' }}>
        <div style={{
          width: `${Math.min(pct, 100)}%`,
          height: '100%',
          backgroundColor: barColor,
          borderRadius: 4,
          transition: 'width 0.3s ease'
        }} />
      </div>

      <div style={{ fontSize: 11, color: 'var(--text-soft)', textAlign: 'right' }}>
        {t('budget.pct_of_limit', { pct: Math.round(pct) })}
      </div>
    </div>
  );
}
