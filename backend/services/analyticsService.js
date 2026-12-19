const Product = require('../models/Product');
const Category = require('../models/Category');
const Subcategory = require('../models/Subcategory');
const Brand = require('../models/Brand');
const InventoryLog = require('../models/InventoryLog');
const User = require('../models/User');
const Order = require('../models/Order');
const Payment = require('../models/Payment');
const Review = require('../models/Review');
const SupportTicket = require('../models/SupportTicket');
const Notification = require('../models/Notification');
const AuditLog = require('../models/AuditLog');
const { visibleDemoOrder } = require('./orderService');
const { summary: inventorySummary } = require('./inventoryService');
const { administratorNotifications } = require('./notificationService');
const { counts, dated } = require('./adminDataService');
const { DAY } = require('../validators/adminValidator');
const ApiError = require('../utils/apiError');

const buckets = { daily: 'day', weekly: 'week', monthly: 'month', custom: 'day' };
const orderFields = { orderId: 1, customer: 1, status: 1, paymentStatus: 1, createdAt: 1 };

function reportWindow({ from, to, period = 'daily' } = {}, now = new Date()) {
  if (period === 'custom' && (!from || !to)) throw new ApiError(400, 'Custom reports require from and to dates.');
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const end = new Date((to ?? new Date(today)).getTime() + DAY);
  const start = from ?? new Date(end.getTime() - 30 * DAY);
  if (start >= end || end - start > 366 * DAY) throw new ApiError(400, 'Choose an inclusive report range of 1–366 days.');
  const prior = new Date(start.getTime() - (end - start));
  return { period, unit: buckets[period], timezone: 'UTC', from: start.toISOString().slice(0, 10), to: new Date(end - DAY).toISOString().slice(0, 10),
    current: { $gte: start, $lt: end }, previous: { $gte: prior, $lt: start } };
}

function visibleWindow({ from, to, period, timezone }) {
  return { from, to, period, timezone };
}

function dateBucket(date, unit) {
  return { $dateTrunc: { date, unit, timezone: 'UTC', ...(unit === 'week' ? { startOfWeek: 'monday' } : {}) } };
}

async function datedCounts(Model, filter, unit) {
  const rows = await Model.aggregate([
    { $match: filter }, { $group: { _id: dateBucket('$createdAt', unit), count: { $sum: 1 } } }, { $sort: { _id: 1 } },
  ]);
  return rows.map(({ _id, count }) => ({ date: _id.toISOString().slice(0, 10), count }));
}

function paymentStages(filter = {}) {
  return [{ $match: { mode: 'simulated', ...filter } }, { $lookup: {
    from: Order.collection.name, localField: 'order', foreignField: '_id', as: 'demoOrder',
    pipeline: [{ $match: visibleDemoOrder }, { $project: orderFields }],
  } }, { $unwind: '$demoOrder' }];
}

function paise(revenue, refunds) {
  return { simulatedRevenuePaise: revenue.toString(), simulatedRefundsPaise: refunds.toString(), simulatedNetPaise: (revenue - refunds).toString() };
}

async function money(dateRange = {}, unit = 'day', filter = {}) {
  const match = { 'events.type': { $in: ['simulated-success', 'simulated-refund'] } };
  if (Object.keys(dateRange).length) match['events.occurredAt'] = dateRange;
  const cursor = Payment.aggregate([
    ...paymentStages(filter), { $unwind: '$events' }, { $match: match },
    { $project: { date: dateBucket('$events.occurredAt', unit), type: '$events.type', amount: '$events.amountPaise' } },
  ]).cursor();
  let revenue = 0n;
  let refunds = 0n;
  const current = new Map();
  for await (const event of cursor) {
    const date = event.date.toISOString().slice(0, 10);
    const row = current.get(date) ?? { revenue: 0n, refunds: 0n };
    const amount = BigInt(event.amount);
    if (event.type === 'simulated-success') { row.revenue += amount; revenue += amount; }
    else { row.refunds += amount; refunds += amount; }
    current.set(date, row);
  }
  const series = [...current].sort(([first], [second]) => first.localeCompare(second))
    .map(([date, row]) => ({ date, ...paise(row.revenue, row.refunds) }));
  return { mode: 'simulated', currency: 'INR', ...paise(revenue, refunds), series };
}

async function orderTotals(filter = visibleDemoOrder) {
  const rows = await counts(Order, filter, 'status');
  const statuses = { pending: 0, confirmed: 0, processing: 0, shipped: 0, delivered: 0, cancelled: 0, ...rows };
  return { statuses, total: Object.values(statuses).reduce((sum, count) => sum + count, 0), pending: statuses.pending,
    processing: statuses.confirmed + statuses.processing + statuses.shipped, completed: statuses.delivered, cancelled: statuses.cancelled };
}

