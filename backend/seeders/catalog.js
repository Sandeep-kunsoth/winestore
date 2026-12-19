const { writeFile } = require('node:fs/promises');
const { resolve } = require('node:path');
const { inspectCatalog, snapshot, localDatabase } = require('./catalogSnapshot');
const { loadCatalog, writeDatasets, total, paths } = require('./catalogInput');
const { auditImages } = require('./imageSeeder');
const { seedCategories } = require('./categorySeeder');
const { seedBrands } = require('./brandSeeder');
const { seedProducts, isDemoFixture } = require('./productSeeder');
const { ensureIndexes } = require('../../database/indexes');
const { catalogForIndex } = require('../services/searchService');
const Product = require('../models/Product');
const Category = require('../models/Category');
const Subcategory = require('../models/Subcategory');
const Brand = require('../models/Brand');
const Inventory = require('../models/Inventory');
const categories = require('../data/categories.json');
const approvals = require('../data/product-images.json');

const report = (name,value) => writeFile(resolve(__dirname,'../../documentation',name), JSON.stringify(value,null,2)+'\n');
const identity = item => [item.sku,item.name,item.slug,item.volumeMl].join('|');

function preview(source, incoming) {
  const existing = new Map(source.products.docs.map(row=>[row.sku,row]));
  const slugs = new Map(source.products.docs.map(row=>[row.slug,row]));
  const conflicts = [];
  const pendingOrigins = [];
  const counts = Object.fromEntries([...paths.keys()].map(key=>[key,0]));
  let inserted=0, indian=0, international=0;
  for (const row of incoming.products) {
    const found = existing.get(row.sku) ?? slugs.get(row.slug);
    if (!found) inserted++;
    else if (found.catalogSource !== row.catalogSource || identity(found) !== identity(row)) conflicts.push(row.sku);
    counts[row.categorySlug+'/'+row.subcategorySlug]++;
    if (!row.originCollection) pendingOrigins.push({sku:row.sku,name:row.name,volumeMl:row.volumeMl});
    else if (row.originCollection==='indian') indian++;
    else international++;
  }
  return { source:incoming.catalogSource, required:total, received:incoming.products.length, inserted, existing:incoming.products.length-inserted,
    conflicts, indian, international, pendingOrigins, brands:incoming.brands.length, counts };
}

// Update only labels retained from the previous fixture set. Preserve editor changes.
async function refreshLabels() {
  const previous = require('../data/legacy/categories.json');
  for (const {slug,name,navLabel,icon,displayOrder,subcategories} of categories) {
    const old = previous.find(item=>item.slug===slug);
    if (!old) continue;
    const parent = await Category.findOne({slug});
    if (parent.name === old.name) {
      parent.set({name,navLabel,icon,displayOrder});
      if (parent.isModified()) await parent.save();
    }
    for (const child of subcategories) {
      const original = old.subcategories.find(item=>item.slug===child.slug);
      if (!original) continue;
      const row = await Subcategory.findOne({category:parent._id,slug:child.slug});
      if (row.name===original.name) {
        row.set(child);
        if (row.isModified()) await row.save();
      }
    }
  }
}

