const { Router } = require('express');
const controller = require('../controllers/categoryController');
const { validateId } = require('../validators/catalogFields');

const router = Router();
router.get('/', controller.list);
router.get('/:id/subcategories', validateId, controller.subcategories);
router.get('/:id', validateId, controller.get);

module.exports = router;
