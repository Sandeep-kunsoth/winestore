const PRODUCT_IMAGE_PATH = '/uploads/products';
const PRODUCT_PLACEHOLDER = `${PRODUCT_IMAGE_PATH}/placeholder.svg`;
const PRODUCT_IMAGE_LIMIT = 5;
const PRODUCT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const IMAGE_FORMATS = Object.freeze({ 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' });
const PRODUCT_CLASSIFICATIONS = ['alcoholic', 'non-alcoholic'];
const PRODUCT_COLLECTIONS = ['indian', 'international'];
const PRODUCT_SORTS = Object.freeze({
  'price-asc': { pricePaise: 1, _id: 1 },
  'price-desc': { pricePaise: -1, _id: -1 },
  'name-asc': { name: 1, _id: 1 },
  'name-desc': { name: -1, _id: -1 },
  latest: { createdAt: -1, _id: -1 },
  rating: { averageRating: -1, reviewCount: -1, _id: 1 },
});

module.exports = {
  PRODUCT_IMAGE_PATH, PRODUCT_PLACEHOLDER, PRODUCT_IMAGE_LIMIT, PRODUCT_IMAGE_MAX_BYTES, IMAGE_FORMATS,
  PRODUCT_CLASSIFICATIONS, PRODUCT_COLLECTIONS, PRODUCT_SORTS,
};
