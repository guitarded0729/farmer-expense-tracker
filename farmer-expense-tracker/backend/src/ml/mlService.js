/**
 * KrishiKhaata ML Prediction Service
 * Standardised exclusively on RandomForestRegressor:
 * handles training, chronological evaluation, JSON model persistence,
 * fingerprint-guarded loading, category-wise predictions, and strict
 * insufficient-data handling (zero Linear Regression / baseline fallbacks).
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { query, checkPgConnection } from '../config/database.js';
import { RandomForestRegressor, RF_HYPERPARAMETER_CONFIG } from './randomForest.js';
import {
  EXPENSE_CATEGORIES,
  FUTURE_FEATURE_SCHEMA,
  buildTrainingSamples,
  buildNextSeasonSample,
  fitFeatureEncoder,
  transformSamples,
  transformRawFeatures,
} from './featureEngineering.js';
import {
  runWalkForwardEvaluation,
  computePermutationImportance,
} from './evaluator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MODEL_DIR = path.join(__dirname, 'models');
const MODEL_FILE = path.join(MODEL_DIR, 'expense_model.json');
const MODEL_VERSION = 2;

let cachedBundle = null;

function computeDataFingerprint({ farmers, seasons, fields, transactions }) {
  const hash = crypto.createHash('sha256');
  const txSummary = transactions
    .map((t) => `${t.id}:${t.season_id || t.seasonId}:${t.category}:${t.amount}:${t.type}`)
    .sort()
    .join('|');
  const seasonSummary = seasons.map((s) => `${s.id}:${s.sort_order ?? s.order}`).sort().join('|');
  const fieldSummary = fields.map((f) => `${f.id}:${f.area}:${f.area_unit}:${f.crop}`).sort().join('|');
  hash.update(`${farmers.length}::${seasonSummary}::${fieldSummary}::${txSummary}`);
  return hash.digest('hex').slice(0, 16);
}

function serializeModel(modelType, model) {
  if (!model) return null;
  return {
    type: modelType,
    payload: model.toJSON(),
  };
}

function deserializeModel(serialized) {
  if (!serialized || !serialized.payload) return null;
  if (serialized.type === 'random_forest') {
    return RandomForestRegressor.fromJSON(serialized.payload);
  }
  return null;
}

function loadPersistedModelFromDisk(modelFile = MODEL_FILE) {
  try {
    if (!fs.existsSync(modelFile)) return null;
    const raw = fs.readFileSync(modelFile, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== MODEL_VERSION || !parsed.encoder || !parsed.totalModel) {
      return null;
    }
    if (parsed.totalModel?.type !== 'random_forest') {
      return null;
    }
    const totalModel = deserializeModel(parsed.totalModel);
    if (!totalModel) return null;
    return parsed;
  } catch (err) {
    console.warn('[ML NOTICE] Could not load persisted Random Forest model, will retrain safely:', err.message);
    return null;
  }
}

function saveModelToDisk(bundle, modelFile = MODEL_FILE) {
  try {
    const dir = path.dirname(modelFile);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(modelFile, JSON.stringify(bundle, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[ML WARNING] Failed saving model artifact to disk:', err.message);
  }
}

async function fetchDatabaseContext() {
  const [farmersRes, seasonsRes, fieldsRes, txRes, budgetsRes] = await Promise.all([
    query('SELECT * FROM farmers ORDER BY created_at ASC'),
    query('SELECT * FROM seasons ORDER BY sort_order ASC'),
    query('SELECT * FROM fields ORDER BY created_at DESC'),
    query('SELECT * FROM transactions ORDER BY date ASC, created_at ASC'),
    query('SELECT * FROM budgets'),
  ]);

  return {
    farmers: farmersRes.rows || [],
    seasons: seasonsRes.rows || [],
    fields: fieldsRes.rows || [],
    transactions: txRes.rows || [],
    budgets: budgetsRes.rows || [],
  };
}

function trainModelForTarget(samples, XAll, targetAccessor, defaultParams) {
  const yAll = samples.map(targetAccessor);
  const nonZeroCount = yAll.filter((v) => v > 0).length;

  if (nonZeroCount === 0) {
    return {
      reliable: false,
      method: 'no_history',
      nonZeroCount: 0,
      model: null,
      evaluation: null,
    };
  }

  let rfParams = defaultParams || RF_HYPERPARAMETER_CONFIG.defaults;
  let evalRes = null;

  if (nonZeroCount >= 3 && samples.length >= 4) {
    evalRes = runWalkForwardEvaluation(samples, targetAccessor);
    rfParams = evalRes.bestParams || rfParams;
  }

  const model = new RandomForestRegressor(rfParams).fit(XAll, yAll);

  return {
    reliable: nonZeroCount >= 2,
    method: 'random_forest',
    nonZeroCount,
    model: serializeModel('random_forest', model),
    evaluation: evalRes
      ? {
          selectedModel: 'random_forest',
          randomForest: {
            mae: evalRes.randomForest.mae,
            rmse: evalRes.randomForest.rmse,
            r2: evalRes.randomForest.r2,
          },
        }
      : null,
  };
}

/**
 * Train and persist the KrishiKhaata Random Forest model bundle from real database records.
 */
