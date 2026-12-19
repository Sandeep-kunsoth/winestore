const Address = require('../models/Address');
const ApiError = require('../utils/apiError');
const send = require('../utils/apiResponse');
const { runTransaction } = require('../config/transactions');

async function ownedAddress(request) {
  const address = await Address.findOne({ _id: request.catalogId, user: request.user._id });
  if (!address) throw new ApiError(404, 'Address not found.');
  return address;
}

async function markDefault(address) {
  await Address.init();
  const { _id, user } = address;
  const updatedAt = new Date();
  return runTransaction(async session => {
    const options = session ? { session } : {};
    await Address.collection.updateMany({ user, _id: { $ne: _id }, isDefault: true }, {
      $set: { isDefault: false, updatedAt }, $inc: { __v: 1 },
    }, options);
    const result = await Address.collection.findOneAndUpdate({ _id, user }, {
      $set: { isDefault: true, updatedAt }, $inc: { __v: 1 },
    }, { ...options, returnDocument: 'after', projection: { __v: 0 } });
    if (!result) throw new ApiError(404, 'Address not found.');
    return result;
  });
}

async function list(request, response) {
  const data = await Address.find({ user: request.user._id }).select('-__v').sort({ isDefault: -1, createdAt: -1 }).lean();
  return send(response, 200, { message: 'Saved addresses.', data });
}

async function detail(request, response) {
  return send(response, 200, { message: 'Saved address.', data: await ownedAddress(request) });
}

async function create(request, response) {
  const { isDefault, ...fields } = request.input;
  const address = await Address.create({ ...fields, user: request.user._id });
  return send(response, 201, { message: 'Address saved.', data: isDefault ? await markDefault(address) : address });
}

async function update(request, response) {
  const address = await ownedAddress(request);
  address.set(request.input);
  await address.save();
  return send(response, 200, { message: 'Address updated.', data: address });
}

async function remove(request, response) {
  const { deletedCount } = await Address.deleteOne({ _id: request.catalogId, user: request.user._id });
  if (!deletedCount) throw new ApiError(404, 'Address not found.');
  return send(response, 200, { message: 'Address removed.' });
}

async function setDefault(request, response) {
  return send(response, 200, { message: 'Default address updated.', data: await markDefault(await ownedAddress(request)) });
}

module.exports = { list, detail, create, update, remove, setDefault };