async function archiveOld(source, incoming) {
  const keepSource = incoming?.catalogSource;
  const keepBrands = new Set((incoming?.brands ?? []).map(row => row.slug));
  let archived = 0;
  const candidates = source.products.docs.filter(row => keepSource ? row.catalogSource !== keepSource : isDemoFixture(row));
  for (const old of candidates) {
    const row = await Product.findById(old._id).select('+pendingChange');
    if (!row || (keepSource ? row.catalogSource === keepSource : !isDemoFixture(row)) || row.pendingChange || old.__v !== row.__v) {
      throw new Error('Catalog changed during replacement. Review and retry.');
    }
    if (!row.isActive && row.isPublished===false) continue;
    row.set({isActive:false,isPublished:false,archivedAt:new Date()});
    await row.save();
    archived++;
  }
  // Preserve every old identifier and all inventory, including stock history.
  const previous = require('../data/legacy/categories.json');
  async function retire(Model, match, key) {
    const row = await Model.findOne({...match,isActive:true});
    if (row && !await Product.exists({ [key]:row._id, archivedAt: null })) {
      row.isActive=false;
      await row.save();
    }
  }
  for (const {slug,name} of require('../data/legacy/brands.json')) await retire(Brand,{slug,name},'brand');
  if (keepSource && keepBrands.size) {
    for (const brand of await Brand.find({ isActive: true }).select('slug').lean()) {
      if (!keepBrands.has(brand.slug) && !await Product.exists({ brand: brand._id, archivedAt: null })) {
        await Brand.updateOne({ _id: brand._id }, { $set: { isActive: false } });
      }
    }
  }
  for (const {slug,name,subcategories} of previous) {
    const category = await Category.findOne({slug});
    if (!category) continue;
    for (const child of subcategories) {
      if (!paths.has(slug+'/'+child.slug)) await retire(Subcategory,{...child,category:category._id},'subcategory');
    }
    if (!categories.some(c=>c.slug===slug)) await retire(Category,{slug,name},'category');
  }
  return archived;
}

async function syncImages(products, publish) {
  let updated=0;
  const candidates = [];
  for (const input of products) {
    const row = await Product.findOne({sku:input.sku});
    if (!row || row.catalogSource !== input.catalogSource || identity(row)!==identity(input)) throw new Error('Unexpected SKU ' + input.sku);
    if (!await Inventory.exists({product:row._id})) throw new Error('Missing inventory for ' + row.sku);
    if (!row.countryOfOrigin && input.countryOfOrigin) {
      row.set({countryOfOrigin:input.countryOfOrigin,originSource:input.originSource});
    }
    if (row.imageStatus!=='verified' && !row.images.length && input.images.length) {
      row.set({images:input.images,imageStatus:'verified'});
    }
    if (row.imageStatus==='verified') {
      const hashes=await require('../services/imageService').verifyProductImages(row.images);
      if (row.imageHashes?.length && !row.isModified('images') && hashes.some((hash,i)=>hash!==row.imageHashes[i])) {
        throw new Error('Reviewed image changed for ' + row.sku);
      }
    }
    if (publish && row.countryOfOrigin && row.isActive) row.isPublished = true;
    await row.validate();
    if (row.isModified()) candidates.push(row);
  }
  for (const row of candidates) { await row.save(); updated++; }
  return updated;
}

async function replacementIndex(products) {
  const skus = products.map(row => row.sku);
  const rows = await Product.find({ sku: { $in: skus } }).select('sku isActive isPublished').lean();
  const expected = new Set(rows.filter(row => row.isActive && row.isPublished).map(row => row.sku));
  const index = (await catalogForIndex()).filter(row => expected.has(row.sku));
  if (index.length !== expected.size) {
    throw new Error(`Only ${index.length} of ${expected.size} published replacements are visible. Existing products were not archived. Review drafts, origins and photos.`);
  }
  return index;
}

