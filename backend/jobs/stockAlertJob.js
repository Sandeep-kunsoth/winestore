const Inventory = require('../models/Inventory');
const Product = require('../models/Product');
const User = require('../models/User');
const Settings = require('../models/Settings');
const { syncStockAlert } = require('../services/notificationService');
const { recoverPendingChanges } = require('../services/managementOperationService');
const { recoverBatches } = require('../services/inventoryService');
const { recoverDemoOrders } = require('../services/orderService');
const { recoverCustomerAccess } = require('../services/customerAccessService');
const { recoverImageCleanup } = require('../services/imageService');
const { withLease } = require('../services/runtimeLeaseService');

async function runStockAlerts() {
  const [administrator, settings] = await Promise.all([
    User.findOne({ role: 'admin', status: 'active' }).select('_id').lean(),
    Settings.findOne({ key: 'store' }).select('lowStock notificationPreferences').lean(),
  ]);
  if (!administrator || settings?.lowStock?.alertsEnabled === false || settings?.notificationPreferences?.stock === false) return;
  const items = Inventory.aggregate([
    { $lookup: { from: Product.collection.name, localField: 'product', foreignField: '_id', as: 'product' } },
    { $unwind: '$product' },
    { $match: { 'product.archivedAt': null } },
    { $project: { 'product._id': 1, 'product.name': 1, 'product.sku': 1, availableStock: 1, lowStockThreshold: 1, __v: 1 } },
  ]).cursor();
  for await (const { product, availableStock, lowStockThreshold, __v } of items) {
    await syncStockAlert(administrator._id, product, Inventory.stockStatus(availableStock, lowStockThreshold), __v ?? 0);
  }
}

function startStockAlertJob({ intervalMs = Number(process.env.STOCK_ALERT_INTERVAL_MS || 60000),
  enabled = process.env.NODE_ENV !== 'test' && process.env.STOCK_MAINTENANCE_ENABLED !== 'false' } = {}) {
  if (!enabled) return async () => {};
  if (!Number.isSafeInteger(intervalMs) || intervalMs < 1000 || intervalMs > 2147483647) {
    throw new Error('STOCK_ALERT_INTERVAL_MS must be an integer from 1000 to 2147483647.');
  }
  let stopped = false;
  let timer;
  let current;
  function schedule(delay) {
    if (stopped) return;
    timer = setTimeout(() => {
      current = withLease('stock-maintenance', 60_000, async (assertHeld) => {
        for (const job of [recoverPendingChanges, recoverBatches, recoverDemoOrders, recoverCustomerAccess, runStockAlerts, recoverImageCleanup]) {
          await assertHeld();
          await job();
        }
      }).catch((error) => {
        console.error('Stock maintenance could not finish:', error.name);
      }).finally(() => schedule(intervalMs));
    }, delay).unref();
  }
  schedule(0);
  return async () => {
    stopped = true;
    clearTimeout(timer);
    await current;
  };
}

module.exports = { runStockAlerts, startStockAlertJob };
