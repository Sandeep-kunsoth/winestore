const { Types } = require('mongoose');
const { aiConfiguration, tokenMatches } = require('../config/ai');
const requestAI = require('../services/aiClient');
const { searchProducts, catalogForIndex } = require('../services/searchService');
const { ownedOrder } = require('../services/orderService');
const Product = require('../models/Product');
const Review = require('../models/Review');
const auth = require('../middleware/authMiddleware');
const customer = require('../middleware/customerMiddleware');
const ApiError = require('../utils/apiError');
const send = require('../utils/apiResponse');
const { parsePage, paginated } = require('../utils/pagination');

const sendData = (response, data) => send(response, 200, { message: 'AI request completed.', data });
const objectId = /^[a-f0-9]{24}$/i;
const labels = ['positive', 'neutral', 'negative'];
const reviewFilter = { moderationStatus: 'published', withdrawnAt: null };
const summaryLimit = 200;

function input(request, field, max, extra = []) {
  const body = request.body;
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some(key => key !== field && !extra.includes(key)) ||
      typeof body[field] !== 'string' || !body[field].trim() || body[field].length > max ||
      /[\x00-\x08\x0B-\x1F\x7F]/.test(body[field])) {
    throw new ApiError(400, 'Provide valid text of at most ' + max + ' characters.');
  }
  return body[field].trim();
}

async function state(_request, response) {
  if (!aiConfiguration().enabled) return sendData(response, { enabled: false, available: false });
  try {
    const health = await requestAI('/health');
    return sendData(response, { enabled: true, available: health.status === 'ok' || health.status === 'degraded',
      models: Object.fromEntries(['search', 'chat', 'forecast', 'sentiment'].map(name => [name, health.models?.[name] === true])) });
  } catch (error) {
    if (error.statusCode !== 503 && !(error instanceof ApiError)) throw error;
    return sendData(response, { enabled: true, available: false });
  }
}

async function catalog(request, response) {
  const config = aiConfiguration();
  if (!config.enabled || !tokenMatches(request.get('X-AI-Service-Token'), config.token)) {
    throw new ApiError(401, 'Service authentication required.');
  }
  response.set('Cache-Control', 'private, no-store');
  return sendData(response, await catalogForIndex());
}

async function semantic(request, response) {
  const query = request.catalogQuery;
  let scored;
  try {
    ({ results: scored } = await requestAI('/v1/search', { query: query.q }));
    if (!Array.isArray(scored) || scored.length > 5000 ||
        scored.some(entry => !entry || typeof entry.id !== 'string' || !objectId.test(entry.id) ||
          typeof entry.score !== 'number' || !Number.isFinite(entry.score))) throw new Error('Invalid search response.');
  } catch {
    return sendData(response, { ...await searchProducts(query), mode: 'keyword' });
  }
  const scores = new Map(scored.map(({ id, score }) => [id.toLowerCase(), score]));
  const ids = [...scores.keys()].map(id => new Types.ObjectId(id));
  const results = await searchProducts({ ...query, q: undefined }, { ids, relevance: request.query.sort === undefined });
  return sendData(response, { ...results, items: results.items.map(item => ({ ...item, relevance: scores.get(String(item._id)) })), mode: 'semantic' });
}

async function chat(request, response) {
  const message = input(request, 'message', 500, ['orderId']);
  if (request.body.orderId !== undefined) {
    if (typeof request.body.orderId !== 'string' || !objectId.test(request.body.orderId)) throw new ApiError(400, 'Invalid order identifier.');
    if (!aiConfiguration().enabled) throw new ApiError(503, 'AI features are disabled.');
    response.set('Cache-Control', 'private, no-store');
    await auth(request, response, () => {});
    customer(request, response, () => {});
    const order = await ownedOrder(request.user._id, new Types.ObjectId(request.body.orderId));
    return sendData(response, { answer: 'Simulated order ' + order.orderId + ' is ' + order.status + '. Payment status: ' + order.paymentStatus + '.',
      source: { title: 'My orders', path: '/orders' }, matched: true });
  }
  return sendData(response, await requestAI('/v1/chat', { message }));
}

function redact(text) {
  return text.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email]')
    .replace(/(?:\+?\d[\d(). -]{7,}\d)/g, '[number]');
}

async function analyze(texts) {
  const data = await requestAI('/v1/sentiment', { texts: texts.map(redact) });
  if (!Array.isArray(data.labels) || data.labels.length !== texts.length ||
      data.labels.some(label => !labels.includes(label))) throw new ApiError(503, 'Sentiment is temporarily unavailable.');
  return data;
}

async function sentimentAnalyze(request, response) {
  return sendData(response, await analyze([input(request, 'text', 2200)]));
}

function publishedReviews(filter = reviewFilter) {
  return Review.find(filter).select('_id title comment').sort({ createdAt: -1, _id: -1 }).lean();
}

function reviewText(review) {
  return [review.title, review.comment].filter(Boolean).join(' ').trim();
}

async function sentimentSummary(_request, response) {
  const reviews = await publishedReviews().limit(summaryLimit);
  const texts = reviews.map(reviewText).filter(Boolean);
  const result = texts.length ? await analyze(texts) : { ...await requestAI('/v1/sentiment/metadata'), labels: [] };
  const counts = Object.fromEntries(labels.map(label => [label, result.labels.filter(value => value === label).length]));
  return sendData(response, { counts, analyzed: texts.length, scopeLimit: summaryLimit, model: result.model });
}

async function sentimentReviews(request, response) {
  const pagination = parsePage(request.query);
  const [items, total] = await Promise.all([
    publishedReviews().skip(pagination.skip).limit(pagination.limit), Review.countDocuments(reviewFilter),
  ]);
  const withText = items.filter(item => reviewText(item));
  const result = withText.length ? await analyze(withText.map(reviewText)) : { ...await requestAI('/v1/sentiment/metadata'), labels: [] };
  const predictions = new Map(withText.map((item, i) => [String(item._id), result.labels[i]]));
  return sendData(response, { ...paginated(items.map(item => ({ _id: item._id, title: item.title ?? '', sentiment: predictions.get(String(item._id)) ?? null })), pagination, total), model: result.model });
}

const forecastSummary = async (_request, response) => sendData(response, await requestAI('/v1/forecast/summary'));
async function forecastProduct(request, response) {
  const product = await Product.findById(request.catalogId).select('sku name').lean();
  if (!product) throw new ApiError(404, 'Product not found.');
  const data = await requestAI('/v1/forecast/' + encodeURIComponent(product.sku));
  return sendData(response, { ...data, productId: product._id, productName: product.name });
}

module.exports = { state, catalog, semantic, chat, sentimentAnalyze, sentimentSummary, sentimentReviews, forecastSummary, forecastProduct };
