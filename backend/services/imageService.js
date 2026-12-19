const { randomUUID, createHash } = require('node:crypto');
const { mkdir, writeFile, readFile, unlink, lstat } = require('node:fs/promises');
const { join } = require('node:path');
const sharp = require('sharp');
const ApiError = require('../utils/apiError');
const { IMAGE_FORMATS, PRODUCT_IMAGE_PATH, PRODUCT_IMAGE_MAX_BYTES } = require('../utils/constants');
const cloudinaryClient = require('../config/cloudinary');
const ImageCleanup = require('../models/ImageCleanup');

const paths = { products: PRODUCT_IMAGE_PATH, banners: '/uploads/banners' };
const generatedFilename = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(?:jpg|png|webp)$/;
const nestedProduct = /^[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*-\d+ml(?:-[a-z0-9]+)?\.webp$/;
const safeId = /^(?:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|[a-f0-9]{64})$/;
const pendingUploadMs = 60 * 60_000;
const retryMs = 15 * 60_000;
const durable = { writeConcern: { w: 'majority', j: true } };

function uploadDirectory(kind) {
  const testPath = kind === 'products' ? process.env.TEST_PRODUCT_UPLOAD_DIRECTORY : process.env.TEST_BANNER_UPLOAD_DIRECTORY;
  return process.env.NODE_ENV === 'test' && testPath ? testPath : join(__dirname, '..', 'uploads', kind);
}

function hasSignature(buffer, format) {
  if (format === 'jpeg') return buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  if (format === 'png') return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  return buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
}

async function decodeImage({ buffer, mimetype }) {
  if (buffer.length > PRODUCT_IMAGE_MAX_BYTES) throw new ApiError(400, 'Each image must be 5 MB or smaller.');
  const format = IMAGE_FORMATS[mimetype];
  let contents;
  try {
    if (!format || !hasSignature(buffer, format)) throw new Error('Invalid file signature');
    const image = sharp(buffer, { limitInputPixels: 25_000_000, failOn: 'warning' });
    const metadata = await image.metadata();
    if (metadata.format !== format || (metadata.pages ?? 1) !== 1) throw new Error('Unsupported image format');
    contents = await image.autoOrient().toFormat(format).toBuffer();
  } catch {
    throw new ApiError(400, 'The file must match its declared MIME type and contain a valid JPEG, PNG or WebP image.');
  }
  if (contents.length > PRODUCT_IMAGE_MAX_BYTES) throw new ApiError(400, 'The decoded image exceeds the 5 MB storage limit.');
  return { contents, format, extension: format === 'jpeg' ? 'jpg' : format };
}

function localFilename(path, kind) {
  const prefix = `${paths[kind]}/`;
  if (typeof path !== 'string' || !path.startsWith(prefix)) return undefined;
  const filename = path.slice(prefix.length);
  return generatedFilename.test(filename) ||
    (kind === 'products' && filename.length <= 420 && nestedProduct.test(filename)) ? filename : undefined;
}

// Verify every directory component, including junctions on Windows.
async function checkedLocation(filename, kind, create = false) {
  const parts = filename.split('/');
  const file = parts.pop();
  let directory = join(uploadDirectory(kind), '..');
  for (const segment of [require('node:path').basename(uploadDirectory(kind)), ...parts]) {
    directory = join(directory, segment);
    if (create) await mkdir(directory).catch(error => { if (error.code !== 'EEXIST') throw error; });
    const stat = await lstat(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Invalid upload directory.');
  }
  return join(directory, file);
}

async function readLocalUpload(path, kind) {
  const filename = localFilename(path, kind);
  if (!filename) throw new Error('Invalid local upload path.');
  const file = await checkedLocation(filename, kind);
  const stat = await lstat(file);
  if (!stat.isFile() || stat.size > PRODUCT_IMAGE_MAX_BYTES) throw new Error('Invalid local image file.');
  const buffer = await readFile(file);
  const fingerprint = /-([0-9a-f]{12})\.webp$/.exec(filename);
  if (filename.includes('/') && fingerprint && !digest(buffer).startsWith(fingerprint[1])) throw new Error('Image checksum changed.');
  const subtype = filename.split('.').at(-1);
  return { buffer, mimetype: 'image/' + (subtype === 'jpg' ? 'jpeg' : subtype) };
}

function escapePattern(value) { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function deliveryPattern(publicId, cloud) {
  return new RegExp(`^https://res\\.cloudinary\\.com/${escapePattern(cloud)}/image/upload/v[0-9]+/${escapePattern(publicId)}\\.(?:jpg|jpeg|png|webp)$`);
}

function managedReference(path, cloud = process.env.CLOUDINARY_CLOUD_NAME) {
  if (typeof path !== 'string' || !cloud) return null;
  // Require the exact generated delivery path. Transformed or foreign URLs are never deletion targets.
  const segments = URL.parse(path)?.pathname.split('/') ?? [];
  const match = /^(.*)\.(?:jpg|jpeg|png|webp)$/.exec(segments.at(-1) ?? '');
  if (!match || !safeId.test(match[1]) || !Object.hasOwn(paths, segments.at(-2))) return null;
  const publicId = `winestore/${segments.at(-2)}/${match[1]}`;
  return deliveryPattern(publicId, cloud).test(path) ? publicId : null;
}

function suppliedImageUrl(value) {
  const url = typeof value === 'string' ? URL.parse(value) : null;
  if (url?.host === 'res.cloudinary.com') {
    let path;
    try { path = decodeURIComponent(url.pathname); } catch { throw new ApiError(400, 'Enter a valid HTTPS image URL.'); }
    if (process.env.CLOUDINARY_CLOUD_NAME && path.startsWith('/' + process.env.CLOUDINARY_CLOUD_NAME + '/image/') &&
        /\/winestore\/(products|banners)\//.test(path)) {
      throw new ApiError(400, 'Use a separate HTTPS image URL for this field.');
    }
  }
  return value;
}

async function isReferenced(value) {
  const Product = require('../models/Product');
  const Banner = require('../models/Banner');
  const User = require('../models/User');
  const Settings = require('../models/Settings');
  const Brand = require('../models/Brand');
  const checks = await Promise.all([
    Product.exists({ images: value }), Banner.exists({ imagePath: value }), User.exists({ profileImage: value }),
    Settings.exists({ storeLogo: value }), Brand.exists({ logo: value }),
  ]);
  return checks.some(Boolean);
}

async function enqueue(publicId, kind, delay = pendingUploadMs) {
  const retryAt = new Date(Date.now() + delay);
  await ImageCleanup.collection.updateOne({ _id: publicId }, { $set: { kind, retryAt } }, { ...durable, upsert: true });
}

async function recoverCloudObject(publicId, client) {
  if (await isReferenced(deliveryPattern(publicId, client.cloud))) return;
  const result = await client.destroy(publicId);
  if (!['ok', 'not found'].includes(result?.result)) throw new Error('Cloud image cleanup is pending.');
}

async function recoverImageCleanup(environment = process.env, createClient = cloudinaryClient) {
  if (environment.IMAGE_STORAGE !== 'cloudinary') return;
  const client = createClient(environment);
  const pending = ImageCleanup.collection.find({ retryAt: { $lte: new Date() } }).sort({ retryAt: 1 }).limit(50);
  for await (const record of pending) {
    try {
      if (!new RegExp(`^winestore/(products|banners)/${safeId.source.slice(1, -1)}$`).test(record._id)) continue;
      await recoverCloudObject(record._id, client);
      await ImageCleanup.collection.deleteOne({ _id: record._id, retryAt: record.retryAt }, durable);
    } catch {
      await ImageCleanup.collection.updateOne({ _id: record._id, retryAt: record.retryAt },
        { $set: { retryAt: new Date(Date.now() + retryMs) } }, durable);
      console.error('Cloud image cleanup will be retried.');
    }
  }
}

async function removeImages(images, kind = 'products') {
  for (const path of images) {
    const publicId = managedReference(path);
    if (publicId && publicId.startsWith(`winestore/${kind}/`)) {
      await enqueue(publicId, kind, 0);
    } else {
      const filename = localFilename(path, kind);
      if (filename && generatedFilename.test(filename) && !await isReferenced(path)) {
        await unlink(join(uploadDirectory(kind), filename)).catch(error => {
          if (error.code !== 'ENOENT') throw error;
        });
      }
    }
  }
}

async function checkedCloudUpload(client, image, publicId, { reusable = false } = {}) {
  let result;
  try {
    result = reusable ? await client.lookup(publicId) : null;
    try {
      result ??= await client.upload(image.contents, publicId, image.format);
    } catch (error) {
      if (!reusable || ![400, 409].includes(error.http_code)) throw error;
      result = await client.lookup(publicId);
      if (!result) throw error;
    }
    if (result?.public_id !== publicId || !deliveryPattern(publicId, client.cloud).test(result.secure_url)) {
      throw new Error('Unexpected image delivery reference.');
    }
    return result.secure_url;
  } catch {
    throw new ApiError(503, 'Cloud image storage could not finish. Try again.');
  }
}

async function saveImages(files, kind = 'products', environment = process.env, createClient = cloudinaryClient) {
  if (!files.length) return [];
  const client = environment.IMAGE_STORAGE === 'cloudinary' ? createClient(environment) : null;
  const directory = uploadDirectory(kind);
  const written = [];
  if (!client) await mkdir(directory, { recursive: true });
  try {
    for (const file of files) {
      const image = await decodeImage(file);
      const key = randomUUID();
      if (client) {
        const publicId = `winestore/${kind}/${key}`;
        await enqueue(publicId, kind);
        written.push(await checkedCloudUpload(client, image, publicId));
      } else {
        const filename = `${key}.${image.extension}`;
        const location = join(directory, filename);
        try {
          await writeFile(location, image.contents, { flag: 'wx' });
        } catch (error) {
          if (error.code !== 'EEXIST') await unlink(location).catch(() => {});
          throw error;
        }
        written.push(`${paths[kind]}/${filename}`);
      }
    }
    return written;
  } catch (error) {
    await removeImages(written, kind).catch(() => console.error('Failed upload cleanup is pending.'));
    throw error;
  }
}

const digest = buffer => createHash('sha256').update(buffer).digest('hex');

async function verifyProductImages(paths) {
  if (!paths?.length || paths.length > 5) throw new ApiError(400, 'A verified primary image is required.');
  const hashes = [];
  for (const path of paths) {
    if (managedReference(path)?.startsWith('winestore/products/')) {
      hashes.push(digest(path));
      continue;
    }
    try {
      const input = await readLocalUpload(path, 'products');
      await decodeImage(input);
      hashes.push(digest(input.buffer));
    } catch {
      throw new ApiError(400, 'Each product image must be an accessible, validated upload.');
    }
  }
  if (new Set(hashes).size !== hashes.length) throw new ApiError(400, 'Duplicate image content.');
  return hashes;
}

async function storePackaging(input, category, subcategory, slug, volumeMl) {
  const { contents } = await decodeImage(input);
  const buffer = await sharp(contents).resize(800, 800, { fit: 'contain', background: '#ffffff' })
    .webp({ quality: 90 }).toBuffer();
  const sha256 = digest(buffer);
  const path = [paths.products, category, subcategory, slug + '-' + volumeMl + 'ml-' + sha256.slice(0, 12) + '.webp'].join('/');
  const filename = localFilename(path, 'products');
  if (!filename || filename.split('/').length !== 3) throw new Error('Invalid packaging path.');
  const file = await checkedLocation(filename, 'products', true);
  try {
    await writeFile(file, buffer, { flag: 'wx' });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const existing = await readLocalUpload(path, 'products');
    if (sha256 !== digest(existing.buffer)) throw new Error('Existing packaging checksum mismatch.');
  }
  return { path, sha256, dimensions: '800x800', bytes: buffer.length };
}

async function serve(request, response, kind) {
  const { filename, category, subcategory } = request.params;
  if (category !== undefined) {
    if ([filename, category, subcategory].some(part => /[\\/]/.test(part))) throw new ApiError(404, 'Image not found.');
    try {
      const image = await readLocalUpload([paths.products, category, subcategory, filename].join('/'), kind);
      if (!hasSignature(image.buffer, 'webp')) throw new Error('Invalid WebP.');
      await sharp(image.buffer, { limitInputPixels: 800 * 800, failOn: 'warning' }).stats();
      return response.set('Cross-Origin-Resource-Policy', 'cross-origin').set('Cache-Control', 'public, max-age=86400')
        .type('image/webp').send(image.buffer);
    } catch { throw new ApiError(404, 'Image not found.'); }
  }
  const placeholder = filename === 'placeholder.svg';
  if (!placeholder && !generatedFilename.test(filename)) throw new ApiError(404, 'Image not found.');
  const path = placeholder ? join(__dirname, '..', 'uploads', kind, 'placeholder.svg') : join(uploadDirectory(kind), filename);
  const stat = await lstat(path).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (!stat?.isFile()) throw new ApiError(404, 'Image not found.');
  response.set('Cross-Origin-Resource-Policy', 'cross-origin');
  return response.sendFile(path, { dotfiles: 'deny', maxAge: '1d' });
}

module.exports = {
  storePackaging, verifyProductImages, digest, saveImages, removeImages, recoverImageCleanup, loadImage: readLocalUpload, decodeImage, checkedCloudUpload,
  localFilename, suppliedImageUrl, managedReference,
  serveImage: (request, response) => serve(request, response, 'products'),
  serveBannerImage: (request, response) => serve(request, response, 'banners'),
};

