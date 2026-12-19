const { Router } = require('express');
const ai = require('../controllers/aiController');
const limiter = require('../middleware/rateLimitMiddleware');
const { validateId } = require('../validators/catalogFields');

const scoped = scope => limiter(scope, 30, 60_000, 'Too many AI requests. Try again shortly.');
const publicRouter = Router();
publicRouter.use((_request, response, next) => {
  response.set('Cache-Control', 'private, no-store');
  next();
});
publicRouter.get('/status', scoped('ai-status'), ai.state);
publicRouter.get('/internal/catalog', scoped('ai-index'), ai.catalog);
publicRouter.post('/chat', scoped('ai-chat'), ai.chat);

const adminRouter = Router();
adminRouter.use(scoped('ai-admin'));
adminRouter.get('/status', ai.state);
adminRouter.get('/forecast/summary', ai.forecastSummary);
adminRouter.get('/forecast/:id', validateId, ai.forecastProduct);
adminRouter.post('/sentiment/analyze', ai.sentimentAnalyze);
adminRouter.get('/sentiment/summary', ai.sentimentSummary);
adminRouter.get('/sentiment/reviews', ai.sentimentReviews);

module.exports = { publicRouter, adminRouter, searchLimit: scoped('ai-search') };
