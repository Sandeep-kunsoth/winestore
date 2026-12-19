const { Router } = require('express');
const customer = require('./customerAccess');
const { validateId } = require('../validators/catalogFields');
const payment = require('../controllers/paymentController');
const ownership = require('../middleware/ownershipMiddleware');

const router = Router();
router.use(customer);
router.get('/:id', validateId, payment.loadOrderOwner, ownership((request) => request.paymentOrder?.customer, {
  unavailableMessage: 'Demonstration order not found.',
}), payment.detail);
module.exports = router;
