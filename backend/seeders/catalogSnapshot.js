const { resolve } = require('node:path');
const mongoose = require('mongoose');
const { readCatalog, validateCatalog, backup, readBackup } = require('../../database/catalog-migration');
const { isDemoFixture } = require('./productSeeder');

async function inspectCatalog(db) {
  const source = await readCatalog(db);
  validateCatalog(source);
  const legacy = source.products.docs.filter(isDemoFixture);
  const ids = legacy.map(row => row._id);
  const relationships = {};
  for (const [name, path] of Object.entries({
    orders: 'items.product', carts: 'items.product', wishlists: 'products', reviews: 'product',
    inventorylogs: 'product', inventories: 'product', users: 'recentlyViewed',
  })) {
    relationships[name] = await db.collection(name).countDocuments({ [path]: { $in: ids } });
  }
  const summary = {
    database: db.databaseName,
    counts: Object.fromEntries(Object.entries(source).map(([name, value]) => [name, value.docs.length])),
    legacyMatches: ids.length,
    toArchive: legacy.filter(row => row.isActive || row.isPublished !== false).length,
    relatedDocuments: relationships,
    unsettled: source.inventories.docs.filter(row => row.pendingChange || row.reservedStock).length +
      source.products.docs.filter(row => row.pendingChange).length,
  };
  return { source, summary };
}

async function snapshot(source) {
  const file = await backup({ version: 1, createdAt: new Date(), source }, resolve(__dirname, '../../database/backups'));
  await readBackup(file);
  return file;
}

async function localDatabase(work) {
  const { loadEnvironment, isLocalMongo, mongoOptions } = require('../config/environment');
  const settings = loadEnvironment();
  if (process.env.NODE_ENV !== 'development' || !isLocalMongo(settings.uri) || settings.dbName !== 'winestore_db') {
    throw new Error('Catalog operations require the local development winestore_db.');
  }
  // No collection or index creation during previews and backups.
  await mongoose.connect(settings.uri, { ...mongoOptions(settings), autoCreate: false, autoIndex: false });
  try {
    const db = mongoose.connection.db;
    if (db.databaseName !== settings.dbName) throw new Error('Unexpected database.');
    return await work(db);
  } finally { await mongoose.disconnect(); }
}

if (require.main === module) localDatabase(async db => {
  const { source, summary } = await inspectCatalog(db);
  console.log(summary);
  console.log('Verified backup', await snapshot(source));
}).catch(error => { console.error(error.message); process.exitCode = 1; });

module.exports = { inspectCatalog, snapshot, localDatabase };
