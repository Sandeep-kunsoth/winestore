const Category = require('../models/Category');
const Subcategory = require('../models/Subcategory');
const Brand = require('../models/Brand');
const Product = require('../models/Product');
const Inventory = require('../models/Inventory');
const insertMissing = require('./insertMissing');

const legacyProducts = [
  ...require('../data/legacy/indian-wines.json'),
  ...require('../data/legacy/international-wines.json'),
  ...require('../data/legacy/beers.json'),
  ...require('../data/legacy/whisky.json'),
  ...require('../data/legacy/vodka.json'),
  ...require('../data/legacy/rum.json'),
  ...require('../data/legacy/gin.json'),
  ...require('../data/legacy/brandy.json'),
  ...require('../data/legacy/tequila.json'),
  ...require('../data/legacy/cool-drinks.json'),
  ...require('../data/legacy/non-alcoholic.json'),
];

async function seedProducts(products) {
  if (!products) {
    if (Product.db.name !== 'winestore_test_db') throw new Error('A validated catalog is required.');
    products = legacyProducts;
  }
  await Promise.all([Category.init(), Subcategory.init(), Brand.init(), Product.init(), Inventory.init()]);
  const [categories, subcategories, brands] = await Promise.all([
    Category.find().select('slug').lean(),
    Subcategory.find().select('category slug').lean(),
    Brand.find().select('slug').lean(),
  ]);
  const categoryIds = new Map(categories.map(({ slug, _id }) => [slug, _id]));
  const subcategoryIds = new Map(subcategories.map(({ category, slug, _id }) => [`${category}/${slug}`, _id]));
  const brandIds = new Map(brands.map(({ slug, _id }) => [slug, _id]));

  const fixtures = products.map(({ sku, categorySlug, subcategorySlug, brandSlug, inventory, ...fields }) => {
    const category = categoryIds.get(categorySlug);
    const subcategory = subcategoryIds.get(`${category}/${subcategorySlug}`);
    const brand = brandIds.get(brandSlug);
    if (!category || !subcategory || !brand) {
      throw new Error(`Missing catalog references for ${sku}. Run seed:categories and seed:brands first.`);
    }
    return { sku, product: { ...fields, category, subcategory, brand }, inventory: inventory ?? { availableStock: 0 } };
  });

  const inserted = { products: 0, inventories: 0 };
  for (const { sku, product, inventory } of fixtures) {
    const result = await insertMissing(Product, { sku }, product);
    if (result.created) {
      inserted.products++;
      // Reproduce pre-publication-schema records only in the isolated historical regression suite.
      if (products === legacyProducts && Product.db.name === 'winestore_test_db') {
        await Product.collection.updateOne({ _id: result.id }, { $unset: { isPublished: 1, imageStatus: 1 } });
      }
    }
    const resultInventory = await insertMissing(Inventory, { product: result.id }, {
      ...inventory,
      lastRestockedAt: inventory.availableStock > 0 ? new Date() : null,
    });
    if (resultInventory.created) inserted.inventories++;
  }
  return inserted;
}

const demoFixtures = new Map(legacyProducts.map(({ sku, slug, name }) => [sku, { slug, name }]));

function isDemoFixture(product) {
  const fixture = demoFixtures.get(product.sku);
  return Boolean(fixture && fixture.slug === product.slug && fixture.name === product.name);
}

module.exports = { seedProducts, isDemoFixture, legacyProducts };
