import { useState, useMemo } from 'react';
import { useTranslation } from '../context/LanguageContext';
import BudgetCard from '../components/BudgetCard';
import Modal from '../components/Modal';

export default function BudgetsView({
  transactions = [],
  budgets = [],
  activeSeason,
  activeFarmer,
  onSaveBudget,
  CATEGORIES,
  fmt
}) {
  const { t } = useTranslation();
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedCat, setSelectedCat] = useState('');
  const [limitVal, setLimitVal] = useState('');

  // 1. Calculate spent totals by category for active season
  const categoryTotals = useMemo(() => {
    if (!activeSeason || !activeFarmer) return {};
    const map = {};
    transactions
      .filter((tx) => tx.type === 'expense' && tx.seasonId === activeSeason.id && tx.farmerId === activeFarmer.id)
      .forEach((tx) => {
        map[tx.category] = (map[tx.category] || 0) + Number(tx.amount);
      });
    return map;
  }, [transactions, activeSeason, activeFarmer]);

  // 2. Budget limits map by category
  const budgetMap = useMemo(() => {
    return budgets || {};
  }, [budgets]);

  const getCategoryLabel = (cat) => {
    const k = `categories.${cat}`;
    const v = t(k);
    return v !== k ? v : (CATEGORIES[cat]?.label || cat);
  };

  // Open Edit Modal
  const handleOpenEdit = (cat) => {
    setSelectedCat(cat);
    setLimitVal(budgetMap[cat] || '');
    setShowEditModal(true);
  };

  // Save Budget limit
  const handleSave = () => {
    if (limitVal === '' || isNaN(limitVal) || Number(limitVal) < 0) {
      alert(t('budget.invalid_limit'));
      return;
    }

    onSaveBudget({
      seasonId: activeSeason.id,
      farmerId: activeFarmer.id,
      category: selectedCat,
      amount: Number(limitVal)
    });

    setShowEditModal(false);
  };

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* View Header */}
      <div>
        <h3 className="display-font" style={{ fontSize: 18, marginBottom: 4 }}>{t('budget.heading')}</h3>
        <p style={{ fontSize: 13, color: 'var(--text-soft)' }}>
          {t('budget.subtitle', { season: activeSeason?.name || '' })}
        </p>
      </div>

      {/* Grid of Budget Cards */}
      <div className="grid-responsive-cards">
        {Object.keys(CATEGORIES).map((key) => {
          const limit = budgetMap[key] || 0;
          const spent = categoryTotals[key] || 0;
          return (
            <BudgetCard
              key={key}
              category={key}
              label={getCategoryLabel(key)}
              limit={limit}
              spent={spent}
              onEdit={() => handleOpenEdit(key)}
              fmt={fmt}
            />
          );
        })}
      </div>

      {/* Edit Budget Modal */}
      <Modal
        isOpen={showEditModal}
        title={`✏️ ${t('budget.edit_title', { category: getCategoryLabel(selectedCat) })}`}
        onClose={() => setShowEditModal(false)}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <span className="form-label">{t('budget.limit_label')}</span>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              className="form-input"
              style={{ fontSize: 16, fontWeight: 700 }}
              placeholder="e.g. 30000"
              value={limitVal}
              onChange={(e) => setLimitVal(e.target.value)}
            />
            <span style={{ fontSize: 11, color: 'var(--text-soft)', marginTop: 4, display: 'block' }}>
              {t('budget.zero_hint')}
            </span>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn" style={{ flex: '1 1 100px' }} onClick={() => setShowEditModal(false)}>
              {t('common.cancel')}
            </button>
            <button className="btn btn-primary" style={{ flex: '1 1 140px' }} onClick={handleSave}>
              {t('budget.save_budget')}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
