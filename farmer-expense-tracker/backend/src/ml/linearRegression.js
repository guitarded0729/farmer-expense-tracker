/**
 * Multivariate Linear Regression (Standardized Ridge-Stabilized OLS)
 * & Univariate OLS Baseline for KrishiKhaata ML Comparison.
 */

function solveLinearSystem(A, b) {
  const n = A.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    // Partial pivoting
    let maxRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(M[r][col]);
      if (val > maxVal) {
        maxVal = val;
        maxRow = r;
      }
    }
    if (maxRow !== col) {
      const tmp = M[col];
      M[col] = M[maxRow];
      M[maxRow] = tmp;
    }

    const pivot = M[col][col];
    if (Math.abs(pivot) < 1e-12) {
      M[col][col] = 1e-6;
    }

    for (let r = col + 1; r < n; r++) {
      const factor = M[r][col] / M[col][col];
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) {
      sum -= M[i][j] * x[j];
    }
    x[i] = sum / (Math.abs(M[i][i]) < 1e-12 ? 1e-6 : M[i][i]);
  }
  return x;
}

export class MultivariateLinearRegression {
  constructor({ alpha = 1e-2 } = {}) {
    this.alpha = alpha;
    this.means = [];
    this.stds = [];
    this.weights = [];
    this.intercept = 0;
  }

  fit(X, y) {
    if (!Array.isArray(X) || X.length === 0) {
      throw new Error('Cannot train Linear Regression on empty dataset');
    }

    const n = X.length;
    const p = X[0].length;

    // Compute feature means and stds for numerical stability
    this.means = new Array(p).fill(0);
    this.stds = new Array(p).fill(1);

    for (let j = 0; j < p; j++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += X[i][j];
      this.means[j] = s / n;

      let sq = 0;
      for (let i = 0; i < n; i++) {
        const d = X[i][j] - this.means[j];
        sq += d * d;
      }
      const std = Math.sqrt(sq / n);
      this.stds[j] = std > 1e-9 ? std : 1;
    }

    // Build augmented standardized matrix [1, z_1, ..., z_p]
    const dim = p + 1;
    const XTX = Array.from({ length: dim }, () => new Array(dim).fill(0));
    const XTy = new Array(dim).fill(0);

    for (let i = 0; i < n; i++) {
      const row = new Array(dim);
      row[0] = 1;
      for (let j = 0; j < p; j++) {
        row[j + 1] = (X[i][j] - this.means[j]) / this.stds[j];
      }
      const target = y[i];
      for (let a = 0; a < dim; a++) {
        XTy[a] += row[a] * target;
        for (let b = 0; b < dim; b++) {
          XTX[a][b] += row[a] * row[b];
        }
      }
    }

    // Small Ridge regularization on non-intercept terms for rank-deficient small datasets
    for (let j = 1; j < dim; j++) {
      XTX[j][j] += this.alpha;
    }

    const solution = solveLinearSystem(XTX, XTy);
    this.intercept = solution[0];
    this.weights = solution.slice(1);
    return this;
  }

  predictOne(row) {
    let sum = this.intercept;
    for (let j = 0; j < this.weights.length; j++) {
      const z = (row[j] - this.means[j]) / this.stds[j];
      sum += this.weights[j] * z;
    }
    return Math.max(0, Number.isFinite(sum) ? sum : 0);
  }

  predict(X) {
    return X.map((row) => this.predictOne(row));
  }

  toJSON() {
    return {
      alpha: this.alpha,
      means: this.means,
      stds: this.stds,
      weights: this.weights,
      intercept: this.intercept,
    };
  }

  static fromJSON(json) {
    const model = new MultivariateLinearRegression({ alpha: json.alpha ?? 1e-2 });
    model.means = json.means || [];
    model.stds = json.stds || [];
    model.weights = json.weights || [];
    model.intercept = json.intercept || 0;
    return model;
  }
}

/**
 * Legacy univariate OLS trend baseline: y = slope * x + intercept
 */
export function predictUnivariateOLS(values = []) {
  const n = values.length;
  if (n === 0) return 0;
  if (n === 1) return Math.max(0, Number(values[0]) || 0);

  let sx = 0;
  let sy = 0;
  let sxy = 0;
  let sxx = 0;

  for (let i = 0; i < n; i++) {
    const y = Number(values[i]) || 0;
    sx += i;
    sy += y;
    sxy += i * y;
    sxx += i * i;
  }

  const denom = n * sxx - sx * sx;
  if (denom === 0) return Math.max(0, sy / n);
  const slope = (n * sxy - sx * sy) / denom;
  const intercept = (sy - slope * sx) / n;
  return Math.max(0, slope * n + intercept);
}
