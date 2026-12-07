/**
 * Deterministic Random Forest Regressor (Pure Node.js ESM)
 * Uses CART regression trees (MSE variance reduction), bootstrap sampling,
 * and feature subsampling per split with reproducible PRNG (Mulberry32).
 */

/**
 * Centralized configurable hyperparameters for Random Forest Regression.
 */
export const RF_HYPERPARAMETER_CONFIG = {
  defaults: {
    nEstimators: 150,
    maxDepth: 4,
    minSamplesSplit: 2,
    minSamplesLeaf: 1,
    maxFeatures: 'sqrt',
    randomState: 42,
  },
  smallDatasetGrid: [
    { nEstimators: 100, maxDepth: 2, minSamplesSplit: 2, minSamplesLeaf: 1, maxFeatures: 'sqrt', randomState: 42 },
    { nEstimators: 150, maxDepth: 3, minSamplesSplit: 2, minSamplesLeaf: 1, maxFeatures: 0.7, randomState: 42 },
    { nEstimators: 100, maxDepth: 2, minSamplesSplit: 2, minSamplesLeaf: 2, maxFeatures: 1.0, randomState: 42 },
  ],
  standardDatasetGrid: [
    { nEstimators: 120, maxDepth: 3, minSamplesSplit: 2, minSamplesLeaf: 1, maxFeatures: 'sqrt', randomState: 42 },
    { nEstimators: 200, maxDepth: 4, minSamplesSplit: 3, minSamplesLeaf: 1, maxFeatures: 0.7, randomState: 42 },
    { nEstimators: 250, maxDepth: 5, minSamplesSplit: 3, minSamplesLeaf: 2, maxFeatures: 'sqrt', randomState: 42 },
    { nEstimators: 150, maxDepth: 3, minSamplesSplit: 4, minSamplesLeaf: 2, maxFeatures: 0.7, randomState: 42 },
  ],
};

export function createRng(seed = 42) {
  let state = (Number(seed) >>> 0) || 42;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mean(arr) {
  if (!arr.length) return 0;
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i];
  return sum / arr.length;
}

function varianceSum(arr) {
  if (arr.length <= 1) return 0;
  const m = mean(arr);
  let sse = 0;
  for (let i = 0; i < arr.length; i++) {
    const d = arr[i] - m;
    sse += d * d;
  }
  return sse;
}

function resolveMaxFeatures(maxFeatures, totalFeatures) {
  if (typeof maxFeatures === 'number') {
    if (maxFeatures <= 1 && maxFeatures > 0) {
      return Math.max(1, Math.round(maxFeatures * totalFeatures));
    }
    return Math.max(1, Math.min(totalFeatures, Math.floor(maxFeatures)));
  }
  if (maxFeatures === 'sqrt') {
    return Math.max(1, Math.round(Math.sqrt(totalFeatures)));
  }
  if (maxFeatures === 'log2') {
    return Math.max(1, Math.round(Math.log2(totalFeatures)));
  }
  return totalFeatures;
}

function sampleFeatures(totalFeatures, k, rng) {
  const indices = Array.from({ length: totalFeatures }, (_, i) => i);
  if (k >= totalFeatures) return indices;
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = indices[i];
    indices[i] = indices[j];
    indices[j] = tmp;
  }
  return indices.slice(0, k);
}

