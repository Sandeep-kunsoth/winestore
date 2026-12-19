const { Router } = require('express');
const banner = require('../controllers/bannerController');
const { validateId } = require('../validators/catalogFields');
const { query } = require('../validators/adminValidator');
const { banner: upload } = require('../middleware/uploadMiddleware');

const publicRouter = Router();
publicRouter.get('/', banner.listPublic);
const adminRouter = Router();
adminRouter.get('/', query(), banner.list);
adminRouter.post('/', upload, banner.createInput, banner.mutate('create'));
adminRouter.patch('/reorder', banner.reorderInput, banner.reorder);
adminRouter.get('/:id', validateId, banner.detail);
adminRouter.patch('/:id/status', validateId, banner.statusInput, banner.mutate('status'));
adminRouter.patch('/:id', validateId, upload, banner.updateInput, banner.mutate('update'));
adminRouter.delete('/:id', validateId, banner.mutate('delete'));

module.exports = { publicRouter, adminRouter };