export async function trainAndPersistModel(
  dbContext = null,
  { modelFile = MODEL_FILE, updateMemoryCache = (modelFile === MODEL_FILE) } = {}
) {
  const ctx = dbContext || (await fetchDatabaseContext());
  const fingerprint = computeDataFingerprint(ctx);
  const { samples, farmerSummaries } = buildTrainingSamples(ctx, null);

  const limitations = [];
  if (samples.length < 3) {
    limitations.push(
      'Insufficient historical seasonal data (at least 3 season-to-season transitions across 4+ seasons are required to train and validate Random Forest Regression).'
    );

    const emptyBundle = {
      version: MODEL_VERSION,
      trainedAt: new Date().toISOString(),
      dataFingerprint: fingerprint,
      status: 'insufficient_data',
      trainingRecordsCount: samples.length,
      validationRecordsCount: 0,
      splitsCount: 0,
      activeModelKey: 'random_forest',
      selectedModel: 'random_forest',
      selectedReason: 'Insufficient chronological transition records (need at least 3 transitions) for Random Forest training.',
      encoder: null,
      totalModel: null,
      categoryModels: {},
      evaluation: {
        methodology: 'chronological_walk_forward',
        trainingRecordsCount: samples.length,
        validationRecordsCount: 0,
        splitsCount: 0,
        randomForest: { mae: null, rmse: null, r2: null, hyperparameters: null },
        selectedModel: 'random_forest',
        selectedReason: 'Insufficient historical seasonal records for Random Forest validation.',
      },
      featureImportance: [],
      limitations,
      futureFeatureHooks: FUTURE_FEATURE_SCHEMA,
    };
    if (updateMemoryCache) {
      cachedBundle = emptyBundle;
    }
    return emptyBundle;
  }

  // Fit encoder on training samples and evaluate Random Forest chronologically
  const encoder = fitFeatureEncoder(samples);
  const { X: XAll, featureNames } = transformSamples(samples, encoder);
  const yTotal = samples.map((s) => s.targetTotal);

  const evalResult = runWalkForwardEvaluation(samples, (s) => s.targetTotal);
  const bestRfParams = evalResult.bestParams;
  const finalRfModel = new RandomForestRegressor(bestRfParams).fit(XAll, yTotal);

  // Permutation Feature Importance on held-out chronological Random Forest validation records
  const featureImportance = computePermutationImportance(
    evalResult.holdoutModel || finalRfModel,
    evalResult.holdoutValX.length ? evalResult.holdoutValX : XAll,
    evalResult.holdoutValY.length ? evalResult.holdoutValY : yTotal,
    evalResult.featureNames.length ? evalResult.featureNames : featureNames
  );

  // Train per-category Random Forest models for every category observed in historical transitions
  const categoryModels = {};
  for (const cat of EXPENSE_CATEGORIES) {
    categoryModels[cat] = trainModelForTarget(
      samples,
      XAll,
      (s) => s.targetByCategory[cat] || 0,
      bestRfParams
    );
  }

  if (samples.length < 6) {
    limitations.push(
      `Small historical dataset (${samples.length} seasonal transitions): chronological Random Forest validation metrics reflect limited splits and should be interpreted cautiously.`
    );
  }
  const activeFarmersCount = Array.from(farmerSummaries.values()).filter((s) => s.length >= 2).length;
  if (activeFarmersCount > 1) {
    limitations.push('Model includes pooled chronological transitions across multiple farmer profiles.');
  }

  const bundle = {
    version: MODEL_VERSION,
    trainedAt: new Date().toISOString(),
    dataFingerprint: fingerprint,
    status: evalResult.sufficientForComparison ? 'ok' : 'insufficient_data',
    trainingRecordsCount: samples.length,
    validationRecordsCount: evalResult.validationCount,
    splitsCount: evalResult.splitsCount,
    activeModelKey: 'random_forest',
    selectedModel: 'random_forest',
    selectedReason: evalResult.selectedReason,
    encoder,
    totalModel: serializeModel('random_forest', finalRfModel),
    categoryModels,
    evaluation: {
      methodology: 'chronological_walk_forward',
      trainingRecordsCount: samples.length,
      validationRecordsCount: evalResult.validationCount,
      splitsCount: evalResult.splitsCount,
      randomForest: {
        mae: evalResult.randomForest.mae,
        rmse: evalResult.randomForest.rmse,
        r2: evalResult.randomForest.r2,
        hyperparameters: bestRfParams,
      },
      selectedModel: 'random_forest',
      selectedReason: evalResult.selectedReason,
    },
    featureImportance,
    limitations,
    futureFeatureHooks: FUTURE_FEATURE_SCHEMA,
  };

  saveModelToDisk(bundle, modelFile);
  if (updateMemoryCache) {
    cachedBundle = bundle;
  }
  return bundle;
}

