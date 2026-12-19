const Cart = require('../models/Cart');
const ApiError = require('../utils/apiError');
const { findCatalogProducts } = require('./searchService');

async function getCustomerRecord(Model, customer) {
  await Model.init();
  const record = await Model.findOne({ customer });
  if (record) return record;
  try {
    return await Model.create({ customer });
  } catch (error) {
    if (error.code !== 11000) throw error;
    return Model.findOne({ customer }).orFail();
  }
}

async function changeCustomerRecord(Model, customer, change) {
  for (let attempt = 0; attempt < 12; attempt++) {
    const record = await getCustomerRecord(Model, customer);
    await change(record);
    try {
      return await record.save();
    } catch (error) {
      if (error.name !== 'VersionError') throw error;
    }
  }
  throw new ApiError(409, 'The record is busy. Refresh and retry.');
}

function exactPaise(value) {
  return value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : value.toString();
}

async function cartItems(cart) {
  const products = await findCatalogProducts(cart.items.map((line) => line.product));
  return cart.items.map((line) => {
    const product = products.get(String(line.product));
    return {
      _id: line.product, product: product ?? null, quantity: line.quantity,
      available: Boolean(product && product.stock.availableStock >= line.quantity),
      lineTotalPaise: product ? exactPaise(BigInt(product.pricePaise) * BigInt(line.quantity)) : null,
    };
  });
}

async function cartResponse(cart) {
  const items = await cartItems(cart);
  return {
    _id: cart._id, items, itemCount: items.length,
    subtotalPaise: exactPaise(items.reduce((subtotal, item) => subtotal + BigInt(item.lineTotalPaise ?? 0), 0n)),
    currency: 'INR',
  };
}

async function getCart(customer) {
  return cartResponse(await getCustomerRecord(Cart, customer));
}

async function changeItem(customer, productId, quantity, { add = false, authorize } = {}) {
  const cart = await changeCustomerRecord(Cart, customer, async (record) => {
    const line = record.items.find((item) => item.product.equals(productId));
    if (!add && !line) throw new ApiError(404, 'Cart item not found.');
    const [product] = (await findCatalogProducts([productId])).values();
    if (!product) throw new ApiError(404, 'Product is unavailable.');
    await authorize(product);
    const next = add && line ? BigInt(line.quantity) + BigInt(quantity) : BigInt(quantity);
    if (next > BigInt(product.stock.availableStock)) throw new ApiError(409, 'Requested quantity exceeds available stock.');
    if (line) line.quantity = Number(next);
    else record.items.push({ product: productId, quantity });
  });
  return cartResponse(cart);
}

async function removeItem(customer, productId) {
  const cart = await changeCustomerRecord(Cart, customer, (record) => {
    if (!productId) record.items = [];
    else {
      const items = record.items.filter((item) => !item.product.equals(productId));
      if (items.length === record.items.length) throw new ApiError(404, 'Cart item not found.');
      record.items = items;
    }
  });
  return cartResponse(cart);
}

module.exports = { getCustomerRecord, changeCustomerRecord, getCart, cartItems, changeItem, removeItem };
