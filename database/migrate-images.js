const { createHash } = require('node:crypto');
const { resolve } = require('node:path');
const { mongo: { MongoClient } } = require('../backend/node_modules/mongoose');
const { loadEnvironment, mongoOptions } = require('../backend/config/environment');
const cloudinaryClient = require('../backend/config/cloudinary');
const { localFilename, loadImage, decodeImage, checkedCloudUpload } = require('../backend/services/imageService');
const { explicitTarget, readCatalog, backup } = require('./catalog-migration');

const local = { uri: 'mongodb://127.0.0.1:27017/winestore_db', dbName: 'winestore_db' };
const modes = [
  { kind: 'products', field: 'images', access: row => row.images ?? [] },
  { kind: 'banners', field: 'imagePath', access: row => [row.imagePath] },
];
const durable = { writeConcern: { w: 'majority', j: true } };

function planImages(snapshot) {
  return modes.flatMap(mode => snapshot[mode.kind].docs.flatMap(row => {
    const media = mode.access(row).filter(path => {
      if (localFilename(path,mode.kind)) return true;
      if (typeof path === 'string' && path.startsWith('/uploads/') && path !== '/uploads/'+mode.kind+'/placeholder.svg') {
        throw new Error('Unrecognized local image reference. Review before migration.');
      }
      return false;
    });
    return media.length ? [{ ...mode, row, media }] : [];
  }));
}

async function imageInputs(plan) {
  const assets = new Map();
  let invalid = 0;
  for (const { kind, media } of plan) for (const path of media) {
    if (assets.has(path)) continue;
    try {
      const image = await decodeImage(await loadImage(path, kind));
      const sha = createHash('sha256').update(image.contents).digest('hex');
      assets.set(path, { kind, image, publicId: `winestore/${kind}/${sha}` });
    } catch {
      invalid++;
      assets.set(path, null);
    }
  }
  return { assets, invalid };
}

async function applyImages(db, plan, assets, client) {
  const queued = db.collection('imagecleanups');
  const urls = new Map();
  const uploads = new Map();
  for (const [path, asset] of assets) {
    const { kind, image, publicId } = asset;
    if (!uploads.has(publicId)) {
      await queued.updateOne({ _id: publicId }, {
        $setOnInsert: { kind, retryAt: new Date(Date.now() + 60 * 60_000) },
      }, { ...durable, upsert: true });
      uploads.set(publicId, await checkedCloudUpload(client, image, publicId, { reusable: true }));
    }
    urls.set(path, uploads.get(publicId));
  }
  let changed = 0;
  for (const { kind, row, field, access } of plan) {
    const paths = access(row).map(path => urls.get(path) ?? path);
    const values = field === 'images' ? paths : paths[0];
    const filter = { _id: row._id, [field]: row[field], __v: row.__v ?? { $exists: false } };
    const collection = db.collection(kind);
    const result = await collection.updateOne(filter, { $set: { [field]: values, updatedAt: new Date() }, $inc: { __v: 1 } }, durable);
    if (!result.matchedCount) throw new Error('An image reference changed during migration. Preview the remaining work.');
    changed += result.modifiedCount;
  }
  return { recordsUpdated: changed, assetsReady: uploads.size };
}

async function main(args = process.argv.slice(2), environment = process.env) {
  loadEnvironment();
  if (args.length > 1 || args[0] && !['--preview', '--apply'].includes(args[0])) throw new Error('Use --preview or --apply.');
  const apply = args[0] === '--apply';
  const target = explicitTarget(environment);
  if ((apply || environment.MIGRATION_TARGET_URI || environment.MIGRATION_TARGET_DATABASE) && !target) {
    throw new Error('Configure MIGRATION_TARGET_URI and MIGRATION_TARGET_DATABASE before upload.');
  }
  const provider = apply ? cloudinaryClient(environment) : null;
  const connection = target ?? local;
  const client = new MongoClient(connection.uri, mongoOptions(connection, { cloud: Boolean(target) }));
  try {
    const db = client.db(connection.dbName);
    const snapshot = await readCatalog(db);
    const plan = planImages(snapshot);
    const { assets, invalid } = await imageInputs(plan);
    console.info('Local media preview', { records: plan.length, sources: assets.size, invalid });
    if (invalid) throw new Error('Fix missing or invalid local images before changing references.');
    if (!apply) return;
    if (!plan.length) {
      console.info('The catalog has no local image references to copy.');
      return;
    }
    const path = await backup({ version: 1, createdAt: new Date(), source: snapshot, previous: null },
      environment.CATALOG_BACKUP_DIR || resolve(__dirname, 'backups'));
    console.info('Created restore snapshot', path);
    console.info('Cloud media copy complete', await applyImages(db, plan, assets, provider));
  } finally {
    await client.close();
  }
}

if (require.main === module) main().catch(error => {
  console.error('Image migration did not complete:', ['Error', 'ApiError'].includes(error.name) ? error.message : error.name);
  process.exitCode = 1;
});

module.exports = { planImages, imageInputs, applyImages };

