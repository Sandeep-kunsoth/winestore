const { validateInput } = require('../middleware/validationMiddleware');
const { number, objectId } = require('./catalogFields');

const quantity = number(1, Number.MAX_SAFE_INTEGER);
const add = validateInput({ productId: objectId, quantity }, { required: ['productId', 'quantity'] });
const update = validateInput({ quantity }, { required: ['quantity'] });
const saveProduct = validateInput({ productId: objectId }, { required: ['productId'] });

module.exports = { add, update, saveProduct };
