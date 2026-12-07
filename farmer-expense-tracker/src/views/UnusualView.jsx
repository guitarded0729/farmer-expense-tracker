import { useMemo } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from '../context/LanguageContext';
import TransactionCard from '../components/TransactionCard';
import EmptyState from '../components/EmptyState';
import InsightCard from '../components/InsightCard';

export default function UnusualView({
  transactions = [],
  fields = [],
  activeSeason,
  activeFarmer,
  onDeleteTransaction,
  CATEGORIES,
  fmt
}) {
  const { t } = useTranslation();

  // 1. Get current season unusual expenses
  const unusualTxs = useMemo(() => {
    if (!activeSeason || !activeFarmer) return [];
    return transactions.filter(
      (tx) => tx.type === 'expense' && tx.seasonId === activeSeason.id && tx.farmerId === activeFarmer.id && tx.unusual
    );
  }, [transactions, activeSeason, activeFarmer]);

  // 2. Count unusual flags per category to detect repeated ones
  const repeatUnusual = useMemo(() => {
    const counts = {};
    unusualTxs.forEach((tx) => {
      counts[tx.category] = (counts[tx.category] || 0) + 1;
    });
    return Object.keys(counts).filter((cat) => counts[cat] >= 2);
  }, [unusualTxs]);

  const getCategoryLabel = (cat) => {
    const k = `categories.${cat}`;
    const v = t(k);
    return v !== k ? v : (CATEGORIES[cat]?.label || cat);
  };

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Header */}
      <div>
        <h3 className="display-font" style={{ fontSize: 18, marginBottom: 4 }}>{t('outliers.title')}</h3>
        <p style={{ fontSize: 13, color: 'var(--text-soft)' }}>
          {t('outliers.subtitle', { season: activeSeason?.name || '' })}
        </p>
      </div>

      {/* Repeated outlier warning alert */}
      {repeatUnusual.length > 0 && (
        <InsightCard
          type="danger"
          icon={AlertTriangle}
          text={t('outliers.repeat_warning', {
            categories: repeatUnusual.map((k) => getCategoryLabel(k)).join(', ')
          })}
        />
      )}

      {/* List */}
      {unusualTxs.length === 0 ? (
        <EmptyState
          icon={AlertTriangle}
          title={`⚠️ ${t('outliers.empty_title')}`}
          description={t('outliers.empty_desc')}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {unusualTxs.map((tx) => (
            <TransactionCard
              key={tx.id}
              tx={tx}
              fields={fields}
              CATEGORIES={CATEGORIES}
              fmt={fmt}
              onDelete={onDeleteTransaction}
            />
          ))}
        </div>
      )}
    </div>
  );
}
