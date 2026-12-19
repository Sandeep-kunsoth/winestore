const { Router } = require('express');
const customer = require('./customerAccess');
const controller = require('../controllers/reviewController');
const { validateId } = require('../validators/catalogFields');
const validator = require('../validators/reviewValidator');

const router = Router();
router.use(customer);
router.patch('/:id', validateId, validator.update, controller.update);
router.delete('/:id', validateId, controller.remove);
module.exports = router;
