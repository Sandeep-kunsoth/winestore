const { Router } = require('express');
const controller = require('../controllers/orderController');
const customer = require('./customerAccess');
const sensitiveLimit = require('../middleware/rateLimitMiddleware')('demo-order', 30, 15 * 60 * 1000);
const { requireSandbox } = require('../services/orderService');
const { validateId } = require('../validators/catalogFields');
const { pagination } = require('../validators/customerFields');
const validation = require('../validators/orderValidator');

const router = Router();
router.use(customer);
router.post('/demo/preview', requireSandbox, validation.preview, controller.preview);
router.post('/demo', requireSandbox, sensitiveLimit, validation.operationKey, validation.create, controller.create);
router.get('/', pagination, controller.list);
router.get('/:id/tracking', validateId, controller.tracking);
router.post('/:id/cancel', sensitiveLimit, validateId, validation.operationKey, validation.cancel, controller.cancel);
router.get('/:id/invoice', validateId, controller.invoice);
router.get('/:id', validateId, controller.detail);
module.exports = router;
