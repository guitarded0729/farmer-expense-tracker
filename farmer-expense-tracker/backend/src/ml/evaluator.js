/**
 * Chronological Model Evaluation, Hyperparameter Tuning, and Permutation Feature Importance
 * Production evaluation strictly uses RandomForestRegressor.
 */

import { RandomForestRegressor, RF_HYPERPARAMETER_CONFIG, createRng } from './randomForest.js';
import { fitFeatureEncoder, transformSamples } from './featureEngineering.js';

export function computeMAE(yTrue, yPred) {
  if (!yTrue.length) return null;
  let sum = 0;
  for (let i = 0; i < yTrue.length; i++) {
    sum += Math.abs(yTrue[i] - yPred[i]);
  }
  return Math.round((sum / yTrue.length) * 100) / 100;
}

export function computeRMSE(yTrue, yPred) {
  if (!yTrue.length) return null;
  let sum = 0;
  for (let i = 0; i < yTrue.length; i++) {
    const diff = yTrue[i] - yPred[i];
    sum += diff * diff;
  }
  return Math.round(Math.sqrt(sum / yTrue.length) * 100) / 100;
}

export function computeR2(yTrue, yPred) {
  if (yTrue.length < 2) return null;
  const meanY = yTrue.reduce((a, b) => a + b, 0) / yTrue.length;
  let ssTot = 0;
  let ssRes = 0;
  for (let i = 0; i < yTrue.length; i++) {
    const dTot = yTrue[i] - meanY;
    const dRes = yTrue[i] - yPred[i];
    ssTot += dTot * dTot;
    ssRes += dRes * dRes;
  }
  if (ssTot <= 1e-9) return null;
  return Math.round((1 - ssRes / ssTot) * 10000) / 10000;
}

export function computeMetrics(yTrue, yPred) {
  return {
    mae: computeMAE(yTrue, yPred),
    rmse: computeRMSE(yTrue, yPred),
    r2: computeR2(yTrue, yPred),
  };
}

/**
 * Build candidate Random Forest hyperparameter grid from centralized configuration,
 * sized to prevent overfitting on small seasonal agricultural datasets.
 */
export function getHyperparameterGrid(sampleCount) {
  if (sampleCount < 8) {
    return RF_HYPERPARAMETER_CONFIG.smallDatasetGrid;
  }
  return RF_HYPERPARAMETER_CONFIG.standardDatasetGrid;
}

/**
 * Chronological walk-forward validation on ordered samples for RandomForestRegressor.
 * Never mixes future or same-wave concurrent seasons into training data for earlier predictions.
 */
