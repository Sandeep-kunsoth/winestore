const Category = require('../models/Category');
const Subcategory = require('../models/Subcategory');
const Product = require('../models/Product');
const ApiError = require('../utils/apiError');
const send = require('../utils/apiResponse');
const { slugFromName } = require('../validators/catalogFields');
const { productCounts } = require('../services/searchService');
const withSubcategoryWrite = require('../services/subcategoryLock');

function taxonomyController(Model, field) {
  const label = Model.modelName;
  const subcategory = Model === Subcategory;

  async function find(filter, admin) {
    const match = admin ? { ...filter } : { ...filter, isActive: true };
    if (subcategory && !admin) {
      const activeParents = await Category.find({ isActive: true }).select('_id').lean();
      const ids = activeParents.map(({ _id }) => _id);
      if (match.category) {
        if (!ids.some((id) => id.equals(match.category))) return [];
      } else match.category = { $in: ids };
    }
    return Model.find(match).select('-__v').sort({ displayOrder: 1, name: 1, _id: 1 }).lean();
  }

  async function list(request, response, admin = false, filter = {}) {
    const [items, counts] = await Promise.all([find(filter, admin), productCounts(field, admin)]);
    const data = items.map((item) => ({ ...item, productCount: counts.get(String(item._id)) ?? 0 }));
    return send(response, 200, { message: `${label} list retrieved.`, data });
  }

  async function get(request, response) {
    const [item] = await find({ _id: request.catalogId }, false);
    if (!item) throw new ApiError(404, `${label} not found.`);
    const counts = await productCounts(field, false);
    return send(response, 200, { message: `${label} retrieved.`, data: { ...item, productCount: counts.get(String(item._id)) ?? 0 } });
  }

  function output(document) {
    const { __v, ...data } = document.toObject();
    return data;
  }

  async function create(request, response) {
    await Model.init();
    const document = await Model.create({ ...request.input, slug: slugFromName(request.input.name) });
    await request.audit(document._id);
    return send(response, 201, { message: `${label} created.`, data: output(document) });
  }

  async function update(request, response, changes = request.input) {
    const write = async (session = null, assertHeld) => {
      const document = await Model.findById(request.catalogId).session(session);
      if (!document) throw new ApiError(404, `${label} not found.`);
      if (subcategory && changes.category && !document.category.equals(changes.category) &&
          await Product.exists({ subcategory: document._id }).session(session)) {
        throw new ApiError(409, 'A subcategory with existing products cannot change parent category.');
      }
      document.set(changes);
      if (changes.name !== undefined && document.isModified('name')) {
        if (Model === Category) document.navLabel = undefined;
        document.slug = slugFromName(changes.name);
      }
      await assertHeld?.();
      await document.save({ session });
      await request.audit(document._id, 'success', session);
      return document;
    };
    const document = subcategory ? await withSubcategoryWrite(request.catalogId, write) : await write();
    return send(response, 200, { message: `${label} updated.`, data: output(document) });
  }

  return {
    list: (request, response) => list(request, response),
    listAdmin: (request, response) => list(request, response, true),
    listByCategory: (request, response) => list(request, response, false, { category: request.catalogId }),
    get,
    create,
    update: (request, response) => update(request, response),
    deactivate: (request, response) => update(request, response, { isActive: false }),
  };
}

module.exports = taxonomyController;
