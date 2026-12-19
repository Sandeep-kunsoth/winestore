const ApiError = require('../utils/apiError');
const { validateInput } = require('../middleware/validationMiddleware');
const { text, boolean, country, objectId } = require('./catalogFields');
const { suppliedImageUrl } = require('../services/imageService');

const category = { name: text(100), description: text(1000, { min: 0 }), isActive: boolean };
const subcategory = { name: text(100), category: objectId, isActive: boolean };
const brand = { ...category, name: text(120), countryOfOrigin: country, logo };

function logo(value, field) {
  if (value === null) return null;
  const raw = text(2048)(value, field);
  const url = URL.parse(raw);
  if (url?.protocol !== 'https:' || url.username || url.password) throw new ApiError(400, 'logo must be an HTTPS URL or null.');
  return suppliedImageUrl(url.href);
}

module.exports = {
  category: { create: validateInput(category, { required: ['name'] }), update: validateInput(category) },
  subcategory: { create: validateInput(subcategory, { required: ['name', 'category'] }), update: validateInput(subcategory) },
  brand: { create: validateInput(brand, { required: ['name'] }), update: validateInput(brand) },
};
