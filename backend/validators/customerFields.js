const { text } = require('./catalogFields');
const { parsePage } = require('../utils/pagination');
const ApiError = require('../utils/apiError');

function plainText(max, min = 1) {
  return text(max, { min, pattern: /^[^<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/u });
}

function pagination(request, _response, next) {
  if (Object.keys(request.query).some((field) => !['page', 'limit'].includes(field))) {
    throw new ApiError(400, 'Unsupported pagination field.');
  }
  request.pagination = parsePage(request.query);
  next();
}

module.exports = { plainText, pagination };
