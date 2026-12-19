const mongoose = require('mongoose');
const { loadEnvironment, mongoOptions, isLocalMongo } = require('../config/environment');
const { seedAdministrator } = require('./adminSeeder');
const { seedCategories } = require('./categorySeeder');
const { seedBrands } = require('./brandSeeder');
const { seedProducts } = require('./productSeeder');
const { seedBanners } = require('./bannerSeeder');
const { seedRegulations } = require('./regulationSeeder');
const { ensureIndexes } = require('../../database/indexes');

async function seedAdmin() {
  return { users: Number(await seedAdministrator()) };
}

// Original regression fixtures can only be seeded into the isolated test database.
async function seedAll() {
  if (mongoose.connection.name !== 'winestore_test_db') throw new Error('Use the local catalog commands.');
  await ensureIndexes();
  return {
    ...await seedAdmin(),
    ...await seedCategories(require('../data/legacy/categories.json')),
    ...await seedBrands(require('../data/legacy/brands.json')),
    ...await seedProducts(),
    ...await seedBanners(),
    ...await seedRegulations(),
  };
}

async function run(target) {
  if (['categories','brands','images','products','all'].includes(target)) {
    return require('./catalog').run(target);
  }
  const seed = new Map([
    ['admin', seedAdmin],
    ['banners', seedBanners], ['regulations', seedRegulations],
  ]).get(target);
  if (!seed) throw new Error(`Unknown seed target: ${target}`);

  const database = loadEnvironment();
  const production = process.env.NODE_ENV === 'production';
  if (!isLocalMongo(database.uri) && (!production || target !== 'admin')) {
    throw new Error('Use the catalog migration command for remote seed data and seed:admin for the separate production administrator.');
  }
  try {
    await mongoose.connect(database.uri, mongoOptions(database, { cloud: production }));
    console.info(`Inserted records in ${mongoose.connection.name}:`, await seed());
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  run(process.argv[2] ?? 'admin').catch((error) => {
    const message = /^(Mongo|MongooseServerSelection)/.test(error.name)
      ? `MongoDB error (${error.codeName ?? error.name}). Check the connection and database indexes.`
      : error.message;
    console.error('Database seed failed:', message);
    process.exitCode = 1;
  });
}

module.exports = { seedAll };
