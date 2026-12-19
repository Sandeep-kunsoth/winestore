const { Router } = require('express');
const controller = require('../controllers/inventoryController');
const validation = require('../validators/inventoryValidator');

// Mounted behind the administrator router's bearer and role checks.
const router = Router();
router.get('/', validation.inventoryQuery, controller.list());
router.get('/summary', controller.summary);
router.get('/low-stock', validation.inventoryQuery, controller.list('low-stock'));
router.get('/out-of-stock', validation.inventoryQuery, controller.list('out-of-stock'));
router.get('/history', validation.adjustmentHistoryQuery, controller.history);
router.post('/bulk-adjust', validation.operationKey, validation.batchInput(), controller.bulk('inventory.bulk-adjust'));
router.post('/import/preview', validation.batchInput({ csvOnly: true }), controller.preview);
router.post('/import', validation.operationKey, validation.batchInput({ csvOnly: true }), controller.bulk('inventory.import'));
router.get('/:productId/history', validation.productParam, validation.adjustmentHistoryQuery, controller.history);
router.get('/:productId', validation.productParam, controller.detail);
router.patch('/:productId/adjust', validation.productParam, validation.operationKey, validation.adjustment, controller.adjust);
router.patch('/:productId/threshold', validation.productParam, validation.operationKey, validation.threshold, controller.threshold);

module.exports = router;
