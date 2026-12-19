const banners = require('../data/banners.json');
const Banner = require('../models/Banner');
const insertMissing = require('./insertMissing');

async function seedBanners() {
  await Banner.init();
  let inserted = 0;
  for (const { slug, ...fields } of banners) {
    if ((await insertMissing(Banner, { slug }, fields)).created) inserted++;
  }
  return { banners: inserted };
}

module.exports = { seedBanners };