async function apply(target, db, source, incoming) {
  const replacing=target==='replace';
  const verifiedBackup=await snapshot(source);
  console.log('Verified backup',verifiedBackup);
  await ensureIndexes();
  const result = {source:incoming?.catalogSource,verifiedBackup,archived:0,updated:0};
  if (['categories','all','replace'].includes(target)) {
    Object.assign(result,await seedCategories());
    await refreshLabels();
  }
  if (target==='categories') return result;
  if (['brands','all','replace'].includes(target)) Object.assign(result,await seedBrands(incoming.brands));
  if (target==='brands') return result;
  if (target!=='images') Object.assign(result,await seedProducts(incoming.products));
  const freshDemo = target==='all' && incoming.catalogSource==='demo' && !source.products.docs.length;
  result.updated = await syncImages(incoming.products,replacing || freshDemo);
  if (target==='all' || replacing) {
    Object.assign(result,await require('./bannerSeeder').seedBanners(),await require('./regulationSeeder').seedRegulations());
    if (target==='all' && !await require('../models/User').exists({role:'admin'})) {
      result.users = Number(await require('./adminSeeder').seedAdministrator());
    }
  }
  const selected = {sku:{$in:incoming.products.map(p=>p.sku)},catalogSource:incoming.catalogSource};
  const rows = await Product.find(selected).lean();
  result.pending = rows.filter(row=>!row.isPublished).length;
  result.published = rows.filter(row=>row.isActive && row.isPublished).length;
  result.omittedPhotos = rows.filter(row=>row.imageStatus==='omitted').length;
  result.seededImages = rows.filter(row=>row.imageStatus==='verified').length;
  result.inventoryRecords = await Inventory.countDocuments({product:{$in:rows.map(row=>row._id)}});
  result.skipped = rows.length - (result.products ?? 0);
  result.indian = rows.filter(row=>row.originCollection==='indian').length;
  result.international = rows.filter(row=>row.originCollection==='international').length;
  result.pendingOrigins = rows.length - result.indian - result.international;
  result.inserted = result.products ?? 0;
  if (rows.length!==total || result.inventoryRecords!==total) throw new Error('Post-seed product count mismatch.');
  if (replacing || freshDemo) {
    const index = await replacementIndex(rows);
    if (replacing) result.archived = await archiveOld(source, incoming);
    await writeFile(resolve(__dirname,'../../ai-services/datasets/catalog-index.json'),JSON.stringify(index,null,2)+'\n');
    result.indexed=index.length;
  }
  result.database = (await inspectCatalog(db)).summary;
  await report('catalog-result.json',{...result,verifiedBackup:require('node:path').basename(verifiedBackup)});
  return result;
}

async function run(target) {
  if (!['preview','replace','validate','all','products','categories','images','brands'].includes(target)) throw new Error('Invalid catalog action.');
  let incoming, issue;
  try { incoming=await loadCatalog(); }
  catch (error) {
    issue=error.code==='ENOENT' ? 'No catalog-products.txt or bundled demo catalog found.' : error.message;
  }
  if (target==='validate') {
    if (!incoming) throw new Error(issue);
    const images = await auditImages(incoming.products,approvals,{store:true});
    console.log(images);
    if (images.missing !== images.omitted || images.rejected) throw new Error('Packaging verification remains incomplete.');
    return;
  }
  return localDatabase(async db=>{
    const {source,summary}=await inspectCatalog(db);
    const plan = { current:summary, hierarchy: {categories:categories.length,subcategories:paths.size},
      replacement: incoming ? preview(source,incoming) : {required:total,received:0,issue} };
    console.log(plan);
    await report('catalog-preview.json',plan);
    if (target==='preview') {
      if (incoming) {
        await report('catalog-review.json',incoming.products.map(({sku,name,categorySlug,subcategorySlug,brandSlug,volumeMl,pricePaise,countryOfOrigin,originSource})=>
          ({sku,name,categorySlug,subcategorySlug,brandSlug,volumeMl,pricePaise,countryOfOrigin,originSource})));
      }
      return;
    }
    if (target!=='categories' && !incoming) throw new Error(issue);
    if (summary.unsettled || plan.replacement.conflicts?.length) throw new Error('Resolve conflicts and pending operations first.');
    let images;
    if (target!=='categories') {
      images=await auditImages(incoming.products,approvals,{store:true});
      console.log(images);
      if (images.rejected) throw new Error('Review rejected image files before seeding.');
      await writeDatasets(incoming);
    }
    const result=await apply(target,db,source,incoming);
    if (images && result.seededImages !== undefined) {
      await report('product-image-progress.json',{...images,identifiedProducts:total,awaitingDataset:0,seededImages:result.seededImages});
    }
    console.log(result);
  });
}

if (require.main===module) run(process.argv[2]).catch(error=>{
  console.error('Catalog command stopped.',error.message);
  process.exitCode=1;
});

module.exports = { run, preview, syncImages, archiveOld, refreshLabels, replacementIndex };