/**
 * Load persisted model without retraining unless missing or underlying DB data changed.
 */
async function ensureModelBundle(
  ctx,
  { forceRetrain = false, modelFile = MODEL_FILE, updateMemoryCache = (modelFile === MODEL_FILE) } = {}
) {
  const currentFingerprint = computeDataFingerprint(ctx);

  if (!forceRetrain) {
    if (updateMemoryCache && cachedBundle && cachedBundle.dataFingerprint === currentFingerprint) {
      return { bundle: cachedBundle, retrained: false };
    }
    const diskBundle = loadPersistedModelFromDisk(modelFile);
    if (diskBundle && diskBundle.dataFingerprint === currentFingerprint) {
      if (updateMemoryCache) {
        cachedBundle = diskBundle;
      }
      return { bundle: diskBundle, retrained: false };
    }
  }

  const bundle = await trainAndPersistModel(ctx, { modelFile, updateMemoryCache });
  return { bundle, retrained: true };
}

/**
 * Generate prediction payload for a specific farmer (and optional active seasonId for budgets).
 */
export async function getPredictionForFarmer({
  farmerId,
  seasonId = null,
  forceRetrain = false,
  dbContext = null,
  modelFile = MODEL_FILE,
} = {}) {
  const isDefaultStore = !dbContext && modelFile === MODEL_FILE;
  const ctx = dbContext || (await fetchDatabaseContext());
  const { bundle, retrained } = await ensureModelBundle(ctx, {
    forceRetrain,
    modelFile,
    updateMemoryCache: isDefaultStore,
  });

  let resolvedFarmerId = farmerId;
  if (!resolvedFarmerId && ctx.farmers.length > 0) {
    resolvedFarmerId = ctx.farmers[0].id;
  }

  const farmer = ctx.farmers.find((f) => f.id === resolvedFarmerId);
  if (!farmer) {
    return {
      status: 'insufficient_data',
      message: 'Farmer profile not found.',
      isReliable: false,
      predictedTotal: null,
      categoryBreakdown: [],
      historicalSeasons: [],
      evaluation: bundle?.evaluation || null,
      featureImportance: bundle?.featureImportance || [],
      limitations: ['No matching farmer profile found in database.'],
    };
  }

  const nextSample = buildNextSeasonSample(ctx, farmer.id);
  const farmerSeasons = nextSample?.activeSeasons || [];
  const historicalSeasons = farmerSeasons.map((s) => ({
    id: s.seasonId,
    name: s.seasonName,
    order: s.order,
    spent: s.totalExpense,
  }));

  // Map budgets for the requested or latest season
  const targetSeasonId = seasonId || (farmerSeasons[farmerSeasons.length - 1]?.seasonId ?? null);
  const budgetMap = {};
  for (const b of ctx.budgets) {
    if ((b.farmer_id || b.farmerId) === farmer.id && (!targetSeasonId || (b.season_id || b.seasonId) === targetSeasonId)) {
      budgetMap[b.category] = Number(b.amount || 0);
    }
  }

  if (farmerSeasons.length === 0) {
    return {
      status: 'insufficient_data',
      farmerId: farmer.id,
      predictedTotal: null,
      directModelTotal: null,
      recommendedSafetyBudget: null,
      lastSeasonSpent: 0,
      changePct: 0,
      activeModelKey: 'random_forest',
      selectedModel: 'random_forest',
      isReliable: false,
      categoryBreakdown: [],
      historicalSeasons: [],
      evaluation: bundle.evaluation,
      featureImportance: bundle.featureImportance,
      limitations: ['No historical seasonal expense records exist for this farmer yet. Add transactions across at least 3 seasons to enable Random Forest predictions.'],
      modelMetadata: {
        trainedAt: bundle.trainedAt,
        retrained,
        dataSource: dbContext ? 'synthetic_isolated' : (checkPgConnection() ? 'postgresql' : 'fallback'),
      },
    };
  }

  const lastSeasonSpent = farmerSeasons[farmerSeasons.length - 1].totalExpense;
  const farmerLimitations = [...(bundle.limitations || [])];

  if (farmerSeasons.length < 3) {
    farmerLimitations.unshift(
      `This farmer has recorded only ${farmerSeasons.length} season(s). At least 3 seasons of historical expenses are required for Random Forest expense predictions.`
    );

    return {
      status: 'insufficient_data',
      farmerId: farmer.id,
      nextSeasonLabel: 'Next Season',
      predictedTotal: null,
      directModelTotal: null,
      recommendedSafetyBudget: null,
      lastSeasonSpent,
      changePct: 0,
      activeModelKey: 'random_forest',
      selectedModel: 'random_forest',
      isReliable: false,
      categoryBreakdown: [],
      historicalSeasons,
      evaluation: {
        ...bundle.evaluation,
        farmerSeasonsCount: farmerSeasons.length,
      },
      featureImportance: bundle.featureImportance || [],
      limitations: farmerLimitations,
      modelMetadata: {
        trainedAt: bundle.trainedAt,
        retrained,
        dataSource: dbContext ? 'synthetic_isolated' : (checkPgConnection() ? 'postgresql' : 'fallback'),
      },
    };
  }

  // Strictly return insufficient_data if the Random Forest bundle could not be trained
  if (!bundle.totalModel || !bundle.encoder || bundle.totalModel.type !== 'random_forest') {
    farmerLimitations.unshift(
      'More historical seasonal records across consecutive seasons (at least 3 transitions) are required to train the Random Forest model.'
    );

    return {
      status: 'insufficient_data',
      farmerId: farmer.id,
      nextSeasonLabel: 'Next Season',
      predictedTotal: null,
      directModelTotal: null,
      recommendedSafetyBudget: null,
      lastSeasonSpent,
      changePct: 0,
      activeModelKey: 'random_forest',
      selectedModel: 'random_forest',
      isReliable: false,
      categoryBreakdown: [],
      historicalSeasons,
      evaluation: {
        ...bundle.evaluation,
        farmerSeasonsCount: farmerSeasons.length,
      },
      featureImportance: [],
      limitations: farmerLimitations,
      modelMetadata: {
        trainedAt: bundle.trainedAt,
        retrained,
        dataSource: dbContext ? 'synthetic_isolated' : (checkPgConnection() ? 'postgresql' : 'fallback'),
      },
    };
  }

  // Transform next-season feature vector using exact persisted training encoder
  const xNext = transformRawFeatures(nextSample.rawFeatures, bundle.encoder);
  const totalModel = deserializeModel(bundle.totalModel);
  if (!totalModel) {
    return {
      status: 'insufficient_data',
      farmerId: farmer.id,
      nextSeasonLabel: 'Next Season',
      predictedTotal: null,
      directModelTotal: null,
      recommendedSafetyBudget: null,
      lastSeasonSpent,
      changePct: 0,
      activeModelKey: 'random_forest',
      selectedModel: 'random_forest',
      isReliable: false,
      categoryBreakdown: [],
      historicalSeasons,
      evaluation: {
        ...bundle.evaluation,
        farmerSeasonsCount: farmerSeasons.length,
      },
      featureImportance: [],
      limitations: ['Saved Random Forest model artifact could not be loaded cleanly.'],
      modelMetadata: {
        trainedAt: bundle.trainedAt,
        retrained,
        dataSource: dbContext ? 'synthetic_isolated' : (checkPgConnection() ? 'postgresql' : 'fallback'),
      },
    };
  }
  const directTotalPrediction = Math.max(0, Math.round(totalModel.predictOne(xNext)));

  // Compute category-wise Random Forest predictions strictly using per-category RF models
  const categoryBreakdown = [];
  let rfCategorySum = 0;

  for (const cat of EXPENSE_CATEGORIES) {
    const catInfo = bundle.categoryModels?.[cat];
    const farmerCatSeasons = farmerSeasons.filter((s) => (s.byCategory[cat] || 0) > 0).length;
    const budget = budgetMap[cat] || 0;

    if (catInfo?.model && catInfo.model.type === 'random_forest' && farmerCatSeasons >= 1) {
      const catModel = deserializeModel(catInfo.model);
      if (catModel) {
        const predicted = Math.max(0, Math.round(catModel.predictOne(xNext)));
        rfCategorySum += predicted;
        categoryBreakdown.push({
          category: cat,
          predicted,
          budget,
          isOver: budget > 0 && predicted > budget,
          reliable: Boolean(catInfo.reliable),
          method: 'random_forest',
          historicalSeasonsWithData: farmerCatSeasons,
        });
      }
    }
  }

  // Keep overall displayed total mathematically identical to the sum of RF category predictions
  // when category RF predictions exist; otherwise use the direct total RF prediction.
  const hasCategoryPredictions = categoryBreakdown.length > 0;
  const predictedTotal = hasCategoryPredictions
    ? Math.max(0, Math.round(rfCategorySum))
    : directTotalPrediction;

  const recommendedSafetyBudget = Math.round(predictedTotal * 1.1);
  const changePct =
    lastSeasonSpent > 0
      ? Math.round(((predictedTotal - lastSeasonSpent) / lastSeasonSpent) * 1000) / 10
      : 0;

  return {
    status: 'ok',
    farmerId: farmer.id,
    nextSeasonLabel: 'Next Season',
    predictedTotal,
    directModelTotal: directTotalPrediction,
    totalDerivation: hasCategoryPredictions ? 'random_forest_category_sum' : 'random_forest_direct',
    recommendedSafetyBudget,
    lastSeasonSpent,
    changePct,
    activeModelKey: 'random_forest',
    selectedModel: 'random_forest',
    isReliable: farmerSeasons.length >= 3 && bundle.evaluation?.validationRecordsCount > 0,
    categoryBreakdown,
    historicalSeasons,
    evaluation: {
      ...bundle.evaluation,
      farmerSeasonsCount: farmerSeasons.length,
    },
    featureImportance: bundle.featureImportance || [],
    limitations: farmerLimitations,
    modelMetadata: {
      trainedAt: bundle.trainedAt,
      retrained,
      dataSource: dbContext ? 'synthetic_isolated' : (checkPgConnection() ? 'postgresql' : 'fallback'),
      featureCount: bundle.encoder.featureNames.length,
    },
  };
}
