const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { mkdir, readFile, writeFile } = require('node:fs/promises');
const { resolve } = require('node:path');
const { mongo } = require('../backend/node_modules/mongoose');
const { isLocalMongo, mongoOptions, loadEnvironment } = require('../backend/config/environment');

const { MongoClient, BSON: { EJSON } } = mongo;
const sourceName = 'winestore_db';
const tables = {
  categories: [['slug']], subcategories: [['category', 'slug']], brands: [['slug']],
  products: [['sku'], ['slug']], inventories: [['product']], banners: [['slug']],
  settings: [['key']], stateregulations: [['state']],
};
const names = Object.keys(tables);
const catalogModels = {
  categories: require('../backend/models/Category'), subcategories: require('../backend/models/Subcategory'),
  brands: require('../backend/models/Brand'), products: require('../backend/models/Product'),
  inventories: require('../backend/models/Inventory'), banners: require('../backend/models/Banner'),
  settings: require('../backend/models/Settings'), stateregulations: require('../backend/models/StateRegulation'),
};
const indexOptions = ['name', 'unique', 'sparse', 'partialFilterExpression', 'expireAfterSeconds',
  'collation', 'weights', 'default_language', 'language_override', 'wildcardProjection', 'hidden',
  'textIndexVersion', '2dsphereIndexVersion', 'bits', 'min', 'max'];

function stable(value) {
  return JSON.stringify(EJSON.serialize(value, { relaxed: false }), (_key, current) =>
    current && typeof current === 'object' && !Array.isArray(current)
      ? Object.fromEntries(Object.entries(current).sort(([a], [b]) => a.localeCompare(b)))
      : current);
}

function indexSpec(raw) {
  const key = raw.key._fts ? {
    ...Object.fromEntries(Object.entries(raw.key).slice(0, Object.keys(raw.key).indexOf('_fts'))),
    ...Object.fromEntries(Object.keys(raw.weights).map(field => [field, 'text'])),
    ...Object.fromEntries(Object.entries(raw.key).slice(Object.keys(raw.key).indexOf('_ftsx') + 1)),
  } : raw.key;
  const options = Object.fromEntries(indexOptions.filter(keyName => raw[keyName] !== undefined)
    .map(keyName => [keyName, raw[keyName]]));
  if (options.collation) {
    const { version, ...collation } = options.collation;
    options.collation = collation;
  }
  // Index key order matters for compound indexes, so keep it separate from canonical option comparison.
  return { key: Object.entries(key), options };
}

async function readTable(db, name) {
  const collection = db.collection(name);
  const docs = await collection.find().sort({ _id: 1 }).toArray();
  const indexes = await collection.indexes().catch(error => {
    if (error.codeName === 'NamespaceNotFound') return [];
    throw error;
  });
  return { docs, indexes: indexes.filter(index => index.name !== '_id_').map(indexSpec) };
}

async function readCatalog(db) {
  return Object.fromEntries(await Promise.all(names.map(async name => [name, await readTable(db, name)])));
}

function sanitize(source) {
  if (source.products.docs.some(row => row.pendingChange) ||
      source.inventories.docs.some(row => row.pendingChange || row.reservedStock !== 0)) {
    throw new Error('Settle pending stock operations and simulated reservations before taking the catalog snapshot.');
  }
  const approved = Object.fromEntries(names.map(name => [name, {
    ...source[name], docs: source[name].docs.map(row => {
      const allowed = new Set(Object.keys(catalogModels[name].schema.paths).map(field => field.split('.')[0]));
      return Object.fromEntries(Object.entries(row).filter(([field]) => allowed.has(field)));
    }),
  }]));
  return {
    ...approved,
    settings: { ...approved.settings, docs: approved.settings.docs.map(({ updatedBy, ...row }) => ({
      ...row, featureFlags: { ...row.featureFlags, checkoutSimulationEnabled: false },
    })) },
    stateregulations: { ...approved.stateregulations, docs: approved.stateregulations.docs.map(({ verifiedBy, ...row }) => ({
      ...row, verified: false, verifiedAt: null,
    })) },
  };
}

const integer = value => Number.isSafeInteger(value) && value >= 0;

