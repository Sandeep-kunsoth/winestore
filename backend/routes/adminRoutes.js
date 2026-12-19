const { Router } = require('express');
const { suppliedImageUrl } = require('../services/imageService');
const product = require('../controllers/productController');
const category = require('../controllers/categoryController');
const subcategory = require('../controllers/subcategoryController');
const brand = require('../controllers/brandController');
const auth = require('../middleware/authMiddleware');
const admin = require('../middleware/adminMiddleware');
const audit = require('../middleware/auditMiddleware');
const productValidation = require('../validators/productValidator');
const taxonomyValidation = require('../validators/categoryValidator');
const { validateId } = require('../validators/catalogFields');
const inventory = require('./inventoryRoutes');
const inventoryValidation = require('../validators/inventoryValidator');
const account = require('../controllers/adminController');
const analytics = require('../controllers/analyticsController');
const order = require('../controllers/orderController');
const payment = require('../controllers/paymentController');
const review = require('../controllers/reviewController');
const support = require('../controllers/supportController');
const banners = require('./bannerRoutes');
const settings = require('./settingsRoutes');
const regulations = require('./regulationRoutes');
const analyticsRoutes = require('./analyticsRoutes');
const validation = require('../validators/adminValidator');
const { validateInput } = require('../middleware/validationMiddleware');
const { oneOf, number } = require('../validators/catalogFields');
const { plainText } = require('../validators/customerFields');
const { passwordField, fullNameField } = require('../validators/userValidator');
const validateBody = require('../middleware/validationMiddleware');
const { body } = require('express-validator');
const { operationKey } = require('../validators/orderValidator');

const router = Router();
router.use(auth, admin, (_request, response, next) => {
  response.set('Cache-Control', 'no-store');
  next();
});

router.use('/inventory', inventory);
router.use('/banners', banners.adminRouter);
router.use('/settings', settings.adminRouter);
router.use('/regulations', regulations);
router.use('/analytics', analyticsRoutes);
router.use('/ai', require('./aiRoutes').adminRouter);

router.get('/dashboard', validation.reportQuery, analytics.dashboard);
router.get('/reports', validation.reportQuery, analytics.report());
router.get('/reports/export', validation.reportQuery, analytics.exportReport);

router.get('/users', validation.userQuery, account.customers);
router.get('/users/:id', validateId, account.customer);
router.get('/users/:id/orders', validateId, validation.query(), account.customerOrders);
router.get('/users/:id/reviews', validateId, validation.query(), account.customerReviews);
router.get('/users/:id/support', validateId, validation.query(), account.customerSupport);
router.patch('/users/:id/block', validateId, validation.reasonBody, account.setCustomerStatus(true));
router.patch('/users/:id/unblock', validateId, validation.optionalReason, account.setCustomerStatus(false));

router.get('/orders', validation.orderQuery, order.adminList);
router.get('/orders/summary', validation.orderQuery, order.adminSummary);
router.get('/orders/:id', validateId, order.adminDetail);
router.patch('/orders/:id/status', validateId, operationKey, validateInput({
  status: oneOf(['processing', 'shipped', 'delivered']), reason: validation.reason,
}, { required: ['status'] }), order.administer('admin-status'));
router.post('/orders/:id/cancel', validateId, operationKey, validation.reasonBody, order.administer('admin-cancel'));

router.get('/payments', validation.paymentQuery, payment.adminList);
router.get('/payments/summary', validation.paymentQuery, payment.adminSummary);
router.get('/payments/:id', validateId, payment.adminDetail);
router.post('/payments/:id/refund', validateId, operationKey, validateInput({
  amountPaise: number(1, Number.MAX_SAFE_INTEGER), reason: validation.reason,
}, { required: ['amountPaise', 'reason'] }), payment.changePayment('admin-refund'));
router.post('/payments/:id/void', validateId, operationKey, validation.reasonBody, payment.changePayment('admin-void'));

router.get('/reviews', validation.reviewQuery, review.adminList);
router.get('/reviews/summary', validation.reviewQuery, review.adminSummary);
router.get('/reviews/:id', validateId, review.adminDetail);
router.patch('/reviews/:id/approve', validateId, validation.optionalReason, review.moderate('published'));
router.patch('/reviews/:id/reject', validateId, validation.reasonBody, review.moderate('rejected'));
router.patch('/reviews/:id/hide', validateId, validation.reasonBody, review.moderate('hidden'));

router.get('/support/tickets', validation.supportQuery, support.adminList);
router.get('/support/tickets/summary', validation.supportQuery, support.adminSummary);
router.get('/support/tickets/:id', validateId, support.adminDetail);
router.post('/support/tickets/:id/reply', validateId, validateInput({ message: plainText(4000) }, { required: ['message'] }), support.adminReply);
router.patch('/support/tickets/:id/status', validateId, validateInput({
  status: oneOf(validation.ticketStatuses), reason: validation.reason,
}, { required: ['status'] }), support.adminStatus);

router.get('/auditlogs', validation.query(validation.auditFields), account.auditList);
router.get('/auditlogs/export', validation.query(validation.auditFields, false), account.exportAudit);
router.get('/auditlogs/:id', validateId, account.auditDetail);
router.get('/profile', account.profile);
router.patch('/profile', validateBody([
  fullNameField().optional(), passwordField('currentPassword'),
  body('profileImage').optional().custom((value) => { suppliedImageUrl(validation.httpsUrl(value, 'profileImage')); return true; }),
]), account.updateProfile);

router.get('/products', productValidation.catalogQuery({ admin: true }), product.list({ admin: true }));
router.patch('/products/bulk-price', inventoryValidation.operationKey, inventoryValidation.batchInput({ price: true }), product.bulkPrice);
router.get('/products/:id/price-history', validateId, inventoryValidation.priceHistoryQuery, product.priceHistory);
router.get('/products/:id', validateId, product.detail(true));
router.patch('/products/:id/activate', validateId, audit('product.activate', 'Product'), product.setActive(true));
router.patch('/products/:id/featured', validateId, productValidation.featured, audit('product.featured', 'Product'), product.update);

router.get('/categories', category.listAdmin);
router.get('/subcategories', subcategory.listAdmin);
router.get('/brands', brand.listAdmin);
for (const [plural, name, model, controller] of [
  ['categories', 'category', 'Category', category],
  ['subcategories', 'subcategory', 'Subcategory', subcategory],
  ['brands', 'brand', 'Brand', brand],
]) {
  const validation = taxonomyValidation[name];
  router.post(`/${plural}`, validation.create, audit(`${name}.create`, model), controller.create);
  router.patch(`/${plural}/:id`, validateId, validation.update, audit(`${name}.update`, model), controller.update);
  router.delete(`/${plural}/:id`, validateId, audit(`${name}.deactivate`, model), controller.deactivate);
}

module.exports = router;
