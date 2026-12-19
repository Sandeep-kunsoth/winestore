const Notification = require('../models/Notification');
const Settings = require('../models/Settings');
const User = require('../models/User');
const { durable } = require('./managementOperationService');

async function syncStockAlert(user, product, stockStatus, stockVersion) {
  await Notification.init();
  const filter = { user, stockAlertProduct: product._id };
  const recovered = stockStatus === 'in-stock';
  const out = stockStatus === 'out-of-stock';
  const title = recovered ? 'Stock restored' : out ? 'Product out of stock' : 'Product low on stock';
  const message = `${product.name} (${product.sku}) ${recovered ? 'is back above its low-stock threshold' : out ? 'has no available stock' : 'is at or below its low-stock threshold'}.`;

  for (let attempt = 0; attempt < 8; attempt++) {
    const existing = await Notification.collection.findOne(filter);
    if (!existing) {
      if (recovered) return;
      const now = new Date();
      try {
        await Notification.collection.insertOne({
          ...filter, type: 'inventory', title, message, stockStatus, stockVersion, readAt: null, resolvedAt: null,
          createdAt: now, updatedAt: now,
        }, durable);
        return;
      } catch (error) {
        if (error.code !== 11000) throw error;
        continue;
      }
    }
    if (existing.stockVersion >= stockVersion) return;
    const changes = { stockVersion };
    if (existing.stockStatus !== stockStatus) {
      const now = new Date();
      Object.assign(changes, {
        title, message, stockStatus, updatedAt: now, resolvedAt: recovered ? now : null,
      ...(recovered ? {} : { readAt: null, dismissedAt: null }),
      });
    }
    const result = await Notification.collection.updateOne({ _id: existing._id, stockVersion: existing.stockVersion }, { $set: changes }, durable);
    if (result.modifiedCount) return;
  }
}

async function notifyCustomer(user, { type, title, message, eventKey }) {
  await Notification.init();
  if (!eventKey) return Notification.create({ user, type, title, message });
  try {
    const now = new Date();
    await Notification.collection.updateOne({ user, eventKey }, {
      $setOnInsert: { type, title, message, readAt: null, createdAt: now, updatedAt: now },
    }, { ...durable, upsert: true });
  } catch (error) {
    if (error.code !== 11000 || !await Notification.exists({ user, eventKey })) throw error;
  }
}

async function notifyAccount(user, title, message) {
  try {
    await notifyCustomer(user, { type: 'account', title, message });
  } catch (error) {
    console.error('Account notification could not be recorded:', error.name);
  }
}

function customerNotifications(user) {
  return { user, stockAlertProduct: { $exists: false }, type: { $ne: 'inventory' }, dismissedAt: null };
}

function administratorNotifications(user) {
  return { user, dismissedAt: null };
}

async function notifyAdministrator(preference, event) {
  try {
    const [administrator, settings] = await Promise.all([
      User.findOne({ role: 'admin', status: 'active' }).select('_id').lean(),
      Settings.findOne({ key: 'store' }).select('notificationPreferences').lean(),
    ]);
    if (administrator && settings?.notificationPreferences?.[preference] !== false) await notifyCustomer(administrator._id, event);
  } catch (error) {
    console.error('Administrator notification could not be recorded:', error.name);
  }
}

module.exports = { syncStockAlert, notifyCustomer, notifyAccount, customerNotifications, administratorNotifications, notifyAdministrator };