function validateCatalog(source) {
  assert.deepEqual(Object.keys(source).sort(), [...names].sort(), 'Snapshot tables must match the catalog allowlist.');
  const lookups = Object.fromEntries(names.map(name => [
    name, new Map(source[name].docs.map(row => [String(row._id), row])),
  ]));
  for (const name of names) {
    if (lookups[name].size !== source[name].docs.length || source[name].docs.some(row => row._id?._bsontype !== 'ObjectId')) {
      throw new Error('Invalid identifiers in ' + name + '.');
    }
    const duplicates = tables[name].some(fields => {
      if (source[name].docs.some(row => fields.some(field => !row[field]))) throw new Error('Missing catalog key in ' + name + '.');
      const values = source[name].docs.map(row => stable(fields.map(field => row[field] ?? null)));
      return new Set(values).size !== values.length;
    });
    if (duplicates) throw new Error('Duplicate catalog keys in ' + name + '.');
  }

  for (const row of source.subcategories.docs) {
    if (!lookups.categories.has(String(row.category))) throw new Error('Subcategory parent reference is missing.');
  }
  for (const row of source.products.docs) {
    const subcategory = lookups.subcategories.get(String(row.subcategory));
    if (!lookups.brands.has(String(row.brand)) || !lookups.categories.has(String(row.category)) ||
        !subcategory || String(subcategory.category) !== String(row.category)) throw new Error('Product taxonomy reference is invalid.');
    if (!integer(row.pricePaise)) throw new Error('Product price is not an exact non-negative integer in paise.');
  }
  const inventories = new Set();
  for (const row of source.inventories.docs) {
    if (!lookups.products.has(String(row.product)) || ![row.availableStock, row.reservedStock, row.lowStockThreshold].every(integer)) {
      throw new Error('Inventory reference or stock quantity is invalid.');
    }
    inventories.add(String(row.product));
  }
  if (source.products.docs.some(row => row.isPublished !== false && !inventories.has(String(row._id)))) {
    throw new Error('Published product is missing its inventory record.');
  }
}

function planMigration(source, target) {
  validateCatalog(source);
  const changes = Object.fromEntries(names.map(name => {
    const existing = target?.[name].docs ?? [];
    const byName = new Map((target?.[name].indexes ?? []).map(index => [index.options.name, index]));
    const indexConflicts = source[name].indexes.filter(index => {
      const current = byName.get(index.options.name);
      return current && stable(current) !== stable(index);
    }).length;
    const ids = new Map(existing.map(row => [String(row._id), row]));
    const keys = tables[name].map(fields => {
      const keyOf = row => stable(fields.map(field => row[field] ?? null));
      return { keyOf, entries: new Map(existing.map(row => [keyOf(row), String(row._id)])) };
    });
    const incoming = source[name].docs;
    const missing = [];
    let conflicts = 0;
    for (const row of incoming) {
      const id = String(row._id);
      if (keys.some(({ keyOf, entries }) => entries.has(keyOf(row)) && entries.get(keyOf(row)) !== id)) conflicts++;
      else if (!ids.has(id)) missing.push(row);
      else if (stable(ids.get(id)) !== stable(row)) conflicts++;
    }
    return [name, { missing, conflicts, indexConflicts, source: incoming.length, destinationBefore: existing.length,
      destinationExpected: existing.length + missing.length }];
  }));
  return changes;
}

function counts(plan) {
  return Object.fromEntries(Object.entries(plan).map(([name, { missing, ...table }]) => [
    name, { ...table, inserts: missing.length },
  ]));
}

function connection(database, cloud) {
  return new MongoClient(database.uri, mongoOptions(database, { cloud }));
}

function explicitTarget(env) {
  if (!env.MIGRATION_TARGET_URI || !env.MIGRATION_TARGET_DATABASE) return null;
  const target = { uri: env.MIGRATION_TARGET_URI, dbName: env.MIGRATION_TARGET_DATABASE };
  if (env.MIGRATION_TARGET_DATABASE !== 'winestore_db') throw new Error('This catalog importer requires the exact target name winestore_db.');
  // Host, credentials and TLS are validated without making a connection.
  mongoOptions(target, { cloud: true });
  return target;
}

function snapshotContent(payload) {
  const body = EJSON.stringify(payload, { relaxed: false });
  return JSON.stringify({ sha256: createHash('sha256').update(body).digest('hex'), body });
}

async function backup(payload, directory) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const path = resolve(directory, `catalog-${stamp}-${require('node:crypto').randomUUID()}.ejson`);
  await writeFile(path, snapshotContent(payload), { mode: 0o600, flag: 'wx', flush: true });
  return path;
}

