const ApiError = require('./apiError');

function parsePage(query) {
  const { page = '1', limit = '20' } = query;
  for (const [field, value, max] of [['page', page, 10000], ['limit', limit, 50]]) {
    if (typeof value !== 'string' || !/^\d{1,5}$/.test(value) || Number(value) < 1 || Number(value) > max) {
      throw new ApiError(400, `${field} must be an integer between 1 and ${max}.`);
    }
  }
  return { page: Number(page), limit: Number(limit), skip: (Number(page) - 1) * Number(limit) };
}

function paginated(items, { page, limit }, total) {
  return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

module.exports = { parsePage, paginated };
