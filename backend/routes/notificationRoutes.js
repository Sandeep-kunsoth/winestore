const { Router } = require('express');
const auth = require('../middleware/authMiddleware');
const controller = require('../controllers/notificationController');
const { validateId } = require('../validators/catalogFields');
const { pagination } = require('../validators/customerFields');

const router = Router();
router.use(auth, (_request, response, next) => { response.set('Cache-Control', 'no-store'); next(); });
router.get('/', pagination, controller.list);
router.get('/unread-count', controller.unreadCount);
router.patch('/read-all', controller.readAll);
router.patch('/:id/read', validateId, controller.change('readAt', 'Notification marked read.'));
router.delete('/:id', validateId, controller.change('dismissedAt', 'Notification removed.'));
module.exports = router;
