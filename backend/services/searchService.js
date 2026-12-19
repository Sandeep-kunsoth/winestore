const Product = require('../models/Product');
const Category = require('../models/Category');
const Subcategory = require('../models/Subcategory');
const Brand = require('../models/Brand');
const Inventory = require('../models/Inventory');
const Review = require('../models/Review');
const { PRODUCT_SORTS, PRODUCT_PLACEHOLDER } = require('../utils/constants');
const { paginated } = require('../utils/pagination');

const taxonomy = { category: Category, subcategory: Subcategory, brand: Brand };
const available = { $ifNull: ['$inventory.availableStock', 0] };
// Only existing pre-schema demo records retain their old visibility until archival.
const legacySKUs = require('../seeders/productSeeder').legacyProducts.map(row => row.sku);
const published = { $or: [
  { $and: [{ $eq: ['$isPublished', true] }, { $eq: ['$imageStatus', 'verified'] }] },
  { $and: [{ $eq: ['$isPublished', true] }, { $eq: ['$images', []] }] },
  { $and: [{ $eq: ['$isPublished', true] }, { $eq: ['$images', [PRODUCT_PLACEHOLDER]] }] },
  { $and: [{ $eq: [{ $type: '$isPublished' }, 'missing'] }, { $in: ['$sku', legacySKUs] }] },
] };

