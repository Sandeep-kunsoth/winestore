const Inventory = require('../models/Inventory');
const InventoryLog = require('../models/InventoryLog');
const Product = require('../models/Product');
const Category = require('../models/Category');
const Brand = require('../models/Brand');
const ApiError = require('../utils/apiError');
const { paginated } = require('../utils/pagination');
const { executeChange, executeBatch, recoverPendingBatches } = require('./managementOperationService');
const { planPrice, changePrice, priceHistory } = require('./productService');

const reductions = new Set(['reduction', 'damaged']);

function planStock(current, { adjustmentType, quantity }, now = new Date()) {
  if (!Number.isSafeInteger(quantity) || quantity < 0 || (quantity === 0 && adjustmentType !== 'correction')) {
    throw new ApiError(400, 'Quantity must be a whole number, positive except for corrections to zero.');
  }
  const previousValue = current.availableStock;
  const old = BigInt(previousValue);
  const amount = BigInt(quantity);
  const next = adjustmentType === 'correction' ? amount : old + (reductions.has(adjustmentType) ? -amount : amount);
  if (next < 0n) throw new ApiError(409, 'Insufficient available stock. Reserved stock is unchanged.');
  if (next > BigInt(Number.MAX_SAFE_INTEGER)) throw new ApiError(409, 'Available stock would exceed the safe integer limit.');
  if (next > old && next + BigInt(current.reservedStock) > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new ApiError(409, 'Total available and reserved stock would exceed the safe integer limit.');
  }
  const updatedValue = Number(next);
  if (previousValue === updatedValue) throw new ApiError(409, 'Available stock already has that quantity.');
  const changes = { availableStock: updatedValue };
  if (adjustmentType === 'restock') changes.lastRestockedAt = now;
  return { previousValue, updatedValue, changes, adjustmentType };
}

function adjustStock(product, input, operation) {
  return executeChange({
    ...operation, Model: Inventory, selector: { product: product._id }, product, input, action: `inventory.${input.adjustmentType}`,
    adjust: (current, now) => planStock(current, input, now),
  });
}

function setThreshold(product, input, operation) {
  return executeChange({
    ...operation, Model: Inventory, selector: { product: product._id }, product, input, action: 'inventory.threshold',
    adjust(current) {
      const previousValue = current.lowStockThreshold;
      const updatedValue = input.lowStockThreshold;
      if (previousValue === updatedValue) throw new ApiError(409, 'The low-stock threshold already has that value.');
      return { previousValue, updatedValue, changes: { lowStockThreshold: updatedValue } };
    },
  });
}

function join(Model, localField, foreignField, as, keepMissing = false) {
  return [
    { $lookup: { from: Model.collection.name, localField, foreignField, as } },
    { $unwind: { path: `$${as}`, preserveNullAndEmptyArrays: keepMissing } },
  ];
}

function inventoryStages({ product, q, category, brand, isActive, status } = {}) {
  const filters = {};
  if (!product) filters['product.archivedAt'] = null;
  if (q) {
    const literal = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filters.$or = ['product.name', 'product.sku', 'category.name', 'brand.name'].map((key) => ({ [key]: literal }));
  }
  if (category) filters[typeof category === 'string' ? 'category.slug' : 'product.category'] = category;
  if (brand) filters[typeof brand === 'string' ? 'brand.slug' : 'product.brand'] = brand;
  if (isActive !== undefined) filters['product.isActive'] = isActive;
  if (status) filters.status = status;
  return [
    ...(product ? [{ $match: { product } }] : []),
    ...join(Product, 'product', '_id', 'product'),
    ...join(Category, 'product.category', '_id', 'category', true),
    ...join(Brand, 'product.brand', '_id', 'brand', true),
    { $set: { status: Inventory.stockStatusExpression('$availableStock', '$lowStockThreshold') } },
    { $match: filters },
  ];
}

const inventoryFields = {
  availableStock: 1, reservedStock: 1, lowStockThreshold: 1, lastRestockedAt: 1, updatedAt: 1, status: 1,
  'product._id': 1, 'product.name': 1, 'product.sku': 1, 'product.pricePaise': 1, 'product.isActive': 1,
  'category._id': 1, 'category.name': 1, 'category.slug': 1, 'brand._id': 1, 'brand.name': 1, 'brand.slug': 1,
};

async function listInventory(query, status) {
  const { pagination } = query;
  const [result] = await Inventory.aggregate([...inventoryStages({ ...query, status: status ?? query.status }), { $facet: {
    items: [{ $sort: { 'product.name': 1, _id: 1 } }, { $skip: pagination.skip }, { $limit: pagination.limit }, { $project: inventoryFields }],
    count: [{ $count: 'total' }],
  } }]);
  return paginated(result.items, pagination, result.count[0]?.total ?? 0);
}

async function inventoryDetail(product) {
  const [item] = await Inventory.aggregate([...inventoryStages({ product }), { $project: inventoryFields }]);
  if (!item) throw new ApiError(404, 'Inventory not found for that product.');
  return item;
}

async function history({ pagination, adjustmentType, product } = {}) {
  const filter = {};
  if (product) filter.product = product;
  if (adjustmentType) filter.adjustmentType = adjustmentType;
  const [items, total] = await Promise.all([
    InventoryLog.find(filter).select('-__v').sort({ createdAt: -1, _id: -1 }).skip(pagination.skip).limit(pagination.limit).lean(),
    InventoryLog.countDocuments(filter),
  ]);
  return paginated(items, pagination, total);
}

