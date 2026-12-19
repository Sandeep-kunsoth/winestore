const { Router } = require('express');
const controller = require('../controllers/subcategoryController');
const { validateId } = require('../validators/catalogFields');

const router = Router();
router.get('/', controller.list);
router.get('/:id', validateId, controller.get);

module.exports = router;
