const { validateInput } = require('../middleware/validationMiddleware');
const { objectId, oneOf } = require('./catalogFields');
const { plainText } = require('./customerFields');
const ApiError = require('../utils/apiError');

const preview = validateInput({ addressId: objectId }, { required: ['addressId'] });
const create = validateInput({
  addressId: objectId, paymentOutcome: oneOf(['success', 'failure', 'pending']),
}, { required: ['addressId', 'paymentOutcome'] });
const cancel = validateInput({ reason: plainText(500) }, { required: ['reason'] });

function operationKey(request, _response, next) {
  const key = request.get('Idempotency-Key');
  if (!key || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(key)) {
    throw new ApiError(400, 'Supply a valid Idempotency-Key header of 1 to 120 characters.');
  }
  request.operationKey = `request:${key}`;
  next();
}

module.exports = { preview, create, cancel, operationKey };