async function readBackup(path) {
  const { sha256, body } = JSON.parse(await readFile(path, 'utf8'));
  if (typeof body !== 'string' || createHash('sha256').update(body).digest('hex') !== sha256) throw new Error('Backup digest does not match.');
  const snapshot = EJSON.parse(body, { relaxed: true });
  if (snapshot.version !== 1 || !snapshot.source) throw new Error('Unsupported catalog backup.');
  validateCatalog(snapshot.source);
  return snapshot;
}

async function applyCatalog(db, source, plan) {
  if (Object.values(plan).some(table => table.conflicts || table.indexConflicts)) throw new Error('Resolve catalog records or index conflicts before applying.');
  for (const name of names) {
    const collection = db.collection(name);
    for (const index of source[name].indexes) {
      await collection.createIndex(index.key, index.options);
    }
    for (const row of plan[name].missing) {
      const { _id, ...fields } = row;
      await collection.updateOne({ _id }, { $setOnInsert: fields }, {
        upsert: true, writeConcern: { w: 'majority', j: true },
      });
    }
  }
  const after = await readCatalog(db);
  validateCatalog(after);
  const verification = planMigration(source, after);
  for (const name of names) {
    const final = verification[name];
    if (final.conflicts || final.missing.length || final.destinationBefore !== plan[name].destinationExpected) {
      throw new Error('Destination count or record verification failed for ' + name + '.');
    }
    const indexes = new Map(after[name].indexes.map(index => [index.options.name, stable(index)]));
    if (source[name].indexes.some(index => indexes.get(index.options.name) !== stable(index))) {
      throw new Error('Destination index verification failed for ' + name + '.');
    }
  }
  return Object.fromEntries(names.map(name => [name, after[name].docs.length]));
}

async function main(args = process.argv.slice(2), env = process.env) {
  loadEnvironment();
  const apply = args[0] === '--apply';
  if (args[0] && !['--apply', '--preview'].includes(args[0]) ||
      args.length > 3 || (args[1] && (args[1] !== '--from-backup' || !args[2]))) {
    throw new Error('Use --preview or --apply, optionally followed by --from-backup FILE.');
  }
  const target = explicitTarget(env);
  if ((env.MIGRATION_TARGET_URI || env.MIGRATION_TARGET_DATABASE || apply) && !target) {
    throw new Error('Set both MIGRATION_TARGET_URI and MIGRATION_TARGET_DATABASE before connecting to a target.');
  }

  const uri = env.MIGRATION_SOURCE_URI || 'mongodb://127.0.0.1:27017/winestore_db';
  if (!isLocalMongo(uri)) throw new Error('The catalog migration source must use loopback MongoDB.');
  const local = args[2] ? null : connection({ uri, dbName: sourceName }, false);
  const remote = target ? connection(target, true) : null;
  try {
    const source = sanitize(args[2] ? (await readBackup(args[2])).source : await readCatalog(local.db(sourceName)));
    validateCatalog(source);
    const previous = remote ? await readCatalog(remote.db(target.dbName)) : null;
    const plan = planMigration(source, previous);
    console.table(counts(plan));
    if (!apply) {
      console.info(remote ? 'Destination preview complete.' : 'Local catalog preview complete. Destination comparison is pending configuration.');
      if (Object.values(plan).some(table => table.conflicts || table.indexConflicts)) process.exitCode = 1;
      return;
    }
    if (Object.values(plan).some(table => table.conflicts || table.indexConflicts)) throw new Error('Resolve catalog conflicts before applying.');
    const path = await backup({ version: 1, createdAt: new Date(), source, previous }, env.CATALOG_BACKUP_DIR || resolve(__dirname, 'backups'));
    console.info('Created restore snapshot', path);
    console.info('Verified destination counts', await applyCatalog(remote.db(target.dbName), source, plan));
  } finally {
    await Promise.all([local?.close(), remote?.close()]);
  }
}

if (require.main === module) main().catch(error => {
  console.error('Catalog migration did not complete:', error.name === 'Error' ? error.message : error.name);
  process.exitCode = 1;
});

module.exports = { names, main, readCatalog, sanitize, validateCatalog, planMigration, counts, applyCatalog, backup, readBackup, explicitTarget };

