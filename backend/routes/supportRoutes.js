const { Router } = require('express');
const customer = require('./customerAccess');
const controller = require('../controllers/supportController');
const { oneOf, validateId } = require('../validators/catalogFields');
const { plainText, pagination } = require('../validators/customerFields');
const { validateInput } = require('../middleware/validationMiddleware');

const router = Router();
router.use('/tickets', customer);
router.get('/tickets', pagination, controller.list);
router.post('/tickets', validateInput({
  subject: plainText(160, 2), category: oneOf(['account', 'order', 'product', 'technical', 'other']), message: plainText(4000),
}, { required: ['subject', 'category', 'message'] }), controller.create);
router.get('/tickets/:id', validateId, controller.detail);
router.post('/tickets/:id/reply', validateId, validateInput({ message: plainText(4000) }, { required: ['message'] }), controller.reply);
router.patch('/tickets/:id/close', validateId, controller.close);
module.exports = router;