async function catalogStages(query = {}, { admin = false, id, ids, exclude, featured = false, collection } = {}) {
  const initial = {};
  const joined = {};
  // Preserve direct admin lookups for historical records, outside the working catalog.
  if (!admin || !id) initial.archivedAt = null;
  if (id) initial._id = id;
  if (ids) initial._id = { $in: ids };
  if (exclude) initial._id = { $ne: exclude };
  if (!admin) initial.isActive = true;
  if (admin && query.isActive !== undefined) initial.isActive = query.isActive;
  if (!admin || query.isPublished === true) {
    initial.$or = [
      { isPublished: true, imageStatus: 'verified', 'images.0': { $exists: true } },
      { isPublished: true, images: { $size: 0 } },
      { isPublished: true, images: [PRODUCT_PLACEHOLDER] },
      { isPublished: { $exists: false }, imageStatus: { $exists: false }, sku: { $in: legacySKUs } },
    ];
  } else if (query.isPublished === false) initial.isPublished = false;
  if (featured) initial.isFeatured = true;

  const origin = collection ?? query.collection;
  if (origin) initial.originCollection = origin;
  for (const field of ['countryOfOrigin', 'volumeMl', 'classification']) {
    if (query[field] !== undefined) initial[field] = query[field];
  }
  const price = {};
  if (query.minPricePaise !== undefined) price.$gte = query.minPricePaise;
  if (query.maxPricePaise !== undefined) price.$lte = query.maxPricePaise;
  if (Object.keys(price).length) initial.pricePaise = price;

  await Promise.all(Object.entries(taxonomy).map(async ([field, Model]) => {
    const value = query[field];
    if (value === undefined) return;
    if (typeof value !== 'string') initial[field] = value;
    else {
      const matches = await Model.find({ slug: value }).select('_id').lean();
      initial[field] = { $in: matches.map(({ _id }) => _id) };
    }
  }));

  const stages = [{ $match: initial }];
  for (const [field, Model] of Object.entries(taxonomy)) {
    stages.push(
      { $lookup: { from: Model.collection.name, localField: field, foreignField: '_id', as: field } },
      { $unwind: { path: `$${field}`, preserveNullAndEmptyArrays: admin } },
    );
    if (!admin) joined[`${field}.isActive`] = true;
  }
  stages.push(
    { $lookup: { from: Inventory.collection.name, localField: '_id', foreignField: 'product', as: 'inventory' } },
    { $unwind: { path: '$inventory', preserveNullAndEmptyArrays: admin } },
  );
  const expressions = [];
  if (!admin) expressions.push({ $eq: ['$category._id', '$subcategory.category'] });
  if (query.inStock !== undefined) expressions.push({ [query.inStock ? '$gt' : '$lte']: [available, 0] });
  if (expressions.length) joined.$expr = { $and: expressions };
  if (query.q) {
    const literal = new RegExp(query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    joined.$or = ['name', 'sku', 'description', 'brand.name', 'category.name', 'subcategory.name']
      .map((path) => ({ [path]: literal }));
  }
  if (Object.keys(joined).length) stages.push({ $match: joined });
  return stages;
}

function ratingStages() {
  const visible = { $and: [{ $eq: ['$moderationStatus', 'published'] }, { $eq: [{ $ifNull: ['$withdrawnAt', null] }, null] }] };
  return [
    { $lookup: {
      from: Review.collection.name, localField: '_id', foreignField: 'product', as: 'reviewStats',
      pipeline: [{ $group: {
        _id: null,
        average: { $avg: { $cond: [visible, '$rating', null] } },
        count: { $sum: { $cond: [visible, 1, 0] } },
      } }],
    } },
    { $set: {
      averageRating: { $cond: [{ $gt: [{ $size: '$reviewStats' }, 0] }, { $ifNull: [{ $first: '$reviewStats.average' }, 0] }, '$averageRating'] },
      reviewCount: { $ifNull: [{ $first: '$reviewStats.count' }, '$reviewCount'] },
    } },
  ];
}

function outputFields(admin) {
  const stock = {
    availableStock: available, inStock: { $gt: [available, 0] },
    status: Inventory.stockStatusExpression(available, '$inventory.lowStockThreshold'),
  };
  if (admin) {
    stock.initialized = { $ne: [{ $type: '$inventory._id' }, 'missing'] };
    stock.reservedStock = { $ifNull: ['$inventory.reservedStock', 0] };
    stock.lowStockThreshold = '$inventory.lowStockThreshold';
  }
  return {
    name: 1, sku: 1, slug: 1, countryOfOrigin: 1, stateOfOrigin: 1, originCollection: 1, volumeMl: 1,
    imageStatus: 1, alcoholPercentage: 1, classification: 1, description: 1, images: 1, pricePaise: 1, averageRating: 1,
    reviewCount: 1, isFeatured: 1, isActive: 1, isPublished: published, createdAt: 1, updatedAt: 1, stock,
    'brand._id': 1, 'brand.name': 1, 'brand.slug': 1, 'brand.logo': 1, 'brand.countryOfOrigin': 1,
    'category._id': 1, 'category.name': 1, 'category.slug': 1,
    'subcategory._id': 1, 'subcategory.name': 1, 'subcategory.slug': 1,
  };
}

async function searchProducts(query, options = {}) {
  const stages = await catalogStages(query, options);
  const { pagination, sort } = query;
  const ratesBeforePaging = query.minRating !== undefined || (!options.relevance && sort === 'rating');
  if (ratesBeforePaging) stages.push(...ratingStages());
  if (query.minRating !== undefined) stages.push({ $match: { averageRating: { $gte: query.minRating } } });
  const order = options.relevance
    ? [{ $set: { relevanceOrder: { $indexOfArray: [options.ids, '$_id'] } } }, { $sort: { relevanceOrder: 1 } }]
    : [{ $sort: PRODUCT_SORTS[sort] }];
  const aggregate = Product.aggregate([...stages, { $facet: {
    items: [...order, { $skip: pagination.skip }, { $limit: pagination.limit },
      ...(ratesBeforePaging ? [] : ratingStages()), { $project: outputFields(options.admin) }],
    count: [{ $count: 'total' }],
  } }]);
  if (sort.startsWith('name-')) aggregate.collation({ locale: 'en', strength: 2 });
  const [result] = await aggregate;
  return paginated(result.items, pagination, result.count[0]?.total ?? 0);
}

async function findProduct(id, { admin = false } = {}) {
  const stages = await catalogStages({}, { id, admin });
  const [item] = await Product.aggregate([...stages, ...ratingStages(), { $project: outputFields(admin) }]);
  return item;
}

async function findCatalogProducts(ids) {
  if (!ids.length) return new Map();
  const stages = await catalogStages({}, { ids });
  const items = await Product.aggregate([...stages, ...ratingStages(), { $project: outputFields(false) }]);
  return new Map(items.map((item) => [String(item._id), item]));
}

async function productCounts(field, admin) {
  const stages = admin ? [{ $match: { archivedAt: null } }] : await catalogStages();
  const key = admin ? `$${field}` : `$${field}._id`;
  const totals = await Product.aggregate([...stages, { $group: { _id: key, count: { $sum: 1 } } }]);
  return new Map(totals.map(({ _id, count }) => [String(_id), count]));
}

async function catalogForIndex() {
  const stages = await catalogStages();
  return Product.aggregate([...stages, { $sort: { _id: 1 } }, { $limit: 5000 }, { $project: {
    _id: 0, id: { $toString: '$_id' }, sku: 1, name: 1, description: 1, countryOfOrigin: 1,
    classification: 1, brand: '$brand.name', category: '$category.name', subcategory: '$subcategory.name',
  } }]);
}

module.exports = { searchProducts, findProduct, findCatalogProducts, productCounts, catalogForIndex };
