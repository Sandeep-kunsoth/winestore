const { Router } = require('express');
const customer = require('./customerAccess');
const controller = require('../controllers/addressController');
const { validateId } = require('../validators/catalogFields');
const validation = require('../validators/addressValidator');

const router = Router();
router.use(customer);
router.get('/', controller.list);
router.post('/', validation.create, controller.create);
router.patch('/:id/default', validateId, controller.setDefault);
router.get('/:id', validateId, controller.detail);
router.patch('/:id', validateId, validation.update, controller.update);
router.delete('/:id', validateId, controller.remove);
module.exports = router;
