const Category = require('../models/Category');
const ApiError = require('../utils/apiError');
const createController = require('./catalogTaxonomyController');
const subcategoryController = require('./subcategoryController');

async function subcategories(request, response) {
  if (!await Category.exists({ _id: request.catalogId, isActive: true })) throw new ApiError(404, 'Category not found.');
  return subcategoryController.listByCategory(request, response);
}

module.exports = { ...createController(Category, 'category'), subcategories };
