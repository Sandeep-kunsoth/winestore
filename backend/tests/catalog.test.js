const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { mkdtemp, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const mongoose = require('mongoose');
const sharp = require('sharp');
const {parse} = require('csv-parse/sync');

const suffix = '_hierarchy_' + randomBytes(7).toString('hex');
mongoose.pluralize(name=>name.toLowerCase()+suffix);
process.env.NODE_ENV='test';
const {models,ensureIndexes}=require('../../database/indexes');
const {Product,Category,Subcategory,Inventory}=mongoose.models;
const {seedCategories}=require('../seeders/categorySeeder');
const {seedBrands}=require('../seeders/brandSeeder');
const {seedProducts}=require('../seeders/productSeeder');
const {total,paths,normalize,inPaise,millilitres,parseSource,loadDemoCatalog}=require('../seeders/catalogInput');
const {storePackaging,verifyProductImages,localFilename}=require('../services/imageService');
const {auditImages,csv}=require('../seeders/imageSeeder');
const {catalogForIndex,searchProducts}=require('../services/searchService');
const {syncImages,archiveOld,replacementIndex,preview}=require('../seeders/catalog');
const {planImages}=require('../../database/migrate-images');

let directory, server;
const db='winestore_test_db';

before(async()=>{
  directory=await mkdtemp(join(tmpdir(),'winestore-hierarchy-'));
  process.env.TEST_PRODUCT_UPLOAD_DIRECTORY=directory;
  await mongoose.connect('mongodb://127.0.0.1:27017/'+db,{dbName:db,serverSelectionTimeoutMS:5000});
  assert.equal(mongoose.connection.name,db);
  await ensureIndexes();
});
after(async()=>{
  if (server) await new Promise(resolve=>server.close(resolve));
  if (mongoose.connection.name===db) {
    for(const Model of models){
      const name=Model.collection.name;
      assert.ok(name.endsWith(suffix));
      await mongoose.connection.dropCollection(name).catch(error=>{if(error.code!==26)throw error;});
    }
  }
  await mongoose.disconnect();
  if(directory)await rm(directory,{recursive:true,force:true});
});

// Structural parser exercises only. These rows never enter the development catalog or its reports.
function inputs() {
  const groups = [
    ['wines/red-wine',15],['wines/white-wine',12],['wines/rose-wine',5],['wines/port-wine',3],
    ['wines/sparkling-wine',10],['beers/lager',30],['spirits/whisky',28],['spirits/rum',16],
    ['spirits/vodka',19],['spirits/brandy',9],['spirits/cognac',2],['spirits/gin',12],['spirits/tequila',10],
    ['liqueurs/vermouth',11],['cool-drinks/tonic-water',16],
  ];
  return groups.flatMap(([key,size])=>Array.from({length:size},(_,i)=>{
    const [categorySlug,subcategorySlug]=key.split('/');
    return {name:'Test '+subcategorySlug+' '+i,brand:'Test Brand',description:'Parser test',volume:'0.75 L',
      price:'1,001.25',categorySlug,subcategorySlug,brandSource:'https://brand.example.test/',brandCountry:'IN'};
  }));
}

test('INR and volume conversions preserve exact decimals and reject malformed values',()=>{
  assert.equal(inPaise('₹1,00,000.09'),10000009);
  assert.equal(inPaise('2.3'),230);
  assert.equal(millilitres('0.33L'),330);
  assert.equal(millilitres('750 ml'),750);
  for(const amount of ['0.001','-1','7,00','90e3'])assert.throws(()=>inPaise(amount));
  for(const value of ['0','12.3ml','750oz'])assert.throws(()=>millilitres(value));
  assert.deepEqual(parseSource('name|price\none|7.50'),[{name:'one',price:'7.50'}]);
});

test('198-row contract requires each section, unique identities and explicit child assignments',()=>{
  const input=inputs();
  const {products,brands}=normalize(input);
  assert.equal(total,198);
  assert.equal(products.length,total);
  assert.equal(new Set(products.map(row=>row.sku)).size,total);
  assert.equal(brands.length,1);
  assert.equal(products.filter(row=>row.subcategorySlug==='port-wine').length,3);
  for(const [i,row] of products.entries()){
    assert.equal(row.volumeMl,750);assert.equal(row.pricePaise,100125);
    assert.equal(row.name,input[i].name);assert.equal(row.description,input[i].description);
    assert.equal(row.originCollection,undefined);assert.equal(row.alcoholPercentage,undefined);
  }
  assert.throws(()=>normalize(input.slice(1)),/198/);
  assert.throws(()=>normalize([input[1],...input.slice(1)]),/Duplicate/);
  input[1].subcategorySlug='lager';
  assert.throws(()=>normalize(input),/subcategory/);
});

test('manifest includes all fields, rejects unreviewed photos and counts no placeholder',async()=>{
  const {products}=normalize(inputs());
  const stats=await auditImages(products,[{sku:products[0].sku,file:'../unsafe.png'}],{store:true,reports:false});
  assert.equal(stats.missing,total);assert.equal(stats.verifiedProducts,0);assert.equal(stats.rejected,1);
  const [header,row]=parse(csv([['=TEST','SKU',750,'Main','Sub','','','','','','','','','pending','Missing']]));
  assert.equal(header.length,15);assert.ok(header.includes('SHA-256'));assert.equal(row[0],"'=TEST");
  await assert.rejects(verifyProductImages(['/uploads/products/placeholder.svg']));
});

test('hierarchy is idempotent, seeds drafts and preserves editor prices and stock',async()=>{
  assert.equal(paths.size,28);
  assert.deepEqual(await seedCategories(),{categories:5,subcategories:28});
  assert.deepEqual(await seedCategories(),{categories:0,subcategories:0});
  const {products,brands}=normalize(inputs());
  assert.deepEqual(await seedBrands(brands),{brands:1});
  assert.deepEqual(await seedBrands(brands),{brands:0});
  const selection=products;
  assert.deepEqual(await seedProducts(selection),{products:total,inventories:total});
  const draft=await Product.findOne({sku:selection[0].sku});
  assert.equal(draft.isPublished,false);
  const stock=await Inventory.findOne({product:draft._id});
  assert.equal(stock.availableStock,selection[0].inventory.availableStock);
  assert.ok(stock.availableStock>=50 && stock.availableStock<=200);
  stock.availableStock=9;await stock.save();
  draft.pricePaise=88;await draft.save();
  assert.deepEqual(await seedProducts(selection),{products:0,inventories:0});
  assert.equal((await Product.findById(draft._id)).pricePaise,88);
  assert.equal((await Inventory.findOne({product:draft._id})).availableStock,9);
  assert.equal(await Inventory.countDocuments(),total);
  draft.category=(await Category.findOne({slug:'beers'}))._id;
  await assert.rejects(draft.validate(),/Subcategory must belong/);
  const original=await Product.findById(draft._id);
  original.isPublished=true;
  await assert.rejects(original.save(),/countryOfOrigin/);
  original.set({countryOfOrigin:'IN'});
  await original.save();
  assert.equal(original.isPublished,true);
  assert.equal((await catalogForIndex()).length,1);
  original.isPublished=false;
  await original.save();
  original.imageStatus='omitted';
  await assert.rejects(original.save(),/imageStatus/);
  original.imageStatus='verified';
  await assert.rejects(original.save(),/primary image/);
  original.set({countryOfOrigin:undefined,originSource:undefined,imageStatus:'pending'});
  await original.save();
  assert.equal((await catalogForIndex()).length,0);
});

test('nested WebP is served locally, indexed for migration and rejects traversal, corrupt bytes and duplicates',async()=>{
  const buffer=await sharp({create:{width:20,height:60,channels:3,background:'#255387'}}).png().toBuffer();
  const file=await storePackaging({buffer,mimetype:'image/png'},'wines','red-wine','test-red-wine-0',750);
  const hashes=await verifyProductImages([file.path]);
  assert.deepEqual(hashes,[file.sha256]);
  await assert.rejects(verifyProductImages([file.path,file.path]),/Duplicate/);
  await assert.rejects(storePackaging({buffer,mimetype:'image/png'},'..','red-wine','test',750));
  const plan=planImages({products:{docs:[{images:[file.path]}]},banners:{docs:[]}});
  assert.deepEqual(plan[0].media,[file.path]);
  assert.throws(()=>planImages({products:{docs:[{images:['/uploads/products/../secret.webp']}]},banners:{docs:[]}}),/Unrecognized/);
  server=require('../app').listen(0,'127.0.0.1');await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const response=await fetch(origin+file.path);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('content-type'),'image/webp');
  const metadata=await sharp(Buffer.from(await response.arrayBuffer())).metadata();
  assert.equal(metadata.width,800);assert.equal(metadata.height,800);
  for(const path of ['%2e%2e%2fsecret','wines/red-wine/.env','wines/red-wine/%2e%2e%5csecret-750ml.webp']){
    assert.equal((await fetch(origin+'/uploads/products/'+path)).status,404);
  }
  const {products}=normalize(inputs());
  const primary=products[0];
  Object.assign(primary,{countryOfOrigin:'FR',originSource:'https://unit.example.test',images:[file.path],imageStatus:'verified'});
  assert.equal(await syncImages([primary],true),1);
  assert.equal(await syncImages([primary],true),0);
  const visible=await catalogForIndex();
  assert.equal(visible.length,1);assert.equal(visible[0].sku,primary.sku);
  assert.equal(visible[0].subcategory,'Red Wine');
  const query = {category:'wines',subcategory:'red-wine',collection:'international',sort:'latest',pagination:{skip:0,page:1,limit:10}};
  assert.equal((await searchProducts(query)).items.length,1);
  for (const change of [{category:'beers'},{subcategory:'white-wine'},{collection:'indian'}]) {
    assert.equal((await searchProducts({...query,...change})).items.length,0);
  }
  await writeFile(join(directory,localFilename(file.path,'products')),Buffer.from('bad data'));
  assert.equal((await fetch(origin+file.path)).status,404);
  await assert.rejects(verifyProductImages([file.path]));
});

