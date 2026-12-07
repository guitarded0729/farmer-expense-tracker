/**
 * Isolated ML Benchmark, Chronological Validation & End-to-End Verification Script
 *
 * Uses ONLY the isolated synthetic dataset fixture. Never modifies PostgreSQL
 * or production model artifacts (models/expense_model.json).
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { performance } from 'perf_hooks';
import { generateSyntheticAgriculturalDataset } from './syntheticDataset.js';
import {
  EXPENSE_CATEGORIES,
  buildTrainingSamples,
  fitFeatureEncoder,
  transformSamples,
} from '../featureEngineering.js';
import { RandomForestRegressor } from '../randomForest.js';
import { MultivariateLinearRegression } from '../linearRegression.js';
import {
  computeMetrics,
  getHyperparameterGrid,
  runWalkForwardEvaluation,
} from '../evaluator.js';
import {
  trainAndPersistModel,
  getPredictionForFarmer,
} from '../mlService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FIXTURE_PATH = path.join(__dirname, 'synthetic_agricultural_dataset.json');
const SYNTHETIC_MODEL_PATH = path.join(__dirname, 'synthetic_expense_model.json');

// 1. Generate and save deterministic synthetic fixture cleanly isolated from production
const dataset = generateSyntheticAgriculturalDataset();
fs.writeFileSync(FIXTURE_PATH, JSON.stringify(dataset, null, 2), 'utf-8');

console.log('=== PHASE 2: SYNTHETIC DATASET SUMMARY ===');
console.log(JSON.stringify(dataset._syntheticMetadata, null, 2));

// 2. Build chronological samples using the exact app featureEngineering pipeline
const { samples: farmerSamples } = buildTrainingSamples(dataset, null);

// Plot-level series (24 plots x 7 transitions = 168 transitions) via field_id grouping
const plotAsFarmerDataset = {
  farmers: dataset.fields.map((fld) => ({ id: fld.id, name: fld.name })),
  fields: dataset.fields.map((fld) => ({ ...fld, farmer_id: fld.id })),
  seasons: dataset.seasons,
  transactions: dataset.transactions.map((tx) => ({ ...tx, farmer_id: tx.field_id })),
};
const { samples: plotSamples } = buildTrainingSamples(plotAsFarmerDataset, null);

console.log('\nBuilt farmer-level transition samples:', farmerSamples.length);
console.log('Built plot-level transition samples:', plotSamples.length);

function runSeasonalWaveBenchmark(samples, label, minTrainWaves = 3) {
  const waveOrders = Array.from(new Set(samples.map((s) => s.seasonOrder))).sort((a, b) => a - b);
  const grid = getHyperparameterGrid(samples.length);

  const lrAllPreds = [];
  const rfPredsByParam = grid.map(() => []);
  const allActuals = [];
  const splitDetails = [];

  let lrTrainMs = 0;
  let lrPredMs = 0;
  const rfTrainMsByParam = grid.map(() => 0);
  const rfPredMsByParam = grid.map(() => 0);

  for (let wIdx = minTrainWaves; wIdx < waveOrders.length; wIdx++) {
    const valOrder = waveOrders[wIdx];
    const trainSlice = samples.filter((s) => s.seasonOrder < valOrder);
    const valSlice = samples.filter((s) => s.seasonOrder === valOrder);
    if (!trainSlice.length || !valSlice.length) continue;

    const encoder = fitFeatureEncoder(trainSlice);
    const { X: XTrain } = transformSamples(trainSlice, encoder);
    const { X: XVal } = transformSamples(valSlice, encoder);
    const yTrain = trainSlice.map((s) => s.targetTotal);
    const yVal = valSlice.map((s) => s.targetTotal);

    const tLr0 = performance.now();
    const lr = new MultivariateLinearRegression({ alpha: 1e-2 }).fit(XTrain, yTrain);
    lrTrainMs += performance.now() - tLr0;

    const tLrP0 = performance.now();
    const lrP = lr.predict(XVal);
    lrPredMs += performance.now() - tLrP0;

    lrAllPreds.push(...lrP);
    allActuals.push(...yVal);

    const splitRfMetrics = [];
    grid.forEach((params, pIdx) => {
      const tRf0 = performance.now();
      const rf = new RandomForestRegressor(params).fit(XTrain, yTrain);
      rfTrainMsByParam[pIdx] += performance.now() - tRf0;

      const tRfP0 = performance.now();
      const rfP = rf.predict(XVal);
      rfPredMsByParam[pIdx] += performance.now() - tRfP0;

      rfPredsByParam[pIdx].push(...rfP);
      splitRfMetrics.push(computeMetrics(yVal, rfP));
    });

    splitDetails.push({
      valSeasonOrder: valOrder,
      valSeasonName: valSlice[0]?.seasonName,
      trainCount: trainSlice.length,
      valCount: valSlice.length,
      lrMetrics: computeMetrics(yVal, lrP),
      rfGridMetrics: splitRfMetrics,
    });
  }

  let bestIdx = 0;
  let bestRfMetrics = null;
  grid.forEach((_, idx) => {
    const m = computeMetrics(allActuals, rfPredsByParam[idx]);
    if (!bestRfMetrics || (m.rmse !== null && m.rmse < bestRfMetrics.rmse)) {
      bestRfMetrics = m;
      bestIdx = idx;
    }
  });

  const lrOverall = computeMetrics(allActuals, lrAllPreds);
  const perSplitBest = splitDetails.map((sd) => ({
    season: `${sd.valSeasonName} (order ${sd.valSeasonOrder})`,
    trainCount: sd.trainCount,
    valCount: sd.valCount,
    rfRmse: sd.rfGridMetrics[bestIdx].rmse,
    lrRmse: sd.lrMetrics.rmse,
    rfWon: sd.rfGridMetrics[bestIdx].rmse < sd.lrMetrics.rmse,
  }));

  return {
    label,
    totalSamples: samples.length,
    totalValidationPoints: allActuals.length,
    splitsCount: splitDetails.length,
    bestParams: grid[bestIdx],
    randomForest: {
      ...bestRfMetrics,
      trainMs: Math.round(rfTrainMsByParam[bestIdx] * 100) / 100,
      predMs: Math.round(rfPredMsByParam[bestIdx] * 100) / 100,
    },
    linearRegression: {
      ...lrOverall,
      trainMs: Math.round(lrTrainMs * 100) / 100,
      predMs: Math.round(lrPredMs * 100) / 100,
    },
    perSplitBest,
  };
}

function runUnseenFarmerValidation(samples, bestRfParams) {
  const trainFarmers = new Set(dataset.farmers.slice(0, 8).map((f) => f.id));
  const unseenFarmers = new Set(dataset.farmers.slice(8).map((f) => f.id));

  const trainSlice = samples.filter((s) => trainFarmers.has(s.farmerId) && s.seasonOrder <= 6);
  const valSlice = samples.filter((s) => unseenFarmers.has(s.farmerId) && s.seasonOrder >= 7);

  const encoder = fitFeatureEncoder(trainSlice);
  const { X: XTrain } = transformSamples(trainSlice, encoder);
  const { X: XVal } = transformSamples(valSlice, encoder);
  const yTrain = trainSlice.map((s) => s.targetTotal);
  const yVal = valSlice.map((s) => s.targetTotal);

  const tLr0 = performance.now();
  const lr = new MultivariateLinearRegression({ alpha: 1e-2 }).fit(XTrain, yTrain);
  const lrTrainMs = Math.round((performance.now() - tLr0) * 100) / 100;
  const tLrP0 = performance.now();
  const lrPreds = lr.predict(XVal);
  const lrPredMs = Math.round((performance.now() - tLrP0) * 100) / 100;

  const tRf0 = performance.now();
  const rf = new RandomForestRegressor(bestRfParams).fit(XTrain, yTrain);
  const rfTrainMs = Math.round((performance.now() - tRf0) * 100) / 100;
  const tRfP0 = performance.now();
  const rfPreds = rf.predict(XVal);
  const rfPredMs = Math.round((performance.now() - tRfP0) * 100) / 100;

  return {
    trainSamples: trainSlice.length,
    validationSamples: valSlice.length,
    trainFarmers: 8,
    unseenFarmers: 4,
    randomForest: { ...computeMetrics(yVal, rfPreds), trainMs: rfTrainMs, predMs: rfPredMs },
    linearRegression: { ...computeMetrics(yVal, lrPreds), trainMs: lrTrainMs, predMs: lrPredMs },
  };
}

console.log('\n=== PHASE 3-5A: FARMER-SEASON CHRONOLOGICAL WALK-FORWARD (4 WAVES, ORDERS 5..8) ===');
const farmerWaveRes = runSeasonalWaveBenchmark(farmerSamples, 'Farmer-Season Chronological Walk-Forward', 3);
console.log(JSON.stringify(farmerWaveRes, null, 2));

console.log('\n=== PHASE 3-5B: PLOT-LEVEL CHRONOLOGICAL WALK-FORWARD (24 PLOTS, ORDERS 5..8) ===');
const plotWaveRes = runSeasonalWaveBenchmark(plotSamples, 'Plot-Season Chronological Walk-Forward', 3);
console.log(JSON.stringify(plotWaveRes, null, 2));

console.log('\n=== PHASE 4C: GENERALISATION TO UNSEEN FARMERS & FUTURE SEASONS ===');
const unseenRes = runUnseenFarmerValidation(farmerSamples, farmerWaveRes.bestParams);
console.log(JSON.stringify(unseenRes, null, 2));

console.log('\n=== PHASE 6: mlService.js + evaluator.js FULL ISOLATED PIPELINE VERIFICATION ===');
if (fs.existsSync(SYNTHETIC_MODEL_PATH)) fs.unlinkSync(SYNTHETIC_MODEL_PATH);
const tTrain0 = performance.now();
const bundle = await trainAndPersistModel(dataset, {
  modelFile: SYNTHETIC_MODEL_PATH,
  updateMemoryCache: false,
});
const fullTrainMs = Math.round((performance.now() - tTrain0) * 100) / 100;

const tPred0 = performance.now();
const predFarmer2 = await getPredictionForFarmer({
  farmerId: 'syn-farmer-02',
  dbContext: dataset,
  modelFile: SYNTHETIC_MODEL_PATH,
});
const predFarmer8 = await getPredictionForFarmer({
  farmerId: 'syn-farmer-08',
  dbContext: dataset,
  modelFile: SYNTHETIC_MODEL_PATH,
});
const predFarmer11 = await getPredictionForFarmer({
  farmerId: 'syn-farmer-11',
  dbContext: dataset,
  modelFile: SYNTHETIC_MODEL_PATH,
});
const predDurationMs = Math.round((performance.now() - tPred0) * 100) / 100;

console.log(JSON.stringify({
  fullTrainMs,
  predDurationMs,
  persistedArtifactExists: fs.existsSync(SYNTHETIC_MODEL_PATH),
  selectedModel: bundle.selectedModel,
  selectedReason: bundle.selectedReason,
  evaluation: bundle.evaluation,
  categoryModelMethods: Object.fromEntries(
    Object.entries(bundle.categoryModels).map(([k, v]) => [k, v.method])
  ),
  topFeatureImportance: bundle.featureImportance.slice(0, 5),
  sampleApiPayloads: [predFarmer2, predFarmer8, predFarmer11].map((p) => ({
    farmerId: p.farmerId,
    status: p.status,
    selectedModel: p.selectedModel,
    predictedTotal: p.predictedTotal,
    directModelTotal: p.directModelTotal,
    retrainedOnLoad: p.modelMetadata.retrained,
    dataSource: p.modelMetadata.dataSource,
    categoryMethodsUsed: Array.from(new Set(p.categoryBreakdown.map((c) => c.method))),
    categorySum: p.categoryBreakdown.reduce((s, c) => s + c.predicted, 0),
    nonNegativeAll: p.predictedTotal >= 0 && p.categoryBreakdown.every((c) => c.predicted >= 0),
  })),
}, null, 2));

console.log('\n=== PHASE 7: HELD-OUT SEASON 8 PREDICTION VS ACTUAL (SEASONS 1-7 TRAIN -> SEASON 8 TEST) ===');
const trainS1to7 = farmerSamples.filter((s) => s.seasonOrder <= 7);
const testS8 = farmerSamples.filter((s) => s.seasonOrder === 8);
const encS8 = fitFeatureEncoder(trainS1to7);
const { X: XTrainS8 } = transformSamples(trainS1to7, encS8);
const { X: XTestS8 } = transformSamples(testS8, encS8);

const evalS8 = runWalkForwardEvaluation(trainS1to7, (s) => s.targetTotal);
const rfTotal = new RandomForestRegressor(evalS8.bestParams).fit(XTrainS8, trainS1to7.map((s) => s.targetTotal));
const lrTotal = new MultivariateLinearRegression({ alpha: 1e-2 }).fit(XTrainS8, trainS1to7.map((s) => s.targetTotal));

const s8Rows = testS8.slice(0, 6).map((sample, idx) => {
  const x = XTestS8[idx];
  const rfPred = Math.max(0, Math.round(rfTotal.predictOne(x)));
  const lrPred = Math.max(0, Math.round(lrTotal.predictOne(x)));
  return {
    farmerId: sample.farmerId,
    crop: sample.rawFeatures.crop_type,
    plotAreaAcres: sample.rawFeatures.plot_area_acres,
    actualS8INR: sample.targetTotal,
    rfPredINR: rfPred,
    lrPredINR: lrPred,
    rfAbsErrorINR: Math.abs(sample.targetTotal - rfPred),
    lrAbsErrorINR: Math.abs(sample.targetTotal - lrPred),
  };
});
console.log(JSON.stringify(s8Rows, null, 2));