async function reviewRows(rows, price) {
  const products = await Product.find({ archivedAt: null, sku: { $in: rows.map(({ sku }) => sku) } }).select('sku pricePaise').lean();
  const bySku = new Map(products.map((product) => [product.sku, product]));
  const inventories = price ? [] : await Inventory.find({ product: { $in: products.map(({ _id }) => _id) } }).select('product availableStock reservedStock').lean();
  const byProduct = new Map(inventories.map((inventory) => [String(inventory.product), inventory]));
  const skus = new Set();
  const manifest = [];
  const results = rows.map(({ sku, ...input }, index) => {
    const product = bySku.get(sku);
    const result = { row: index + 1, sku };
    const duplicate = skus.has(sku);
    skus.add(sku);
    try {
      if (duplicate) throw new ApiError(409, 'Duplicate SKU in this batch.');
      if (!product) throw new ApiError(404, 'SKU not found.');
      const current = price ? product : byProduct.get(String(product._id));
      if (!current) throw new ApiError(404, 'Inventory not found for that product.');
      const { previousValue, updatedValue } = price ? planPrice(current, input) : planStock(current, input);
      manifest.push({ product: { _id: product._id, sku }, input });
      return { ...result, product: product._id, status: 'valid', previousValue, updatedValue };
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      return { ...result, status: 'invalid', code: error.statusCode, message: error.message };
    }
  });
  return { valid: manifest.length === rows.length, rows: results, manifest };
}

async function previewInventory(rows) {
  const { valid, rows: results } = await reviewRows(rows, false);
  return { valid, rows: results };
}

function batchInventory(rows, operation, action) {
  return executeBatch({
    ...operation, rows, action, inspect: (items) => reviewRows(items, false),
    apply: (row, options) => applyBatchRow(action, row, options),
  });
}

function batchPrice(rows, operation) {
  return executeBatch({
    ...operation, rows, action: 'product.bulk-price', inspect: (items) => reviewRows(items, true),
    apply: (row, options) => applyBatchRow('product.bulk-price', row, options),
  });
}

function applyBatchRow(action, { product, input }, operation) {
  const apply = action === 'product.bulk-price' ? changePrice : adjustStock;
  return apply(product, input, operation);
}

function recoverBatches() {
  return recoverPendingBatches(applyBatchRow);
}

const stockCount = (value) => value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : value.toString();

async function summary() {
  const page = { page: 1, limit: 5, skip: 0 };
  const recent = Promise.all([history({ pagination: page }), priceHistory(page)]);
  const data = {
    totalProducts: 0, activeProducts: 0, productsWithoutInventory: 0, inStockProducts: 0, lowStockProducts: 0, outOfStockProducts: 0,
  };
  let availableUnits = 0n;
  let reservedUnits = 0n;
  let inventoryValue = 0n;
  const byCategory = new Map();
  const cursor = Product.aggregate([
    { $match: { archivedAt: null } },
    ...join(Inventory, '_id', 'product', 'inventory', true), ...join(Category, 'category', '_id', 'category', true),
    { $project: { isActive: 1, pricePaise: 1, 'category._id': 1, 'category.name': 1,
      'inventory.availableStock': 1, 'inventory.reservedStock': 1, 'inventory.lowStockThreshold': 1 } },
  ]).cursor();
  const counts = { 'in-stock': 'inStockProducts', 'low-stock': 'lowStockProducts', 'out-of-stock': 'outOfStockProducts' };
  async function accumulate() {
    for await (const item of cursor) {
      data.totalProducts++;
      if (item.isActive) data.activeProducts++;
      if (!item.inventory) {
        data.productsWithoutInventory++;
        continue;
      }
      const { availableStock, reservedStock, lowStockThreshold } = item.inventory;
      const available = BigInt(availableStock);
      const reserved = BigInt(reservedStock);
      const groupKey = String(item.category?._id ?? 'uncategorized');
      const group = byCategory.get(groupKey) ?? { category: item.category ?? null, available: 0n, reserved: 0n, products: 0 };
      group.available += available;
      group.reserved += reserved;
      group.products++;
      byCategory.set(groupKey, group);
      availableUnits += available;
      reservedUnits += reserved;
      inventoryValue += (available + reserved) * BigInt(item.pricePaise);
      data[counts[Inventory.stockStatus(availableStock, lowStockThreshold)]]++;
    }
  }
  const [[adjustments, prices]] = await Promise.all([recent, accumulate()]);
  return {
    ...data, totalStockUnits: stockCount(availableUnits + reservedUnits), totalAvailableUnits: stockCount(availableUnits),
    totalReservedUnits: stockCount(reservedUnits), inventoryValuePaise: inventoryValue.toString(),
    categoryDistribution: Array.from(byCategory.values(), ({ category, available, reserved, products }) => ({
      category, products, availableUnits: stockCount(available), reservedUnits: stockCount(reserved), totalStockUnits: stockCount(available + reserved),
    })).sort((a, b) => (a.category?.name ?? '').localeCompare(b.category?.name ?? '')),
    recentAdjustments: adjustments.items, recentPriceChanges: prices.items,
  };
}

module.exports = { listInventory, inventoryDetail, history, adjustStock, setThreshold, previewInventory, batchInventory, batchPrice, recoverBatches, summary };
