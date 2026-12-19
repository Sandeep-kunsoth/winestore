const { validateInput } = require('../middleware/validationMiddleware');
const { number } = require('./catalogFields');
const { plainText } = require('./customerFields');

const fields = { rating: number(1, 5), title: plainText(120, 0), comment: plainText(2000, 0) };
module.exports = { create: validateInput(fields, { required: ['rating'] }), update: validateInput(fields) };