export function runWalkForwardEvaluation(samples, targetAccessor = (s) => s.targetTotal) {
  const n = samples.length;
  const grid = getHyperparameterGrid(n);

  if (n < 3) {
    return {
      sufficientForComparison: false,
      splitsCount: 0,
      validationCount: 0,
      bestParams: grid[0],
      randomForest: { mae: null, rmse: null, r2: null, hyperparameters: grid[0] },
      selectedModel: 'random_forest',
      selectedReason: 'Insufficient chronological transition records (need at least 3 transitions across 4+ seasons for walk-forward Random Forest validation).',
      holdoutModel: null,
      holdoutValX: [],
      holdoutValY: [],
      featureNames: [],
    };
  }

  const distinctOrders = Array.from(new Set(samples.map((s) => s.seasonOrder))).sort((a, b) => a - b);

  let bestRfParams = grid[0];
  let bestRfMetrics = null;
  let bestRfPreds = [];
  let yValidActual = [];

  // Precompute chronological walk-forward feature splits (encoder fitted ONLY on trainSlice!)
  // Step by distinct seasonOrder waves when >= 3 waves exist so concurrent same-season rows
  // across farmers never leak into training for that same wave.
  const splits = [];
  if (distinctOrders.length >= 3) {
    const minTrainWaves = Math.max(2, Math.floor(distinctOrders.length / 2));
    for (let wIdx = minTrainWaves; wIdx < distinctOrders.length; wIdx++) {
      const valOrder = distinctOrders[wIdx];
      const trainSlice = samples.filter((s) => s.seasonOrder < valOrder);
      const valSlice = samples.filter((s) => s.seasonOrder === valOrder);
      if (!trainSlice.length || !valSlice.length) continue;
      const encoder = fitFeatureEncoder(trainSlice);
      const { X: XTrain, featureNames } = transformSamples(trainSlice, encoder);
      const { X: XVal } = transformSamples(valSlice, encoder);
      const yTrain = trainSlice.map(targetAccessor);
      const yVal = valSlice.map(targetAccessor);
      splits.push({ XTrain, yTrain, XVal, yVal, featureNames });
    }
  } else {
    const minTrainSize = Math.max(2, Math.floor(n / 2));
    for (let splitIdx = minTrainSize; splitIdx < n; splitIdx++) {
      const trainSlice = samples.slice(0, splitIdx);
      const valSlice = [samples[splitIdx]];
      const encoder = fitFeatureEncoder(trainSlice);
      const { X: XTrain, featureNames } = transformSamples(trainSlice, encoder);
      const { X: XVal } = transformSamples(valSlice, encoder);
      const yTrain = trainSlice.map(targetAccessor);
      const yVal = valSlice.map(targetAccessor);
      splits.push({ XTrain, yTrain, XVal, yVal, featureNames });
    }
  }

  for (const sp of splits) {
    yValidActual.push(...sp.yVal);
  }

  // Tune Random Forest across the chronological splits
  for (const params of grid) {
    const preds = [];
    for (const sp of splits) {
      const rf = new RandomForestRegressor(params);
      rf.fit(sp.XTrain, sp.yTrain);
      preds.push(...rf.predict(sp.XVal));
    }
    const metrics = computeMetrics(yValidActual, preds);
    if (!bestRfMetrics || (metrics.rmse !== null && metrics.rmse < bestRfMetrics.rmse)) {
      bestRfMetrics = metrics;
      bestRfParams = params;
      bestRfPreds = preds;
    }
  }

  const selectedModel = 'random_forest';
  const selectedReason =
    bestRfMetrics?.rmse !== null && bestRfMetrics?.rmse !== undefined
      ? `Random Forest Regression tuned via chronological walk-forward validation (${splits.length} split(s), validation RMSE ₹${bestRfMetrics.rmse.toLocaleString('en-IN')}).`
      : 'Random Forest Regression is the active production model.';

  // Train final chronological holdout Random Forest model for permutation importance without leakage
  let holdoutTrain;
  let holdoutVal;
  if (distinctOrders.length >= 3) {
    const holdoutWaveIdx = Math.max(2, Math.floor(distinctOrders.length * 0.6));
    const cutoffOrder = distinctOrders[holdoutWaveIdx];
    holdoutTrain = samples.filter((s) => s.seasonOrder < cutoffOrder);
    holdoutVal = samples.filter((s) => s.seasonOrder >= cutoffOrder);
  } else {
    const holdoutSplitIdx = Math.max(2, Math.floor(n * 0.6));
    holdoutTrain = samples.slice(0, holdoutSplitIdx);
    holdoutVal = samples.slice(holdoutSplitIdx);
  }

  const holdoutEnc = fitFeatureEncoder(holdoutTrain);
  const { X: hXTrain, featureNames } = transformSamples(holdoutTrain, holdoutEnc);
  const { X: hXVal } = transformSamples(holdoutVal, holdoutEnc);
  const hYTrain = holdoutTrain.map(targetAccessor);
  const hYVal = holdoutVal.map(targetAccessor);

  const holdoutModel = new RandomForestRegressor(bestRfParams).fit(hXTrain, hYTrain);

  return {
    sufficientForComparison: true,
    splitsCount: splits.length,
    validationCount: yValidActual.length,
    bestParams: bestRfParams,
    randomForest: {
      ...bestRfMetrics,
      hyperparameters: bestRfParams,
      predictions: bestRfPreds,
    },
    actuals: yValidActual,
    selectedModel,
    selectedReason,
    holdoutModel,
    holdoutValX: hXVal,
    holdoutValY: hYVal,
    featureNames,
  };
}

/**
 * Compute Permutation Feature Importance on held-out validation samples.
 * Reports non-causal predictive contribution scores (RMSE increase upon permutation).
 */
export function computePermutationImportance(model, XVal, yVal, featureNames = [], seed = 42) {
  if (!model || !XVal.length || !yVal.length || !featureNames.length) {
    return [];
  }

  const basePreds = model.predict(XVal);
  const baseRmse = computeRMSE(yVal, basePreds) ?? 0;
  const rng = createRng(seed);
  const n = XVal.length;
  const repeats = 5;

  const scores = [];
  for (let f = 0; f < featureNames.length; f++) {
    let totalIncrease = 0;
    for (let r = 0; r < repeats; r++) {
      const shuffledCol = XVal.map((row) => row[f]);
      for (let i = n - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = shuffledCol[i];
        shuffledCol[i] = shuffledCol[j];
        shuffledCol[j] = tmp;
      }
      const XPerm = XVal.map((row, idx) => {
        const copy = [...row];
        copy[f] = shuffledCol[idx];
        return copy;
      });
      const permPreds = model.predict(XPerm);
      const permRmse = computeRMSE(yVal, permPreds) ?? baseRmse;
      totalIncrease += Math.max(0, permRmse - baseRmse);
    }
    const meanIncrease = totalIncrease / repeats;
    if (meanIncrease > 0) {
      scores.push({
        feature: featureNames[f],
        rmseIncrease: Math.round(meanIncrease * 100) / 100,
      });
    }
  }

  const totalScore = scores.reduce((sum, s) => sum + s.rmseIncrease, 0);
  return scores
    .map((s) => ({
      feature: s.feature,
      rmseIncrease: s.rmseIncrease,
      relativeImportance: totalScore > 0 ? Math.round((s.rmseIncrease / totalScore) * 1000) / 1000 : 0,
    }))
    .sort((a, b) => b.relativeImportance - a.relativeImportance)
    .slice(0, 8);
}
