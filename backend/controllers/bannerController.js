const Banner = require('../models/Banner');
const { saveImages, removeImages } = require('../services/imageService');
const { validateInput } = require('../middleware/validationMiddleware');
const { text, slugFromName, boolean, number, objectId, oneOf } = require('../validators/catalogFields');
const { plainText } = require('../validators/customerFields');
const { timestamp } = require('../validators/adminValidator');
const { getRecord, pageOf, recordAudit } = require('../services/adminDataService');
const ApiError = require('../utils/apiError');
const { runTransaction } = require('../config/transactions');
const send = require('../utils/apiResponse');

const placeholder = '/uploads/banners/placeholder.svg';
const activeRecord = { archivedAt: null };
const sort = { displayPosition: 1, displayOrder: 1, _id: 1 };
const orderNumber = number(0, Number.MAX_SAFE_INTEGER);
const position = oneOf(['hero', 'featured', 'announcement']);

function link(value, field) {
  if (value === null) return null;
  return text(500, { pattern: /^\/(?![\/\\])(?:[^\\\s\u0000-\u001f\u007f%]|%(?!00|0a|0d|2f|5c)[a-f0-9]{2})*$/i })(value, field);
}

const fields = {
  title: plainText(120), subtitle: plainText(500, 0), imageAlt: plainText(160), linkPath: link,
  displayPosition: position, displayOrder: orderNumber, isActive: boolean, startsAt: timestamp, endsAt: timestamp,
};
const createInput = validateInput(fields, { required: ['title', 'imageAlt'], multipart: true });
const updateInput = validateInput(fields, { multipart: true });
const statusInput = validateInput({ isActive: boolean }, { required: ['isActive'] });
const reorderInput = validateInput({ items(value) {
  if (!Array.isArray(value) || !value.length || value.length > 50) throw new ApiError(400, 'Provide 1–50 banner order entries.');
  const items = value.map((item) => {
    if (!item || typeof item !== 'object' || Object.keys(item).length !== 2 || !Object.hasOwn(item, 'id') || !Object.hasOwn(item, 'displayOrder')) {
      throw new ApiError(400, 'Each entry must contain an id and displayOrder.');
    }
    return { id: objectId(item.id), displayOrder: orderNumber(item.displayOrder, 'displayOrder') };
  });
  if (new Set(items.map(({ id }) => String(id))).size !== items.length) throw new ApiError(400, 'A banner may appear only once.');
  return items;
} }, { required: ['items'] });

async function listPublic(_request, response) {
  const now = new Date();
  const rows = await Banner.find({ ...activeRecord, isActive: true, $and: [
    { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] }, { $or: [{ endsAt: null }, { endsAt: { $gt: now } }] },
  ] }).select('title subtitle body imagePath imageAlt linkPath displayPosition displayOrder startsAt endsAt').sort(sort).lean();
  const data = rows.map(({ body, ...row }) => ({ ...row, displayPosition: row.displayPosition ?? 'hero', subtitle: row.subtitle ?? body ?? '' }));
  return send(response, 200, { message: 'Homepage banners retrieved.', data });
}

async function list(request, response) {
  const data = await pageOf(Banner, activeRecord, request.pagination, { sort });
  return send(response, 200, { message: 'Banners retrieved.', data });
}

async function detail(request, response) {
  const data = await getRecord(Banner, { ...activeRecord, _id: request.catalogId }, 'Banner not found.');
  return send(response, 200, { message: 'Banner retrieved.', data });
}

function snapshot(banner) {
  const row = banner.toObject();
  const { _id, __v, createdAt, updatedAt, ...values } = row;
  return values;
}

async function discardIfUnused(path) {
  if (path === placeholder) return;
  try {
    if (!await Banner.exists({ imagePath: path })) await removeImages([path], 'banners');
  } catch (error) {
    console.error('Banner image cleanup could not finish:', error.name);
  }
}

function mutate(action) {
  return async (request, response) => {
    const creating = action === 'create';
    const banner = creating ? new Banner({ slug: slugFromName(request.input.title), imagePath: placeholder })
      : await Banner.findOne({ ...activeRecord, _id: request.catalogId });
    if (!banner) throw new ApiError(404, 'Banner not found.');
    await Banner.init();
    const before = creating ? undefined : snapshot(banner);
    const prior = banner.imagePath;
    const [upload] = await saveImages(request.files ?? [], 'banners');
    banner.set(action === 'delete' ? { isActive: false, archivedAt: new Date(), imagePath: placeholder } : request.input);
    if (upload) banner.imagePath = upload;
    try {
      await runTransaction(async session => {
        await banner.save({ session });
        await recordAudit(request, `banner.${action}`, 'Banner', banner._id, { before, after: snapshot(banner) }, session);
      });
    } catch (error) {
      if (upload) await discardIfUnused(upload);
      if (prior !== banner.imagePath) await discardIfUnused(prior);
      throw error;
    }
    if (prior !== banner.imagePath) await discardIfUnused(prior);
    return send(response, creating ? 201 : 200, { message: 'Banner saved.', data: banner });
  };
}

async function reorder(request, response) {
  const items = request.input.items;
  await runTransaction(async session => {
    const banners = await Banner.find({ ...activeRecord, _id: { $in: items.map(({ id }) => id) } }).session(session);
    if (banners.length !== items.length) throw new ApiError(404, 'One or more banners were not found.');
    const rows = new Map(banners.map((banner) => [String(banner._id), banner]));
    for (const { id, displayOrder } of items) {
      const banner = rows.get(String(id));
      const before = banner.displayOrder;
      if (before === displayOrder) continue;
      banner.displayOrder = displayOrder;
      await banner.save({ session });
      await recordAudit(request, 'banner.reorder', 'Banner', id, { before: { displayOrder: before }, after: { displayOrder } }, session);
    }
  });
  return send(response, 200, { message: 'Banner order saved.', data: items });
}

module.exports = { listPublic, list, detail, createInput, updateInput, statusInput, reorderInput, mutate, reorder };
