import { Router } from 'express';
import { getPrediction, trainPredictionModel } from '../controllers/predictionController.js';

const router = Router();

router.get('/', getPrediction);
router.post('/train', trainPredictionModel);

export default router;
