const { readFile, lstat, writeFile } = require('node:fs/promises');
const { resolve } = require('node:path');
const { storePackaging, digest } = require('../services/imageService');
const { paths, total, https } = require('./catalogInput');
const { PRODUCT_IMAGE_MAX_BYTES } = require('../utils/constants');
const docs = resolve(__dirname,'../../documentation');
const inbox = resolve(__dirname,'../image-inbox');
const columns = ['Product name','SKU','Volume (ml)','Main category','Subcategory','Local image path',
  'Original source URL','Source organization','Reuse license or permission','Download date',
  'Dimensions','Bytes','SHA-256','Verification status','Reason'];

function csv(rows) {
  return [columns,...rows].map(row => row.map(value => {
    const text = String(value ?? '');
    const prefix = /^\s*[=+\-@]/.test(text) ? "'" : '';
    return '"' + prefix + text.replaceAll('"','""') + '"';
  }).join(',')).join('\r\n') + '\r\n';
}

async function validateSource(row, product) {
  const parts = /^([a-zA-Z0-9_-]+)\.(jpg|jpeg|png|webp)$/.exec(row.file);
  if (!parts || row.verified !== true || row.name !== product.name || row.volumeMl !== product.volumeMl ||
      !row.organization?.trim() || !row.permission?.trim() || /^(unknown|pending|unverified|none)$/i.test(row.permission.trim()) ||
      (!https(row.sourceUrl) && row.sourceUrl !== 'user-supplied') ||
      !/^\d{4}-\d{2}-\d{2}$/.test(row.date) || !Number.isFinite(Date.parse(row.date)) ||
      new Date(row.date).toISOString().slice(0,10) !== row.date || Date.parse(row.date) > Date.now()) {
    throw new Error('Packaging match, permission, source, date or filename requires review.');
  }
  const dir = await lstat(inbox);
  const location = resolve(inbox,row.file);
  const file = await lstat(location);
  if (!dir.isDirectory() || dir.isSymbolicLink() || !file.isFile() || file.size > PRODUCT_IMAGE_MAX_BYTES) throw new Error('Unsafe image input.');
  const buffer = await readFile(location);
  if (digest(buffer) !== row.originalSha256) throw new Error('Reviewed input checksum changed.');
  return { buffer, mimetype:'image/' + (parts[2] === 'jpg' ? 'jpeg' : parts[2]) };
}

async function auditImages(products, approvals, { store = false, reports = true } = {}) {
  const records = [], pending = [], hashes = new Set();
  const stats = { required:total, verifiedProducts:0, seededImages:products.length ? null : 0, localFiles:0, downloaded:0, missing:total, rejected:0, bytes:0 };
  stats.omitted = 0;
  if (approvals.some(entry => !products.some(p => p.sku === entry.sku))) throw new Error('Unknown product image SKU.');
  for (const product of products) {
    const {category,sub} = paths.get(product.categorySlug + '/' + product.subcategorySlug);
    const fields = [product.name,product.sku,product.volumeMl,category.name,sub.name];
    const candidates = approvals.filter(item => item.sku === product.sku);
    product.images = [];
    for (const [index,entry] of candidates.entries()) {
      const source = [entry.sourceUrl,entry.organization,entry.permission,entry.date];
      try {
        if (index >= 5) throw new Error('Maximum five images per product.');
        const input = await validateSource(entry, product);
        if (!store) continue;
        const image = await storePackaging(input,category.slug,sub.slug,product.slug.replace(/-\d+ml$/,''),product.volumeMl);
        if (hashes.has(image.sha256)) throw new Error('Duplicate image content. Review packaging.');
        if (index && !product.images.length) throw new Error('Primary image needs review.');
        hashes.add(image.sha256);
        product.images.push(image.path);
        records.push([...fields,image.path,...source,image.dimensions,image.bytes,image.sha256,'verified','']);
        stats.localFiles++;
        stats.bytes += image.bytes;
        if (https(entry.sourceUrl)) stats.downloaded++;
      } catch (error) {
        stats.rejected++;
        records.push([...fields,'',...source,'','','','rejected',error.code ?? error.message]);
      }
    }
    if (product.images.length) {
      product.imageStatus = 'verified';
      stats.verifiedProducts++;
      stats.missing--;
    } else {
      const omitted = product.catalogSource === 'demo' && !candidates.length;
      product.imageStatus = omitted ? 'omitted' : 'pending';
      if (omitted) stats.omitted++;
      const row = [...fields,'','','','','','','','',product.imageStatus,
        omitted ? 'Fictional demo product without a photo.' : 'Supply a licensed primary packaging photograph.'];
      if (!candidates.length) records.push(row);
      pending.push(row);
    }
  }
  stats.coveragePercent = Number((100*stats.verifiedProducts/total).toFixed(2));
  if (reports) {
    await writeFile(resolve(docs,'product-image-sources.csv'),csv(records));
    await writeFile(resolve(docs,'missing-product-images.csv'),csv(pending));
    await writeFile(resolve(docs,'product-image-progress.json'),JSON.stringify({
      ...stats, identifiedProducts:products.length, awaitingDataset:total-products.length,
    },null,2) + '\n');
  }
  return stats;
}

module.exports = { auditImages, csv };
