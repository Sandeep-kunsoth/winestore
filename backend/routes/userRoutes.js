const { Router } = require('express');
const controller = require('../controllers/userController');
const customer = require('./customerAccess');
const reviews = require('../controllers/reviewController');
const { objectId } = require('../validators/catalogFields');
const { pagination } = require('../validators/customerFields');
const authRateLimit = require('../middleware/rateLimitMiddleware');
const validation = require('../validators/userValidator');

const router = Router();
const profileLimit = authRateLimit('profile', 15, 15 * 60 * 1000);

router.use(customer);
router.get('/profile', controller.getProfile);
router.patch('/profile', profileLimit, validation.updateProfile, controller.updateProfile);
router.delete('/profile', profileLimit, validation.deactivateProfile, controller.deactivateProfile);
router.get('/dashboard', controller.dashboard);
router.get('/reviews', pagination, reviews.ownList);
router.get('/recently-viewed', controller.recentlyViewed);
router.post('/recently-viewed/:productId', (request, _response, next) => {
  request.catalogId = objectId(request.params.productId, 'productId');
  next();
}, controller.recordView);
router.delete('/recently-viewed', controller.clearViews);

module.exports = router;
