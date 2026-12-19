const Wishlist = require('../models/Wishlist');
const { getCustomerRecord, changeCustomerRecord } = require('../services/cartService');
const { findCatalogProducts } = require('../services/searchService');
const ApiError = require('../utils/apiError');
const send = require('../utils/apiResponse');

async function state(wishlist) {
  const products = await findCatalogProducts(wishlist.products);
  return { _id: wishlist._id, items: wishlist.products.map((id) => {
    const product = products.get(String(id));
    return { _id: id, product: product ?? null, available: product?.stock.inStock ?? false };
  }) };
}

async function get(request, response) {
  return send(response, 200, { message: 'Wishlist retrieved.', data: await state(await getCustomerRecord(Wishlist, request.user._id)) });
}

async function add(request, response) {
  const { productId } = request.input;
  if (!(await findCatalogProducts([productId])).size) throw new ApiError(404, 'Product is unavailable.');
  const wishlist = await changeCustomerRecord(Wishlist, request.user._id, (record) => {
    if (!record.products.some((id) => id.equals(productId))) record.products.push(productId);
  });
  return send(response, 200, { message: 'Wishlist updated.', data: await state(wishlist) });
}

async function remove(request, response) {
  const wishlist = await changeCustomerRecord(Wishlist, request.user._id, (record) => {
    if (!request.catalogId) record.products = [];
    else record.products = record.products.filter((id) => !id.equals(request.catalogId));
  });
  return send(response, 200, { message: 'Wishlist updated.', data: await state(wishlist) });
}

module.exports = { get, add, remove };
