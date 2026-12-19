const Product = require('../models/Product');
const Brand = require('../models/Brand');
const Inventory = require('../models/Inventory');
const Settings = require('../models/Settings');
const AuditLog = require('../models/AuditLog');
const ApiError = require('../utils/apiError');
const generateSKU = require('../utils/generateSKU');
const { slugFromName } = require('../validators/catalogFields');
const { PRODUCT_IMAGE_LIMIT, PRODUCT_PLACEHOLDER } = require('../utils/constants');
const { saveImages, removeImages, storePackaging, loadImage, localFilename } = require('./imageService');
const { findProduct, searchProducts } = require('./searchService');
const withSubcategoryWrite = require('./subcategoryLock');
const { executeChange } = require('./managementOperationService');
const { paginated } = require('../utils/pagination');

async function getProduct(id, admin = false) {
  const product = await findProduct(id, { admin });
  if (!product) throw new ApiError(404, 'Product not found.');
  return product;
}

async function relatedProducts(id, query) {
  const product = await getProduct(id);
  return searchProducts({ ...query, category: product.category._id }, { exclude: id });
}

async function productDocument(id) {
  const product = await Product.findById(id);
  if (!product) throw new ApiError(404, 'Product not found.');
  return product;
}

async function initializeInventory(productId) {
  await Inventory.init();
  if (await Inventory.exists({ product: productId })) return;
  try {
    const settings = await Settings.findOne({ key: 'store' }).select('lowStock.defaultThreshold').lean();
    await Inventory.create({ product: productId, lowStockThreshold: settings?.lowStock?.defaultThreshold ?? 5 });
  } catch (error) {
    if (error.code !== 11000 || !await Inventory.exists({ product: productId })) throw error;
  }
}

async function prepareImages(current, retained, files, reviewed) {
  const keep = retained ?? (files.length ? current.filter((path) => path !== PRODUCT_PLACEHOLDER) : current);
  if (keep.some((path) => path !== PRODUCT_PLACEHOLDER && !current.includes(path))) {
    throw new ApiError(400, 'Retain existing product images or use the default product placeholder.');
  }
  if (keep.length + files.length > PRODUCT_IMAGE_LIMIT) throw new ApiError(400, 'A product can have up to five images.');
  if (reviewed && process.env.IMAGE_STORAGE !== 'cloudinary') {
    const {category,subcategory,slug,volumeMl}=reviewed;
    const parent=await require('../models/Category').findById(category).select('slug').lean();
    const child=await require('../models/Subcategory').findOne({_id:subcategory,category}).select('slug').lean();
    if (!parent || !child) throw new ApiError(400,'Choose a valid category and matching subcategory.');
    const paths=[];
    const store=async input=>{
      const name=slug.endsWith('-'+volumeMl+'ml') ? slug.slice(0,-String(volumeMl).length-3) : slug;
      const photo=await storePackaging(input,parent.slug,child.slug,name,volumeMl);
      paths.push(photo.path);
    };
    for (const path of keep) {
      if (path===PRODUCT_PLACEHOLDER) continue;
      const filename=localFilename(path,'products');
      if (filename && !filename.includes('/')) await store(await loadImage(path,'products'));
      else paths.push(path);
    }
    for (const file of files) await store(file);
    return {paths,uploaded:paths.filter(path=>!current.includes(path))};
  }
  const uploaded = await saveImages(files);
  const paths = [...keep.filter(path => !uploaded.length || path !== PRODUCT_PLACEHOLDER), ...uploaded];
  return { paths: paths.length ? paths : [PRODUCT_PLACEHOLDER], uploaded };
}

async function saveProduct(product, uploaded) {
  try {
    await withSubcategoryWrite(product.subcategory, async (session, assertHeld) => {
      await assertHeld?.();
      return product.save({ session });
    });
  } catch (error) {
    if (uploaded.length) {
      try {
        // Keep files if the persistence outcome is uncertain or a write actually committed.
        if (!await Product.exists({ images: { $in: uploaded } })) await removeImages(uploaded);
      } catch (cleanupError) {
        console.error('Product image cleanup failed:', cleanupError.name);
      }
    }
    throw error;
  }
}

function checkOrigin(input, country) {
  if (input.originCollection && (!country || input.originCollection !== (country === 'IN' ? 'indian' : 'international'))) {
    throw new ApiError(400, 'Choose the collection matching the manufacturing country.');
  }
}

function checkPublication(publish, verified, images, country, omitPhoto = false) {
  if (publish && !country) {
    throw new ApiError(400, 'A country of origin is required to publish.');
  }
  if (publish && images && !omitPhoto && !verified) {
    throw new ApiError(400, 'Verify the packaging photograph before publishing product images.');
  }
}

