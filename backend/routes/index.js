const { Router } = require('express');
const { isDatabaseConnected } = require('../config/db');
const ApiError = require('../utils/apiError');
const sendApiResponse = require('../utils/apiResponse');
const authRoutes = require('./authRoutes');
const userRoutes = require('./userRoutes');
const productRoutes = require('./productRoutes');
const categoryRoutes = require('./categoryRoutes');
const subcategoryRoutes = require('./subcategoryRoutes');
const brandRoutes = require('./brandRoutes');
const adminRoutes = require('./adminRoutes');
const cartRoutes = require('./cartRoutes');
const wishlistRoutes = require('./wishlistRoutes');
const addressRoutes = require('./addressRoutes');
const orderRoutes = require('./orderRoutes');
const paymentRoutes = require('./paymentRoutes');
const reviewRoutes = require('./reviewRoutes');
const notificationRoutes = require('./notificationRoutes');
const supportRoutes = require('./supportRoutes');
const bannerRoutes = require('./bannerRoutes');
const settingsRoutes = require('./settingsRoutes');

const router = Router();

router.get('/health', (_request, response) => {
  const connected = isDatabaseConnected();
  response.set('Cache-Control', 'no-store');

  return sendApiResponse(response, connected ? 200 : 503, {
    message: connected ? 'Winestore API is healthy.' : 'MongoDB is unavailable.',
    data: {
      server: 'up',
      mongodb: connected ? 'connected' : 'disconnected',
    },
  });
});

const routes = {
  '/auth': authRoutes, '/users': userRoutes, '/products': productRoutes, '/categories': categoryRoutes,
  '/subcategories': subcategoryRoutes, '/brands': brandRoutes, '/admin': adminRoutes, '/cart': cartRoutes,
  '/wishlist': wishlistRoutes, '/addresses': addressRoutes, '/orders': orderRoutes, '/payments': paymentRoutes,
  '/reviews': reviewRoutes, '/notifications': notificationRoutes, '/support': supportRoutes,
  '/banners': bannerRoutes.publicRouter, '/settings': settingsRoutes.publicRouter,
  '/ai': require('./aiRoutes').publicRouter,
};
router.use(Object.keys(routes), (_request, _response, next) => {
  if (!isDatabaseConnected()) throw new ApiError(503, 'MongoDB is unavailable.');
  next();
});
for (const [path, route] of Object.entries(routes)) router.use(path, route);

module.exports = router;
