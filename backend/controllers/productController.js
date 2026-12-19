const send = require('../utils/apiResponse');
const { searchProducts } = require('../services/searchService');
const product = require('../services/productService');
const { batchPrice } = require('../services/inventoryService');
const { sendBatch } = require('./inventoryController');

function list(options = {}) {
  return async (request, response) => {
    const query = options.latest ? { ...request.catalogQuery, sort: 'latest' } : request.catalogQuery;
    const data = await searchProducts(query, options);
    return send(response, 200, { message: 'Products retrieved.', data });
  };
}

function detail(admin = false) {
  return async (request, response) => {
    const data = await product.getProduct(request.catalogId, admin);
    return send(response, 200, { message: 'Product retrieved.', data });
  };
}

async function related(request, response) {
  const data = await product.relatedProducts(request.catalogId, request.catalogQuery);
  return send(response, 200, { message: 'Related products retrieved.', data });
}

async function create(request, response) {
  const data = await product.createProduct(request.input, request.files ?? [], request.audit);
  return send(response, 201, { message: 'Product created.', data });
}

async function update(request, response) {
  const data = await product.updateProduct(request.catalogId, request.input, request.files ?? [], request.audit);
  return send(response, 200, { message: 'Product updated.', data });
}

function setActive(isActive) {
  return async (request, response) => {
    const data = await product.setActive(request.catalogId, isActive, request.audit);
    return send(response, 200, { message: isActive ? 'Product activated.' : 'Product deactivated.', data });
  };
}

async function changePrice(request, response) {
  const identity = await product.productIdentity(request.catalogId);
  const data = await product.changePrice(identity, request.input, request.operation);
  return send(response, 200, { message: 'Product price updated.', data });
}

async function priceHistory(request, response) {
  await product.productIdentity(request.catalogId);
  const data = await product.priceHistory(request.inventoryQuery.pagination, request.catalogId);
  return send(response, 200, { message: 'Product price history retrieved.', data });
}

async function bulkPrice(request, response) {
  return sendBatch(response, await batchPrice(request.rows, request.operation));
}

module.exports = { list, detail, related, create, update, setActive, changePrice, priceHistory, bulkPrice };
