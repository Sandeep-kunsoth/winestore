const ApiError = require('../utils/apiError');
const { validateInput } = require('../middleware/validationMiddleware');
const { parsePage } = require('../utils/pagination');
const { text, number, boolean, oneOf, objectId, slug, country } = require('./catalogFields');
const { priceFields } = require('./inventoryValidator');
const {
  PRODUCT_IMAGE_LIMIT, PRODUCT_CLASSIFICATIONS, PRODUCT_COLLECTIONS, PRODUCT_SORTS,
} = require('../utils/constants');

const paise = number(0, Number.MAX_SAFE_INTEGER);
const volume = number(1, Number.MAX_SAFE_INTEGER);

function retainedImages(value, field, form) {
  if (form && typeof value === 'string') {
    try { value = JSON.parse(value); } catch { throw new ApiError(400, 'images must be a JSON array of image paths.'); }
  }
  if (!Array.isArray(value) || value.length > PRODUCT_IMAGE_LIMIT || value.some((path) => typeof path !== 'string' || path.length > 2048) ||
      new Set(value).size !== value.length) {
    throw new ApiError(400, 'images must contain up to five distinct image paths.');
  }
  return value;
}

const productFields = {
  name: text(160), brand: objectId, category: objectId, subcategory: objectId,
  imageVerified: boolean, originCollection: oneOf(PRODUCT_COLLECTIONS),
  countryOfOrigin: country, stateOfOrigin: text(100), volumeMl: volume, alcoholPercentage: number(0, 100, false),
  classification: oneOf(PRODUCT_CLASSIFICATIONS), description: text(3000), images: retainedImages,
  isActive: boolean, isPublished: boolean, isFeatured: boolean,
};
const create = validateInput({
  ...productFields, pricePaise: paise, slug,
  sku: text(64, { min: 2, pattern: /^[A-Z0-9-]+$/, transform: (value) => value.toUpperCase() }),
}, { required: [
  'name', 'brand', 'category', 'subcategory', 'volumeMl',
  'classification', 'description', 'pricePaise',
], multipart: true });
const update = validateInput(productFields, { multipart: true });
const featured = validateInput({ isFeatured: boolean }, { required: ['isFeatured'] });
const price = validateInput(priceFields, { required: Object.keys(priceFields) });

function taxonomyFilter(value, field) {
  return typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value) ? objectId(value, field) : slug(value, field);
}

const queryFields = {
  q: text(100, { pattern: /^[^\u0000-\u001f\u007f]+$/u }), category: taxonomyFilter, subcategory: taxonomyFilter, brand: taxonomyFilter,
  collection: oneOf(PRODUCT_COLLECTIONS), countryOfOrigin: country, minPricePaise: paise, maxPricePaise: paise,
  volumeMl: volume, classification: oneOf(PRODUCT_CLASSIFICATIONS), minRating: number(0, 5, false), inStock: boolean,
  sort: oneOf(Object.keys(PRODUCT_SORTS)), page: null, limit: null,
};

function catalogQuery({ requireSearch = false, admin = false } = {}) {
  const fields = admin ? { ...queryFields, isActive: boolean, isPublished: boolean } : queryFields;
  return (request, _response, next) => {
    const input = {};
    for (const [key, value] of Object.entries(request.query)) {
      if (!Object.hasOwn(fields, key) || typeof value !== 'string') throw new ApiError(400, 'Invalid catalog query parameter.');
      if (fields[key]) input[key] = fields[key](value, key, true);
    }
    if (requireSearch && !input.q) throw new ApiError(400, 'q is required to search the catalog.');
    if (input.minPricePaise > input.maxPricePaise) throw new ApiError(400, 'Minimum price cannot exceed maximum price.');
    request.catalogQuery = { ...input, sort: input.sort ?? 'latest', pagination: parsePage(request.query) };
    next();
  };
}

module.exports = { create, update, featured, price, catalogQuery };
