const hierarchy = require('../data/categories.json');
const Category = require('../models/Category');
const Subcategory = require('../models/Subcategory');
const insertMissing = require('./insertMissing');

async function seedCategories(categories = hierarchy) {
  await Promise.all([Category.init(), Subcategory.init()]);
  const inserted = { categories: 0, subcategories: 0 };
  for (const { slug, subcategories, ...fields } of categories) {
    const category = await insertMissing(Category, { slug }, fields);
    if (category.created) inserted.categories++;
    for (const { slug: subcategorySlug, ...subcategoryFields } of subcategories) {
      const subcategory = await insertMissing(Subcategory, { category: category.id, slug: subcategorySlug }, subcategoryFields);
      if (subcategory.created) inserted.subcategories++;
    }
  }
  return inserted;
}

module.exports = { seedCategories };
