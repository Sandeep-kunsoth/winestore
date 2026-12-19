const { Router } = require('express');
const customer = require('./customerAccess');
const controller = require('../controllers/wishlistController');
const { validateId } = require('../validators/catalogFields');
const { saveProduct } = require('../validators/cartValidator');

const router = Router();
router.use(customer);
router.get('/', controller.get);
router.post('/items', saveProduct, controller.add);
router.delete('/items/:id', validateId, controller.remove);
router.delete('/', controller.remove);
module.exports = router;
