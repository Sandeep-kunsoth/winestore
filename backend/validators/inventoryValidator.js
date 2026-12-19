const multer = require('multer');
const { parse } = require('csv-parse/sync');
const ApiError = require('../utils/apiError');
const { parsePage } = require('../utils/pagination');
const { validateInput } = require('../middleware/validationMiddleware');
const { text, number, boolean, oneOf, objectId, slug } = require('./catalogFields');

const types = ['restock', 'reduction', 'correction', 'damaged', 'returned'];
const statuses = ['in-stock', 'low-stock', 'out-of-stock'];
const maxRows = 100;
const csvBytes = 256 * 1024;
const whole = number(0, Number.MAX_SAFE_INTEGER);
const reason = text(500, { pattern: /^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]+$/u });
const adjustmentFields = { adjustmentType: oneOf(types), quantity: whole, reason };
const priceFields = { pricePaise: whole, reason };
const sku = text(64, { min: 2, pattern: /^[A-Z0-9-]+$/, transform: (value) => value.toUpperCase() });

const adjustment = [validateInput(adjustmentFields, { required: Object.keys(adjustmentFields) }), (request, _response, next) => {
  checkQuantity(request.input);
  next();
}];
const threshold = validateInput({ lowStockThreshold: whole, reason }, { required: ['lowStockThreshold', 'reason'] });

function checkQuantity(input) {
  if (input.adjustmentType !== 'correction' && input.quantity === 0) {
    throw new ApiError(400, 'quantity must be positive for this adjustment type.');
  }
}

function operationKey(request, _response, next) {
  const key = request.get('Idempotency-Key');
  if (!key || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(key)) {
    throw new ApiError(400, 'Supply a valid Idempotency-Key header of 1 to 120 characters.');
  }
  request.operation = { administrator: request.user._id, key: `request:${key}` };
  next();
}

function productParam(request, _response, next) {
  request.catalogId = objectId(request.params.productId, 'productId');
  next();
}

function taxonomy(value, field) {
  return /^[a-f0-9]{24}$/i.test(value) ? objectId(value, field) : slug(value, field);
}

function validateList(fields) {
  return (request, _response, next) => {
    const query = request.query;
    const values = { pagination: parsePage(query) };
    for (const [key, value] of Object.entries(query)) {
      if (key === 'page' || key === 'limit') continue;
      if (!Object.hasOwn(fields, key) || typeof value !== 'string') throw new ApiError(400, 'Invalid inventory query parameter.');
      values[key] = fields[key](value, key, true);
    }
    request.inventoryQuery = values;
    next();
  };
}

const inventoryQuery = validateList({
  q: text(100, { pattern: /^[^\u0000-\u001f\u007f]+$/u }), category: taxonomy, brand: taxonomy,
  isActive: boolean, status: oneOf(statuses),
});
const adjustmentHistoryQuery = validateList({ productId: objectId, adjustmentType: oneOf([...types, 'demo-reserve', 'demo-release', 'demo-complete']) });
const priceHistoryQuery = validateList({});

const csvUpload = multer({
  storage: multer.memoryStorage(), limits: { files: 1, fields: 0, parts: 2, fileSize: csvBytes + 1 },
  fileFilter(_request, file, done) {
    const types = ['text/csv', 'application/csv', 'text/plain', 'application/vnd.ms-excel', 'application/octet-stream'];
    if (!/\.csv$/i.test(file.originalname) || !types.includes(file.mimetype)) {
      return done(new ApiError(400, 'Upload a UTF-8 CSV file.'));
    }
    return done(null, true);
  },
}).single('file');

function csvRecords(file, price) {
  if (!file) throw new ApiError(400, 'Upload a CSV file in the file field.');
  if (file.size > csvBytes) throw new ApiError(413, 'The CSV exceeds 256 KiB.');
  let records;
  try {
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(file.buffer);
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(decoded)) throw new Error('Invalid CSV characters');
    records = parse(decoded, { bom: true, trim: true, skip_empty_lines: true, max_record_size: 4096 });
  } catch {
    throw new ApiError(400, 'Malformed CSV. Use UTF-8 text with complete, correctly quoted rows.');
  }
  const [header = [], ...rows] = records;
  const fields = price ? ['sku', 'pricePaise', 'reason'] : ['sku', 'adjustmentType', 'quantity', 'reason'];
  const columns = header.map((label) => fields.find((field) => field.toLowerCase() === label.toLowerCase().replace(/[\s_-]/g, '')));
  if (columns.length !== fields.length || columns.includes(undefined) || new Set(columns).size !== fields.length) {
    throw new ApiError(400, 'CSV header must contain exactly the required columns for this operation.');
  }
  return rows.map((row) => Object.fromEntries(columns.map((column, index) => [column, row[index]])));
}

function validatedRows(rows, price, csv) {
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > maxRows) throw new ApiError(400, 'Provide 1 to 100 rows.');
  const fields = { sku, ...(price ? priceFields : adjustmentFields) };
  const keys = Object.keys(fields);
  return rows.map((row, index) => {
    try {
      if (!row || typeof row !== 'object' || Array.isArray(row) || Object.keys(row).length !== keys.length ||
          keys.some((key) => !Object.hasOwn(row, key))) throw new ApiError(400, 'Provide exactly the required row fields.');
      const input = Object.fromEntries(keys.map((key) => [key, fields[key](row[key], key, csv)]));
      if (!price) checkQuantity(input);
      return input;
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      throw new ApiError(400, `Row ${index + 1}: ${error.message}`);
    }
  });
}

function batchInput({ price = false, csvOnly = false } = {}) {
  return (request, response, next) => {
    if (request.is('multipart/form-data')) {
      return csvUpload(request, response, (error) => {
        if (error instanceof ApiError) return next(error);
        if (error?.code === 'LIMIT_FILE_SIZE') return next(new ApiError(413, 'The CSV exceeds 256 KiB.'));
        if (error) return next(new ApiError(400, 'Supply one CSV file in the file field.'));
        try {
          request.rows = validatedRows(csvRecords(request.file, price), price, true);
          return next();
        } catch (validationError) {
          return next(validationError);
        }
      });
    }
    if (csvOnly || !request.is('application/json')) throw new ApiError(415, csvOnly ? 'Use multipart/form-data.' : 'Use JSON or multipart/form-data.');
    if (!request.body || Object.keys(request.body).length !== 1 || !Object.hasOwn(request.body, 'rows')) {
      throw new ApiError(400, 'Send a JSON object containing the rows array.');
    }
    request.rows = validatedRows(request.body.rows, price, false);
    return next();
  };
}

module.exports = {
  adjustment, threshold, priceFields, operationKey, productParam, inventoryQuery, adjustmentHistoryQuery, priceHistoryQuery, batchInput,
};
