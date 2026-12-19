const { readFile, mkdir, writeFile } = require('node:fs/promises');
const { resolve } = require('node:path');
const { parse } = require('csv-parse/sync');
const { slugFromName } = require('../validators/catalogFields');
const { digest } = require('../services/imageService');
const categories = require('../data/categories.json');

const data = resolve(__dirname, '../data');
const expected = {
  'red-wine': 15, 'white-wine': 12, 'rose-wine': 5, 'sparkling-port': 13,
  beers: 30, whisky: 28, rum: 16, vodka: 19, 'brandy-cognac': 11, gin: 12,
  tequila: 10, liqueurs: 11, 'cool-drinks': 16,
};
const total = Object.values(expected).reduce((a,b) => a + b, 0);
const paths = new Map(categories.flatMap(category => category.subcategories.map(sub => [
  category.slug + '/' + sub.slug, { category, sub },
])));

function inPaise(value) {
  const match = /^(?:₹\s*|INR\s*)?(\d+|\d{1,3}(?:,\d{2})*,\d{3})(?:\.(\d{1,2}))?$/.exec(String(value).trim());
  if (!match) throw new Error('Expected a nonnegative INR amount with at most two decimals.');
  const amount = Number(match[1].replaceAll(',', '') + (match[2] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(amount)) throw new Error('Price exceeds safe paise range.');
  return amount;
}

function millilitres(value) {
  const parts = /^(\d+)(?:\.(\d{1,3}))?\s*(ml|l)?$/i.exec(String(value).trim());
  if (!parts) throw new Error('Expected an exact volume in ml or litres.');
  const units = parts[3]?.toLowerCase() === 'l' ? 1 : 1000;
  const ml = Number(parts[1] + (parts[2] ?? '').padEnd(3, '0')) / units;
  if (!Number.isSafeInteger(ml) || ml <= 0) throw new Error('Volume must be whole positive ml.');
  return ml;
}

function https(value) {
  const url = typeof value === 'string' && URL.parse(value);
  return Boolean(url && url.protocol === 'https:' && !url.username && !url.password);
}

function parseSource(text) {
  const source = text.replace(/^\uFEFF/, '').trim();
  if (source.startsWith('[')) return JSON.parse(source);
  const header = source.split(/\r?\n/)[0];
  const delimiter = ['\t','|',','].find(separator => header.includes(separator));
  if (!delimiter) throw new Error('Review catalog-products.txt format before import. Expected a JSON array or a table with headers.');
  return parse(source, { columns:true, delimiter, skip_empty_lines:true, trim:true });
}

function normalize(rows, { demo = false } = {}) {
  const products = [], brands = new Map(), keys = new Set(), counts = {};
  for (const [index,row] of rows.entries()) {
    const required = (field,max) => {
      const value = row[field];
      if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new Error('Check ' + field + ' on row ' + (index+1));
      return value.trim();
    };
    const name = required('name',160), description = required('description',3000);
    const brand = required('brand',120), brandSlug = slugFromName(brand);
    const volumeMl = millilitres(row.volumeMl ?? row.volume);
    const pricePaise = inPaise(row.priceINR ?? row.price);
    const categorySlug = row.categorySlug, subcategorySlug = row.subcategorySlug;
    if (!paths.has(categorySlug + '/' + subcategorySlug)) throw new Error('Review category and subcategory for ' + name);
    const group = ['beers','cool-drinks','liqueurs'].includes(categorySlug) ? categorySlug :
      ['sparkling-wine','port-wine'].includes(subcategorySlug) ? 'sparkling-port' :
      ['brandy','cognac'].includes(subcategorySlug) ? 'brandy-cognac' : subcategorySlug;
    counts[group] = (counts[group] ?? 0) + 1;
    const slug = slugFromName(name,100) + '-' + volumeMl + 'ml';
    const sku = (demo ? 'WS-D-' : 'WS-') + digest(slug).slice(0,16).toUpperCase();
    if (keys.has(slug) || keys.has(sku)) throw new Error('Duplicate product identity for ' + name);
    keys.add(slug); keys.add(sku);
    const classification = categorySlug === 'cool-drinks' ? 'non-alcoholic' : 'alcoholic';
    const product = { sku, slug, name, description, volumeMl, pricePaise, categorySlug, subcategorySlug, brandSlug,
      classification, catalogSource: 'supplied', images: [], imageStatus: 'pending', isPublished: false,
      isFeatured: row.isFeatured === true || row.isFeatured === 'true' };
    // Only the bundled fictional CSV can specify synthetic facts and initial inventory.
    if (demo) {
      if (!/^[A-Z]{2}$/.test(row.countryOfOrigin) || !/^\d+(?:\.\d+)?$/.test(row.alcoholPercentage) ||
          !/^\d+$/.test(row.availableStock) || !Number.isSafeInteger(Number(row.availableStock)) ||
          !['true','false'].includes(row.isFeatured)) throw new Error('Invalid demo fields for ' + name);
      Object.assign(product, { catalogSource:'demo', imageStatus:'omitted',
        isFeatured:row.isFeatured === 'true', inventory:{availableStock:Number(row.availableStock)} });
    } else {
      product.inventory = { availableStock: demonstrationStock(sku) };
    }
    // Brand headquarters and manufacture are independent. Omit unsupported values.
    if ((demo || https(row.originSource)) && /^[A-Z]{2}$/.test(row.countryOfOrigin)) {
      product.countryOfOrigin = row.countryOfOrigin;
      if (!demo) product.originSource = row.originSource;
      product.originCollection = row.countryOfOrigin === 'IN' ? 'indian' : 'international';
    }
    if ((demo || https(row.alcoholSource)) && /^\d+(?:\.\d+)?$/.test(String(row.alcoholPercentage))) {
      const abv = Number(row.alcoholPercentage);
      if (abv > 100 || (abv > 0) !== (classification === 'alcoholic')) throw new Error('Review ABV for ' + name);
      product.alcoholPercentage = abv;
      if (!demo) product.alcoholSource = row.alcoholSource;
    }
    const entry = brands.get(brandSlug) ?? { name: brand, slug: brandSlug };
    if (entry.name.toLowerCase() !== brand.toLowerCase()) throw new Error('Review normalized brand collision for ' + brand);
    const brandCountry = demo ? row.countryOfOrigin : row.brandCountry;
    if ((demo || https(row.brandSource)) && /^[A-Z]{2}$/.test(brandCountry)) {
      if (entry.countryOfOrigin && entry.countryOfOrigin !== brandCountry) throw new Error('Conflicting brand countries for ' + brand);
      entry.countryOfOrigin = brandCountry;
      if (!demo) entry.originSource = row.brandSource;
    }
    brands.set(brandSlug, entry);
    products.push(product);
  }
  if (rows.length !== total || Object.entries(expected).some(([key,n]) => counts[key] !== n)) {
    throw new Error('Expected all 198 products and exact section counts. Received ' + rows.length + ' rows ' + JSON.stringify(counts));
  }
  return { products, brands:[...brands.values()], counts, catalogSource:demo ? 'demo' : 'supplied' };
}

function demonstrationStock(sku) {
  let hash = 0;
  for (const ch of sku) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return 50 + (hash % 151);
}

async function loadDemoCatalog() {
  const text = await readFile(resolve(data,'demo-catalog.csv'),'utf8');
  return normalize(parseSource(text), { demo:true });
}

async function loadCatalog() {
  let text;
  try {
    text = await readFile(resolve(data,'../../catalog-products.txt'),'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return loadDemoCatalog();
    throw error;
  }
  return normalize(parseSource(text));
}

async function writeDatasets({ products, brands }) {
  const json = (file,value) => writeFile(resolve(data,file), JSON.stringify(value,null,2) + '\n');
  await json('brands.json',brands);
  for (const [key,{category,sub}] of paths) {
    const rows = products.filter(p => p.categorySlug + '/' + p.subcategorySlug === key);
    await mkdir(resolve(data,category.slug), { recursive:true });
    await json(category.slug + '/' + sub.slug + '.json',rows);
  }
}

module.exports = { loadCatalog, loadDemoCatalog, writeDatasets, normalize, parseSource, inPaise, millilitres, paths, total, https, demonstrationStock };
