const { Router } = require('express');
const controller = require('../controllers/productController');
const auth = require('../middleware/authMiddleware');
const admin = require('../middleware/adminMiddleware');
const upload = require('../middleware/uploadMiddleware');
const audit = require('../middleware/auditMiddleware');
const validation = require('../validators/productValidator');
const { validateId } = require('../validators/catalogFields');
const inventory = require('../controllers/inventoryController');
const inventoryValidation = require('../validators/inventoryValidator');
const review = require('../controllers/reviewController');
const reviewValidator = require('../validators/reviewValidator');
const { pagination } = require('../validators/customerFields');
const customer = require('./customerAccess');

const router = Router();
const query = validation.catalogQuery();

router.get('/', query, controller.list());
router.get('/search', validation.catalogQuery({ requireSearch: true }), controller.list());
router.get('/semantic-search', require('./aiRoutes').searchLimit, validation.catalogQuery({ requireSearch: true }),
  require('../controllers/aiController').semantic);
router.get('/featured', query, controller.list({ featured: true }));
router.get('/new-arrivals', query, controller.list({ latest: true }));
router.get('/collections/indian', query, controller.list({ collection: 'indian' }));
router.get('/collections/international', query, controller.list({ collection: 'international' }));
router.get('/:id/related', validateId, query, controller.related);
router.get('/:id/reviews', validateId, pagination, review.publicList);
router.post('/:id/reviews', customer, validateId, reviewValidator.create, review.create);
router.get('/:id', validateId, controller.detail());

router.post('/', auth, admin, upload, validation.create, audit('product.create', 'Product'), controller.create);
router.patch('/:id/stock', auth, admin, validateId, inventoryValidation.operationKey, inventoryValidation.adjustment, inventory.adjust);
router.patch('/:id/price', auth, admin, validateId, inventoryValidation.operationKey, validation.price, controller.changePrice);
router.patch('/:id', auth, admin, validateId, upload, validation.update, audit('product.update', 'Product'), controller.update);
router.delete('/:id', auth, admin, validateId, audit('product.deactivate', 'Product'), controller.setActive(false));

module.exports = router;