async function dashboard(administrator, query) {
  const window = reportWindow(query);
  const [inventory, customers, newCustomers, categories, subcategories, brands, orders, finances, pendingReviews, openSupportTickets, unreadNotifications, recentActivities] = await Promise.all([
    inventorySummary(), counts(User, { role: 'customer' }, 'status'), User.countDocuments({ role: 'customer', createdAt: window.current }),
    Category.countDocuments({isActive:true}), Subcategory.countDocuments({isActive:true}), Brand.countDocuments({isActive:true}), orderTotals(), money(),
    Review.countDocuments({ moderationStatus: 'pending', withdrawnAt: null }), SupportTicket.countDocuments({ status: 'open' }),
    Notification.countDocuments({ ...administratorNotifications(administrator), readAt: null }),
    AuditLog.find().select('administrator action targetType targetId operationId outcome createdAt').sort({ createdAt: -1, _id: -1 }).limit(10).lean(),
  ]);
  const { series, ...simulatedFinances } = finances;
  return {
    range: visibleWindow(window),
    products: { total: inventory.totalProducts, active: inventory.activeProducts, inactive: inventory.totalProducts - inventory.activeProducts },
    customers: { total: Object.values(customers).reduce((sum, count) => sum + count, 0), active: customers.active ?? 0, blocked: customers.blocked ?? 0, deactivated: customers.deactivated ?? 0, newRegistrations: newCustomers },
    catalog: { categories, subcategories, brands },
    inventory: { availableUnits: inventory.totalAvailableUnits, reservedUnits: inventory.totalReservedUnits,
      lowStockProducts: inventory.lowStockProducts, outOfStockProducts: inventory.outOfStockProducts, byCategory: inventory.categoryDistribution },
    orders: { mode: 'simulated', ...orders }, simulatedFinances, pendingReviews, openSupportTickets, unreadNotifications, recentActivities,
  };
}

async function productReport(window) {
  const within = dated({}, window.current);
  const [byCategory, byCollection, mostReviewed, recentlyViewed] = await Promise.all([
    Product.aggregate([{ $match: { archivedAt: null } }, { $group: { _id: '$category', count: { $sum: 1 } } }, { $lookup: {
      from: Category.collection.name, localField: '_id', foreignField: '_id', as: 'category',
    } }, { $project: { categoryId: '$_id', name: { $first: '$category.name' }, count: 1, _id: 0 } }, { $sort: { name: 1, categoryId: 1 } }]),
    counts(Product, { archivedAt: null }, 'originCollection'),
    Review.aggregate([{ $match: { ...within, moderationStatus: 'published', withdrawnAt: null } },
      { $group: { _id: '$product', count: { $sum: 1 } } }, ...rankedProducts()]),
    User.aggregate([{ $match: { role: 'customer' } }, { $unwind: '$recentlyViewed' },
      { $group: { _id: '$recentlyViewed', count: { $sum: 1 } } }, ...rankedProducts()]),
  ]);
  return { byCategory, byCollection: { indian: 0, international: 0, ...byCollection }, mostReviewed, recentlyViewed };
}

function rankedProducts() {
  return [{ $sort: { count: -1, _id: 1 } }, { $lookup: {
    from: Product.collection.name, localField: '_id', foreignField: '_id', as: 'product',
  } }, { $unwind: '$product' }, { $limit: 10 }, { $project: { _id: 1, name: '$product.name', sku: '$product.sku', count: 1 } }];
}

async function stockReport(window) {
  const [summary, trends] = await Promise.all([
    inventorySummary(), InventoryLog.aggregate([
      { $match: { createdAt: window.current } }, { $group: {
        _id: dateBucket('$createdAt', window.unit),
        outOfStock: { $sum: { $cond: [{ $and: [{ $gt: ['$previousStock', 0] }, { $eq: ['$updatedStock', 0] }] }, 1, 0] } },
        lowStock: { $sum: { $cond: [{ $and: [
          { $isNumber: '$lowStockThreshold' }, { $gt: ['$updatedStock', 0] }, { $lte: ['$updatedStock', '$lowStockThreshold'] },
          { $or: [{ $eq: ['$previousStock', 0] }, { $gt: ['$previousStock', '$lowStockThreshold'] }] },
        ] }, 1, 0] } },
      } }, { $sort: { _id: 1 } },
    ]),
  ]);
  const { recentAdjustments, recentPriceChanges, ...snapshot } = summary;
  return { ...snapshot, stockTransitions: trends.map(({ _id, ...row }) => ({ date: _id.toISOString().slice(0, 10), ...row })) };
}

async function customers(window) {
  const filter = { role: 'customer' };
  const [series, previous] = await Promise.all([datedCounts(User, { ...filter, createdAt: window.current }, window.unit), User.countDocuments({ ...filter, createdAt: window.previous })]);
  return { registrations: series.reduce((sum, row) => sum + row.count, 0), previousRegistrations: previous, series };
}

async function orders(window) {
  const filter = { ...visibleDemoOrder, createdAt: window.current };
  const [totals, series, previous] = await Promise.all([
    orderTotals(filter), datedCounts(Order, filter, window.unit), Order.countDocuments({ ...visibleDemoOrder, createdAt: window.previous }),
  ]);
  return { mode: 'simulated', ...totals, previousOrders: previous, series };
}

async function revenue(window) {
  const [current, previous] = await Promise.all([money(window.current, window.unit), money(window.previous, window.unit)]);
  const { series, ...comparison } = previous;
  return { ...current, previous: comparison };
}

async function report(type, query) {
  const window = reportWindow(query);
  const reports = { products: productReport, inventory: stockReport, customers, orders, revenue };
  if (type !== 'overview') return { type, range: visibleWindow(window), ...await reports[type](window) };
  const entries = await Promise.all([customers(window), orders(window), revenue(window)]);
  return { type, range: visibleWindow(window), customers: entries[0], orders: entries[1], revenue: entries[2] };
}

module.exports = { dashboard, report, orderTotals, paymentStages, money };
