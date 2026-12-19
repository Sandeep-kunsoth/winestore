const { Router } = require('express');
const customer = require('./customerAccess');
const controller = require('../controllers/cartController');
const { validateId } = require('../validators/catalogFields');
const validator = require('../validators/cartValidator');

const router = Router();
router.use(customer);
router.get('/', controller.get);
router.post('/items', validator.add, controller.change(true));
router.patch('/items/:id', validateId, validator.update, controller.change(false));
router.delete('/items/:id', validateId, controller.remove);
router.delete('/', controller.remove);
module.exports = router;