async function createProduct(input, files, audit) {
  await Product.init();
  const { images, imageVerified, isPublished = false, ...fields } = input;
  checkOrigin(fields, fields.countryOfOrigin);
  checkPublication(isPublished, imageVerified, files.length, fields.countryOfOrigin);
  let slug = fields.slug;
  if (!slug) {
    const brand = await Brand.findById(fields.brand).select('slug').lean();
    if (!brand) throw new ApiError(400, 'Invalid brand reference.');
    slug = `${slugFromName(fields.name, 60)}-${brand.slug.slice(0, 28).replace(/-$/, '')}-${fields.volumeMl}ml`;
  }
  const prepared = await prepareImages([], images, files, imageVerified && {...fields,slug});
  const product = new Product({ ...fields, slug, sku: fields.sku ?? generateSKU(slug), images: prepared.paths, imageStatus: imageVerified ? 'verified' : 'pending', isPublished: false });
  await saveProduct(product, prepared.uploaded);

  try {
    await initializeInventory(product._id);
    if (isPublished) {
      product.isPublished = true;
      await product.save();
    }
  } catch (error) {
    await audit(product._id, 'failure');
    console.error('Product staging could not finish:', error.name);
    throw new ApiError(503, 'Product saved as a draft. Retry publication from the administrator catalog.');
  }
  await audit(product._id);
  return getProduct(product._id, true);
}

async function updateProduct(id, input, files, audit) {
  const product = await productDocument(id);
  const { images, imageVerified, ...fields } = input;
  const country = fields.countryOfOrigin ?? product.countryOfOrigin;
  checkOrigin(fields, country);
  const kept = (images ?? product.images).filter(path => path !== PRODUCT_PLACEHOLDER);
  const identityChanged = ['name', 'volumeMl', 'brand'].some(key => fields[key] !== undefined && String(fields[key]) !== String(product[key]));
  const verified = imageVerified ?? (!files.length && !identityChanged && product.imageStatus === 'verified' && kept.length > 0);
  const omitPhoto = product.catalogSource === 'demo' && !kept.length && !files.length && !verified;
  checkPublication(fields.isPublished ?? product.isPublished, verified, kept.length + files.length, country, omitPhoto);
  if (fields.isPublished === true) await initializeInventory(product._id);
  const previous = [...product.images];
  const prepared = omitPhoto ? { paths: [], uploaded: [] } : await prepareImages(previous, images, files, verified && {
    category: fields.category ?? product.category, subcategory: fields.subcategory ?? product.subcategory,
    volumeMl: fields.volumeMl ?? product.volumeMl, slug: product.slug,
  });
  product.set({ ...fields, images: prepared.paths, imageStatus: verified ? 'verified' : omitPhoto ? 'omitted' : 'pending' });
  if (!verified) product.imageHashes = undefined;
  await saveProduct(product, prepared.uploaded);
  const removed = previous.filter((path) => !prepared.paths.includes(path));
  await removeImages(removed).catch((error) => console.error('Could not remove replaced product images:', error.name));
  await audit(product._id);
  return getProduct(product._id, true);
}

async function setActive(id, isActive, audit) {
  return updateProduct(id, { isActive }, [], audit);
}

function planPrice(current, { pricePaise }) {
  if (!Number.isSafeInteger(pricePaise) || pricePaise < 0) throw new ApiError(400, 'Price must be a non-negative safe integer in paise.');
  const previousValue = current.pricePaise;
  if (pricePaise === previousValue) throw new ApiError(409, 'The product already has that price.');
  return { previousValue, updatedValue: pricePaise, changes: { pricePaise } };
}

function changePrice(product, input, operation) {
  return executeChange({
    ...operation, Model: Product, selector: { _id: product._id }, product, input, action: 'product.price',
    adjust: (current) => planPrice(current, input),
  });
}

async function productIdentity(id) {
  const product = await Product.findById(id).select('sku').lean();
  if (!product) throw new ApiError(404, 'Product not found.');
  return product;
}

async function priceHistory(pagination, productId) {
  const filter = { action: 'product.price', outcome: 'success' };
  if (productId) filter.targetId = productId;
  const [logs, total] = await Promise.all([
    AuditLog.find(filter).select('operationId batchOperationId administrator targetId before after reason createdAt')
      .sort({ createdAt: -1, _id: -1 }).skip(pagination.skip).limit(pagination.limit).lean(),
    AuditLog.countDocuments(filter),
  ]);
  const items = logs.map(({ operationId, batchOperationId, administrator, targetId, before, after, reason, createdAt }) => ({
    operationId, batchOperationId, administrator, product: targetId,
    previousPricePaise: before, newPricePaise: after, reason, createdAt,
  }));
  return paginated(items, pagination, total);
}

module.exports = {
  getProduct, relatedProducts, createProduct, updateProduct, setActive, planPrice, changePrice, productIdentity, priceHistory,
};
