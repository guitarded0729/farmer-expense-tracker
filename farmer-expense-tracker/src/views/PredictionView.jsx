import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid
} from 'recharts';
import { Sparkles, AlertTriangle, CheckCircle, ChevronDown, ChevronUp, RefreshCw, Info, BarChart2 } from 'lucide-react';
import { useTranslation } from '../context/LanguageContext';
import ChartCard from '../components/ChartCard';
import EmptyState from '../components/EmptyState';

export default function PredictionView({
  transactions = [],
  seasons = [],
  activeFarmer,
  budgets = {},
  mlPrediction = null,
  onRetrainModel,
  onApplyRecommendedBudget,
  CATEGORIES,
  fmt
}) {
  const { t, lang } = useTranslation();
  const [showTechPanel, setShowTechPanel] = useState(false);
  const [retraining, setRetraining] = useState(false);

  const getCategoryLabel = (cat) => {
    const k = `categories.${cat}`;
    const v = t(k);
    return v !== k ? v : (CATEGORIES[cat]?.label || cat);
  };

  // 1. Local seasonal totals (used for fallback & chart continuity)
  const localSeasonStats = useMemo(() => {
    if (!activeFarmer) return [];
    const map = {};
    transactions
      .filter((tx) => tx.farmerId === activeFarmer.id && tx.type === 'expense')
      .forEach((tx) => {
        map[tx.seasonId] = (map[tx.seasonId] || 0) + Number(tx.amount);
      });
    return seasons
      .map((s) => ({
        id: s.id,
        name: s.name,
        order: s.order ?? s.sortOrder ?? 0,
        spent: map[s.id] || 0
      }))
      .sort((a, b) => a.order - b.order)
      .filter((s) => s.spent > 0);
  }, [transactions, activeFarmer, seasons]);

  const seasonStats =
    mlPrediction?.historicalSeasons?.length > 0 ? mlPrediction.historicalSeasons : localSeasonStats;

  const hasEnoughSeasons = seasonStats.length >= 3;

  // Resolve active prediction strictly from Random Forest backend ML service (zero OLS/baseline fallbacks)
  const usingBackendML = Boolean(
    mlPrediction &&
    mlPrediction.status === 'ok' &&
    mlPrediction.predictedTotal !== null &&
    mlPrediction.predictedTotal !== undefined
  );
  const predictedTotal = usingBackendML ? mlPrediction.predictedTotal : null;
  const changePct = usingBackendML ? (mlPrediction.changePct ?? 0) : 0;

  const categoryPredictions = useMemo(() => {
    if (usingBackendML && Array.isArray(mlPrediction.categoryBreakdown)) {
      return mlPrediction.categoryBreakdown.map((item) => ({
        ...item,
        label: getCategoryLabel(item.category),
        budget: budgets?.[item.category] ?? item.budget ?? 0,
        isOver: (budgets?.[item.category] ?? item.budget ?? 0) > 0 && item.predicted > (budgets?.[item.category] ?? item.budget ?? 0),
      }));
    }
    return [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usingBackendML, mlPrediction, budgets, lang]);

  // Line Chart points
  const chartData = useMemo(() => {
    if (!hasEnoughSeasons || predictedTotal === null) return [];
    const points = seasonStats.map((s) => ({
      name: s.name,
      Spent: s.spent,
    }));
    points.push({
      name: t('prediction.next_season_label'),
      Forecast: predictedTotal,
    });
    return points;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seasonStats, hasEnoughSeasons, predictedTotal, lang]);

  const handleRetrainClick = async () => {
    if (!onRetrainModel) return;
    setRetraining(true);
    try {
      await onRetrainModel();
    } finally {
      setRetraining(false);
    }
  };

  const getModelDisplayName = () => t('prediction.model_rf');

  const getFeatureDisplayName = (featureKey) => {
    const k = `prediction.features.${featureKey}`;
    const v = t(k);
    if (v !== k) return v;
    if (featureKey.startsWith('crop_')) return `${t('common.crop')}: ${featureKey.replace('crop_', '')}`;
    if (featureKey.startsWith('season_type_')) return `${t('nav.seasons')}: ${featureKey.replace('season_type_', '')}`;
    if (featureKey.startsWith('area_unit_')) return `${t('fields.unit')}: ${featureKey.replace('area_unit_', '')}`;
    return featureKey;
  };

  if (!hasEnoughSeasons || !usingBackendML || predictedTotal === null) {
    return (
      <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <EmptyState
          icon={Sparkles}
          title={`🔮 ${t('prediction.title')}`}
          description={
            mlPrediction?.limitations?.[0] || t('prediction.insufficient_desc')
          }
        />
      </div>
    );
  }

  const recBudget = Math.round(predictedTotal * 1.10);
  const activeModelKey = mlPrediction?.activeModelKey || mlPrediction?.selectedModel || 'random_forest';
  const evalData = mlPrediction?.evaluation;
  const featureImportance = mlPrediction?.featureImportance || [];
  const limitations = mlPrediction?.limitations || [];

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Overview stats block */}
      <div className="grid-prediction-overview">
        {/* ML Forecast summary card */}
        <div className="card" style={{
          border: '1px solid rgba(46, 125, 50, 0.3)',
          background: 'linear-gradient(135deg, #ffffff 0%, var(--primary-soft) 100%)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: 16
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Sparkles size={16} color="var(--primary)" />
                <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--primary)' }}>
                  🔮 {t('prediction.heading')}
                </span>
              </div>
              <span className="badge badge-success" style={{ fontSize: 10 }}>
                {getModelDisplayName(activeModelKey)}
              </span>
            </div>

            <span style={{ fontSize: 12, color: 'var(--text-soft)', textTransform: 'uppercase' }}>
              {t('prediction.expected_total')}
            </span>
            <h2 className="display-font tabular" style={{ fontSize: 36, margin: '2px 0 6px', color: 'var(--primary-dark)' }}>
              {fmt(predictedTotal)}
            </h2>

            <p style={{ fontSize: 13, color: 'var(--text-soft)', margin: 0 }}>
              {t('prediction.based_on_seasons', {
                count: seasonStats.length,
                pct: `${changePct > 0 ? '↑' : '↓'} ${Math.abs(changePct).toFixed(1)}%`
              })}
            </p>
            <p style={{ fontSize: 12, color: 'var(--text-soft)', marginTop: 8, fontStyle: 'italic' }}>
              <Info size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              {t('prediction.estimate_disclaimer')}
            </p>
          </div>

          {/* Suggested safety margin budgets button */}
          {onApplyRecommendedBudget && (
            <div style={{ borderTop: '1px dashed var(--line)', paddingTop: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <span style={{ fontSize: 11, color: 'var(--text-soft)', display: 'block', textTransform: 'uppercase' }}>
                    {t('prediction.safety_budget')}
                  </span>
                  <strong className="mono-font" style={{ fontSize: 16 }}>{fmt(recBudget)}</strong>
                </div>
                <button
                  className="btn btn-primary"
                  style={{ minHeight: 44 }}
                  onClick={() => onApplyRecommendedBudget(recBudget, categoryPredictions)}
                >
                  {t('prediction.apply_rec')}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Categories overruns checklist alerts */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h3 className="display-font" style={{ fontSize: 16, borderBottom: '1px solid var(--line)', paddingBottom: 8 }}>
            🎯 {t('prediction.warnings_heading')}
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto', maxHeight: 210 }}>
            {categoryPredictions.filter((p) => p.isOver).map((p) => (
              <div key={p.category} style={{
                display: 'flex',
                gap: 10,
                padding: '10px 12px',
                backgroundColor: 'var(--danger-soft)',
                border: '1px solid rgba(211, 47, 47, 0.15)',
                borderRadius: 'var(--radius-sm)',
                fontSize: 12
              }}>
                <AlertTriangle size={15} color="var(--danger)" style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  {t('prediction.exceed_by', { label: p.label, amount: fmt(p.predicted - p.budget) })}
                  <div style={{ fontSize: 11, color: 'var(--text-soft)', marginTop: 2 }}>
                    {t('prediction.budget_short')} {fmt(p.budget)} | {t('prediction.expected_short')} {fmt(p.predicted)}
                  </div>
                </div>
              </div>
            ))}
            {categoryPredictions.filter((p) => !p.isOver && p.budget > 0).map((p) => (
              <div key={p.category} style={{
                display: 'flex',
                gap: 10,
                padding: '10px 12px',
                backgroundColor: 'var(--positive-soft)',
                border: '1px solid rgba(46, 125, 50, 0.15)',
                borderRadius: 'var(--radius-sm)',
                fontSize: 12
              }}>
                <CheckCircle size={15} color="var(--positive)" style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  {t('prediction.on_track_msg', { label: p.label })}
                  <div style={{ fontSize: 11, color: 'var(--text-soft)', marginTop: 2 }}>
                    {t('prediction.budget_short')} {fmt(p.budget)} | {t('prediction.expected_short')} {fmt(p.predicted)}
                  </div>
                </div>
              </div>
            ))}
            {categoryPredictions.every((p) => !p.budget || p.budget <= 0) && (
              <p style={{ fontSize: 13, color: 'var(--text-soft)', margin: 0 }}>
                {t('prediction.no_budget_allocated')}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Random Forest Prediction Chart */}
      <ChartCard title={`🔮 ${t('prediction.analysis_rf')}`} height={320}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 15, right: 15, left: -20, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
            <XAxis dataKey="name" stroke="var(--text-soft)" style={{ fontSize: 10 }} />
            <YAxis stroke="var(--text-soft)" style={{ fontSize: 10 }} />
            <Tooltip formatter={(v) => fmt(v)} contentStyle={{ fontSize: 12, borderRadius: 4 }} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Line
              type="monotone"
              dataKey="Spent"
              stroke="var(--primary)"
              strokeWidth={3}
              activeDot={{ r: 8 }}
              name={t('prediction.hist_spend')}
            />
            <Line
              type="monotone"
              dataKey="Forecast"
              stroke="var(--sky)"
              strokeWidth={3}
              strokeDasharray="5 5"
              name={t('prediction.pred_spend')}
            />
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* Categories Forecast grid */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <h3 className="display-font" style={{ fontSize: 16, borderBottom: '1px solid var(--line)', paddingBottom: 8 }}>
          📋 {t('prediction.by_category')}
        </h3>
        {categoryPredictions.length === 0 ? (
          <p style={{ fontSize: 13, color: 'var(--text-soft)', margin: 0 }}>
            {t('prediction.no_cat_breakdown')}
          </p>
        ) : (
          <div className="grid-responsive-cards">
            {categoryPredictions.map((p) => (
              <div key={p.category} style={{
                padding: 12,
                border: '1px solid var(--line)',
                borderRadius: 'var(--radius-sm)',
                backgroundColor: 'var(--surface)',
                display: 'flex',
                flexDirection: 'column',
                gap: 4
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 12, color: 'var(--text-soft)', fontWeight: 600 }}>{p.label}</span>
                  {!p.reliable && (
                    <span className="badge badge-neutral" style={{ fontSize: 9 }}>
                      {t('prediction.insufficient_cat_note')}
                    </span>
                  )}
                </div>
                <strong className="mono-font" style={{ fontSize: 16, color: p.isOver ? 'var(--danger)' : 'var(--text)' }}>
                  {fmt(p.predicted)}
                </strong>
                {p.budget > 0 ? (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginTop: 4 }}>
                    <span style={{ color: 'var(--text-soft)' }}>{t('prediction.budget_short')} {fmt(p.budget)}</span>
                    <span style={{ color: p.isOver ? 'var(--danger)' : 'var(--positive)', fontWeight: 600 }}>
                      {p.isOver ? t('prediction.exceeds') : t('prediction.within_short')}
                    </span>
                  </div>
                ) : (
                  <span style={{ fontSize: 11, color: 'var(--text-soft)', marginTop: 4 }}>
                    {t('prediction.no_budget_allocated')}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Technical / Admin Model Evaluation & Feature Importance Section */}
      {evalData && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <button
            type="button"
            className="btn"
            style={{ width: '100%', justifyContent: 'space-between', backgroundColor: 'var(--bg-dark)' }}
            onClick={() => setShowTechPanel((prev) => !prev)}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
              <BarChart2 size={16} color="var(--primary)" />
              {t('prediction.tech_heading')}
            </span>
            {showTechPanel ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          {showTechPanel && (
            <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ fontSize: 13 }}>
                  <strong>{t('prediction.model_label')}:</strong> {getModelDisplayName(evalData.selectedModel)}
                  <div style={{ fontSize: 12, color: 'var(--text-soft)', marginTop: 2 }}>
                    {t('prediction.methodology_label')}: {t('prediction.methodology_val')} • {t('prediction.samples_label')}: {evalData.trainingRecordsCount} / {evalData.validationRecordsCount}
                  </div>
                  {evalData.selectedReason && (
                    <div style={{ fontSize: 12, color: 'var(--primary-dark)', marginTop: 4, fontWeight: 600 }}>
                      {evalData.selectedReason}
                    </div>
                  )}
                </div>

                {onRetrainModel && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={retraining}
                    onClick={handleRetrainClick}
                    style={{ minHeight: 38, fontSize: 12 }}
                  >
                    <RefreshCw size={13} /> {retraining ? t('prediction.retraining') : t('prediction.retrain_btn')}
                  </button>
                )}
              </div>

              {/* Chronological Validation Comparison Table */}
              <div className="table-responsive">
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ backgroundColor: 'var(--bg-dark)', textAlign: 'left' }}>
                      <th style={{ padding: '8px 10px', borderBottom: '1px solid var(--line)' }}>{t('prediction.model_label')}</th>
                      <th style={{ padding: '8px 10px', borderBottom: '1px solid var(--line)' }}>{t('prediction.metric_mae')}</th>
                      <th style={{ padding: '8px 10px', borderBottom: '1px solid var(--line)' }}>{t('prediction.metric_rmse')}</th>
                      <th style={{ padding: '8px 10px', borderBottom: '1px solid var(--line)' }}>{t('prediction.metric_r2')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style={{ padding: '8px 10px', borderBottom: '1px solid var(--line)', fontWeight: 700 }}>
                        {t('prediction.model_rf')}
                      </td>
                      <td style={{ padding: '8px 10px', borderBottom: '1px solid var(--line)' }} className="mono-font">
                        {evalData.randomForest?.mae !== null && evalData.randomForest?.mae !== undefined ? fmt(evalData.randomForest.mae) : '—'}
                      </td>
                      <td style={{ padding: '8px 10px', borderBottom: '1px solid var(--line)' }} className="mono-font">
                        {evalData.randomForest?.rmse !== null && evalData.randomForest?.rmse !== undefined ? fmt(evalData.randomForest.rmse) : '—'}
                      </td>
                      <td style={{ padding: '8px 10px', borderBottom: '1px solid var(--line)' }} className="mono-font">
                        {evalData.randomForest?.r2 !== null && evalData.randomForest?.r2 !== undefined ? evalData.randomForest.r2 : '—'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Permutation Feature Importance */}
              {featureImportance.length > 0 && (
                <div>
                  <h4 style={{ fontSize: 13, fontWeight: 700, margin: '0 0 8px' }}>
                    {t('prediction.feature_importance')}
                  </h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {featureImportance.map((fi) => (
                      <div key={fi.feature} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                          <span>{getFeatureDisplayName(fi.feature)}</span>
                          <span className="mono-font" style={{ color: 'var(--text-soft)' }}>
                            +{fmt(fi.rmseIncrease)} RMSE
                          </span>
                        </div>
                        <div style={{ width: '100%', height: 6, backgroundColor: 'var(--bg-dark)', borderRadius: 3, overflow: 'hidden' }}>
                          <div style={{ width: `${Math.min(100, Math.round(fi.relativeImportance * 100))}%`, height: '100%', backgroundColor: 'var(--primary)' }} />
                        </div>
                      </div>
                    ))}
                  </div>
                  <p style={{ fontSize: 11, color: 'var(--text-soft)', marginTop: 6 }}>
                    {t('prediction.feature_note')}
                  </p>
                </div>
              )}

              {/* Limitations */}
              {limitations.length > 0 && (
                <div style={{ padding: '10px 12px', backgroundColor: 'var(--warning-soft)', borderRadius: 'var(--radius-sm)', fontSize: 12 }}>
                  <strong style={{ display: 'block', marginBottom: 4 }}>{t('prediction.limitations_heading')}:</strong>
                  <ul style={{ margin: 0, paddingLeft: 18 }}>
                    {limitations.map((lim, i) => (
                      <li key={i}>{lim}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
