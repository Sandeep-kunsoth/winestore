const { Router } = require('express');
const regulation = require('../controllers/regulationController');
const { validateId } = require('../validators/catalogFields');
const { query } = require('../validators/adminValidator');

const router = Router();
router.get('/', query(), regulation.list);
router.post('/', regulation.createInput, regulation.create);
router.get('/:id', validateId, regulation.detail);
router.patch('/:id', validateId, regulation.updateInput, regulation.update);
module.exports = router;