test('archival preserves historical inventory and leaves unrelated product identities untouched',async()=>{
  const old=require('../data/legacy/indian-wines.json')[0];
  const row=await Product.findOne({isPublished:false});
  row.set({sku:old.sku,slug:old.slug,name:old.name});
  await row.save();
  const source={products:{docs:await Product.find().lean()}};
  assert.equal(await archiveOld(source),1);
  assert.equal(await Inventory.countDocuments({product:row._id}),1);
  assert.equal(await Product.countDocuments({isActive:true}),total-1);
  assert.equal(await Product.countDocuments(),total);
  assert.equal(await Subcategory.countDocuments(),28);
  const inventory=require('../services/inventoryService');
  const pagination={skip:0,page:1,limit:10};
  assert.equal((await inventory.summary()).totalProducts,total-1);
  assert.equal((await inventory.listInventory({pagination})).pagination.total,total-1);
  assert.equal((await searchProducts({pagination,sort:'latest'},{admin:true})).pagination.total,total-1);
  assert.equal((await inventory.inventoryDetail(row._id)).product.sku,old.sku);
  const report=await require('../services/analyticsService').report('products',{});
  assert.equal(report.byCategory.reduce((sum,item)=>sum+item.count,0),total-1);
});

test('bundled demo covers every section, keeps photos optional and preserves admin edits on reimport',async()=>{
  const demo=await loadDemoCatalog();
  const {products,brands}=demo;
  const plan=preview({products:{docs:[]}},demo);
  assert.equal(plan.source,'demo');
  assert.equal(plan.inserted,198);
  assert.equal(plan.indian,100);
  assert.equal(plan.international,98);
  assert.equal(plan.brands,62);
  assert.equal(Object.values(plan.counts).filter(Boolean).length,28);
  assert.equal(products.filter(p=>p.isFeatured).length,12);
  const stats=await auditImages(products,[],{reports:false});
  assert.equal(stats.omitted,198);
  assert.equal(stats.verifiedProducts,0);
  assert.ok(products.every(p=>!p.images.length && !p.originSource && !p.alcoholSource));
  const external=inputs();
  Object.assign(external[0],{catalogSource:'demo',imageStatus:'omitted',countryOfOrigin:'IN',availableStock:'55'});
  const supplied=normalize(external).products[0];
  assert.equal(supplied.catalogSource,'supplied');
  assert.equal(supplied.imageStatus,'pending');
  assert.equal(supplied.countryOfOrigin,undefined);
  assert.ok(supplied.inventory.availableStock>=50 && supplied.inventory.availableStock<=200);

  await seedBrands(brands);
  assert.deepEqual(await seedProducts(products),{products:198,inventories:198});
  assert.equal((await replacementIndex(products)).length,0);
  assert.equal(await syncImages(products,true),198);
  assert.equal((await replacementIndex(products)).length,198);
  const item=await Product.findOne({sku:products[0].sku});
  assert.equal(item.pricePaise,119000);
  assert.equal((await Inventory.findOne({product:item._id})).availableStock,products[0].inventory.availableStock);
  const {updateProduct}=require('../services/productService');
  const edited=await updateProduct(item._id,{description:'Demo edit',images:[],imageVerified:false,isPublished:true},[],async()=>{});
  assert.equal(edited.isPublished,true);
  assert.deepEqual(edited.images,[]);
  assert.equal(edited.imageStatus,'omitted');
  item.images=['/uploads/products/placeholder.svg'];
  await assert.rejects(item.validate(),/imageStatus/);
  assert.deepEqual(await seedProducts(products),{products:0,inventories:0});
  assert.equal(await syncImages(products,true),0);
  assert.equal((await Product.findById(item._id)).description,'Demo edit');
  await updateProduct(item._id,{isActive:false},[],async()=>{});
  assert.equal((await replacementIndex(products)).length,197);
});
