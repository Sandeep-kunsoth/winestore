const { Router } = require('express');
const controller = require('../controllers/settingsController');

const publicRouter = Router();
publicRouter.get('/public', controller.publicSettings);
const adminRouter = Router();
adminRouter.get('/', controller.adminSettings);
adminRouter.patch('/', controller.validateSettings, controller.update);

module.exports = { publicRouter, adminRouter };
