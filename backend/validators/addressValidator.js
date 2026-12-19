const { validateInput } = require('../middleware/validationMiddleware');
const { text, oneOf, boolean } = require('./catalogFields');
const { plainText } = require('./customerFields');

const fields = {
  recipientName: plainText(100, 2),
  phoneNumber: text(13, { pattern: /^(?:\+91)?[6-9]\d{9}$/, transform: (value) => value.startsWith('+91') ? value : `+91${value}` }),
  line1: plainText(200), line2: plainText(200, 0), landmark: plainText(120, 0), city: plainText(100),
  state: text(100, { pattern: /^[\p{L}][\p{L} .&'-]{1,99}$/u }),
  postalCode: text(6, { pattern: /^[1-9][0-9]{5}$/ }),
  addressType: oneOf(['home', 'work', 'other']),
};
const create = validateInput({ ...fields, isDefault: boolean }, {
  required: ['recipientName', 'phoneNumber', 'line1', 'city', 'state', 'postalCode', 'addressType'],
});

module.exports = { create, update: validateInput(fields) };
