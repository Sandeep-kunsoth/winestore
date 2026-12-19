const Brand = require('../models/Brand');
const insertMissing = require('./insertMissing');

async function seedBrands(brands) {
  await Brand.init();
  let inserted = 0;
  for (const { slug, ...fields } of brands) {
    if ((await insertMissing(Brand, { slug }, fields)).created) inserted++;
  }
  return { brands: inserted };
}

module.exports = { seedBrands };
