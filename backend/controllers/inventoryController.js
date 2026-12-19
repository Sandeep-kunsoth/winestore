const send = require('../utils/apiResponse');
const inventory = require('../services/inventoryService');
const { productIdentity } = require('../services/productService');

function list(status) {
  return async (request, response) => send(response, 200, {
    message: 'Inventory retrieved.', data: await inventory.listInventory(request.inventoryQuery, status),
  });
}

async function detail(request, response) {
  return send(response, 200, { message: 'Inventory retrieved.', data: await inventory.inventoryDetail(request.catalogId) });
}

async function summary(_request, response) {
  return send(response, 200, { message: 'Inventory summary retrieved.', data: await inventory.summary() });
}

async function history(request, response) {
  const { pagination, adjustmentType, productId } = request.inventoryQuery;
  const product = request.catalogId ?? productId;
  if (product) await productIdentity(product);
  return send(response, 200, { message: 'Stock adjustment history retrieved.', data: await inventory.history({ product, pagination, adjustmentType }) });
}

async function adjust(request, response) {
  const product = await productIdentity(request.catalogId);
  const data = await inventory.adjustStock(product, request.input, request.operation);
  return send(response, 200, { message: 'Stock adjustment completed.', data });
}

async function threshold(request, response) {
  const product = await productIdentity(request.catalogId);
  const data = await inventory.setThreshold(product, request.input, request.operation);
  return send(response, 200, { message: 'Low-stock threshold updated.', data });
}

function sendBatch(response, data) {
  if (data.status === 'completed') return send(response, 200, { message: 'All rows applied.', data });
  if (data.status === 'validation-failed') return send(response, 422, { message: 'Batch validation failed. No rows were applied.', data });
  return send(response, 207, { message: 'Some rows did not complete. Review the individual results.', success: false, data });
}

async function preview(request, response) {
  const data = await inventory.previewInventory(request.rows);
  return send(response, data.valid ? 200 : 422, { message: data.valid ? 'CSV preview ready.' : 'CSV validation failed.', data });
}

function bulk(action) {
  return async (request, response) => sendBatch(response, await inventory.batchInventory(request.rows, request.operation, action));
}

module.exports = { list, detail, summary, history, adjust, threshold, preview, bulk, sendBatch };
