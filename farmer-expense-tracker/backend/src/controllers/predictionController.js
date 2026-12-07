import { getPredictionForFarmer, trainAndPersistModel } from '../ml/mlService.js';

export const getPrediction = async (req, res, next) => {
  try {
    const { farmerId, seasonId } = req.query;
    const data = await getPredictionForFarmer({ farmerId, seasonId });
    res.json({
      success: true,
      data,
    });
  } catch (err) {
    next(err);
  }
};

export const trainPredictionModel = async (req, res, next) => {
  try {
    const { farmerId, seasonId } = req.body || {};
    if (farmerId) {
      const data = await getPredictionForFarmer({ farmerId, seasonId, forceRetrain: true });
      return res.json({
        success: true,
        data,
      });
    }
    const bundle = await trainAndPersistModel();
    res.json({
      success: true,
      data: {
        status: bundle.status,
        selectedModel: bundle.selectedModel,
        evaluation: bundle.evaluation,
        featureImportance: bundle.featureImportance,
        limitations: bundle.limitations,
        trainedAt: bundle.trainedAt,
      },
    });
  } catch (err) {
    next(err);
  }
};