function buildTreeNode(X, y, indices, depth, params, rng) {
  const n = indices.length;
  const targetValues = indices.map((i) => y[i]);
  const nodeMean = mean(targetValues);

  if (
    n < params.minSamplesSplit ||
    n < params.minSamplesLeaf * 2 ||
    (params.maxDepth !== null && depth >= params.maxDepth)
  ) {
    return { leaf: true, value: nodeMean, count: n };
  }

  const totalSSE = varianceSum(targetValues);
  if (totalSSE <= 1e-9) {
    return { leaf: true, value: nodeMean, count: n };
  }

  const numFeatures = X[0].length;
  const k = resolveMaxFeatures(params.maxFeatures, numFeatures);
  const candidateFeatures = sampleFeatures(numFeatures, k, rng);

  let bestFeature = -1;
  let bestThreshold = 0;
  let bestGain = 0;
  let bestLeftIndices = null;
  let bestRightIndices = null;

  for (const fIdx of candidateFeatures) {
    // Sort sample indices by this feature value
    const sorted = [...indices].sort((a, b) => X[a][fIdx] - X[b][fIdx]);

    let leftSum = 0;
    let leftSqSum = 0;
    let totalSum = 0;
    let totalSqSum = 0;
    for (let i = 0; i < sorted.length; i++) {
      const val = y[sorted[i]];
      totalSum += val;
      totalSqSum += val * val;
    }

    for (let i = 0; i < sorted.length - 1; i++) {
      const idx = sorted[i];
      const nextIdx = sorted[i + 1];
      const yVal = y[idx];
      leftSum += yVal;
      leftSqSum += yVal * yVal;

      const leftCount = i + 1;
      const rightCount = sorted.length - leftCount;

      if (X[idx][fIdx] === X[nextIdx][fIdx]) continue;
      if (leftCount < params.minSamplesLeaf || rightCount < params.minSamplesLeaf) continue;

      const rightSum = totalSum - leftSum;
      const rightSqSum = totalSqSum - leftSqSum;

      const leftSSE = Math.max(0, leftSqSum - (leftSum * leftSum) / leftCount);
      const rightSSE = Math.max(0, rightSqSum - (rightSum * rightSum) / rightCount);
      const gain = totalSSE - (leftSSE + rightSSE);

      if (gain > bestGain + 1e-9) {
        bestGain = gain;
        bestFeature = fIdx;
        bestThreshold = (X[idx][fIdx] + X[nextIdx][fIdx]) / 2;
        bestLeftIndices = sorted.slice(0, leftCount);
        bestRightIndices = sorted.slice(leftCount);
      }
    }
  }

  if (bestFeature === -1 || !bestLeftIndices || !bestRightIndices) {
    return { leaf: true, value: nodeMean, count: n };
  }

  return {
    leaf: false,
    feature: bestFeature,
    threshold: bestThreshold,
    left: buildTreeNode(X, y, bestLeftIndices, depth + 1, params, rng),
    right: buildTreeNode(X, y, bestRightIndices, depth + 1, params, rng),
  };
}

function predictTreeNode(node, row) {
  let curr = node;
  while (curr && !curr.leaf) {
    if (row[curr.feature] <= curr.threshold) {
      curr = curr.left;
    } else {
      curr = curr.right;
    }
  }
  return curr ? curr.value : 0;
}

export class RandomForestRegressor {
  constructor({
    nEstimators = RF_HYPERPARAMETER_CONFIG.defaults.nEstimators,
    maxDepth = RF_HYPERPARAMETER_CONFIG.defaults.maxDepth,
    minSamplesSplit = RF_HYPERPARAMETER_CONFIG.defaults.minSamplesSplit,
    minSamplesLeaf = RF_HYPERPARAMETER_CONFIG.defaults.minSamplesLeaf,
    maxFeatures = RF_HYPERPARAMETER_CONFIG.defaults.maxFeatures,
    randomState = RF_HYPERPARAMETER_CONFIG.defaults.randomState,
  } = {}) {
    this.nEstimators = nEstimators;
    this.maxDepth = maxDepth;
    this.minSamplesSplit = minSamplesSplit;
    this.minSamplesLeaf = minSamplesLeaf;
    this.maxFeatures = maxFeatures;
    this.randomState = randomState;
    this.trees = [];
  }

  fit(X, y) {
    if (!Array.isArray(X) || X.length === 0) {
      throw new Error('Cannot train Random Forest on empty dataset');
    }
    const n = X.length;
    const rng = createRng(this.randomState);
    this.trees = [];

    const params = {
      maxDepth: this.maxDepth,
      minSamplesSplit: this.minSamplesSplit,
      minSamplesLeaf: this.minSamplesLeaf,
      maxFeatures: this.maxFeatures,
    };

    for (let t = 0; t < this.nEstimators; t++) {
      // Bootstrap sample with replacement
      const sampleIndices = new Array(n);
      for (let i = 0; i < n; i++) {
        sampleIndices[i] = Math.floor(rng() * n);
      }
      const tree = buildTreeNode(X, y, sampleIndices, 0, params, rng);
      this.trees.push(tree);
    }

    return this;
  }

  predictOne(row) {
    if (!this.trees.length) return 0;
    let sum = 0;
    for (let i = 0; i < this.trees.length; i++) {
      sum += predictTreeNode(this.trees[i], row);
    }
    return Math.max(0, sum / this.trees.length);
  }

  predict(X) {
    return X.map((row) => this.predictOne(row));
  }

  toJSON() {
    return {
      nEstimators: this.nEstimators,
      maxDepth: this.maxDepth,
      minSamplesSplit: this.minSamplesSplit,
      minSamplesLeaf: this.minSamplesLeaf,
      maxFeatures: this.maxFeatures,
      randomState: this.randomState,
      trees: this.trees,
    };
  }

  static fromJSON(json) {
    const model = new RandomForestRegressor({
      nEstimators: json.nEstimators,
      maxDepth: json.maxDepth,
      minSamplesSplit: json.minSamplesSplit,
      minSamplesLeaf: json.minSamplesLeaf,
      maxFeatures: json.maxFeatures,
      randomState: json.randomState,
    });
    model.trees = json.trees || [];
    return model;
  }
}
