const cookieParser = require('cookie-parser');
const cors = require('cors');
const express = require('express');
const helmet = require('helmet');
const morgan = require('morgan');

const errorMiddleware = require('./middleware/errorMiddleware');
const notFoundMiddleware = require('./middleware/notFoundMiddleware');
const apiRouter = require('./routes');
const { PRODUCT_IMAGE_PATH } = require('./utils/constants');
const { serveImage, serveBannerImage } = require('./services/imageService');
const { allowedOrigins } = require('./config/environment');
const limiter = require('./middleware/rateLimitMiddleware');

const app = express();
app.disable('x-powered-by');

morgan.token('path', (request) => process.env.NODE_ENV === 'production'
  ? (request.route?.path === '/health' ? '/api/health' : 'request')
  : request.originalUrl.split('?', 1)[0]);
app.use(morgan(':method :path :status :response-time ms'));
app.use(helmet());
app.use(cors({
  origin: (origin, next) => next(null, Boolean(origin && allowedOrigins().includes(origin))),
  credentials: true,
}));

const apiRateLimit = limiter('api', 1000, 15 * 60 * 1000, 'Too many requests. Try again later.', {
  skip: request => request.path === '/health',
});

app.get(PRODUCT_IMAGE_PATH + '/:filename', serveImage);
app.get(PRODUCT_IMAGE_PATH + '/:category/:subcategory/:filename', serveImage);
app.get('/uploads/banners/:filename', serveBannerImage);
app.use('/api', (_request, response, next) => {
  if (process.env.NODE_ENV === 'production') response.set('Cache-Control', 'private, no-store');
  next();
}, apiRateLimit, express.json({ limit: '100kb' }), cookieParser(), apiRouter);
app.use(notFoundMiddleware);
app.use(errorMiddleware);

module.exports = app;
