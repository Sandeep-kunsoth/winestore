const analytics = require('../services/analyticsService');
const { sendCsv } = require('../services/adminDataService');
const send = require('../utils/apiResponse');

async function dashboard(request, response) {
  return send(response, 200, { message: 'Administrator dashboard retrieved.', data: await analytics.dashboard(request.user._id, request.adminQuery) });
}

function report(type) {
  return async (request, response) => {
    const data = await analytics.report(type ?? request.adminQuery.type ?? 'overview', request.adminQuery);
    return send(response, 200, { message: 'Administrator report retrieved.', data });
  };
}

function reportRows(value, path, rows) {
  if (value == null || value instanceof Date || typeof value !== 'object' || value._bsontype === 'ObjectId') {
    rows.push([path, value]);
    return;
  }
  for (const [key, field] of Object.entries(value)) reportRows(field, path ? `${path}.${key}` : key, rows);
}

async function exportReport(request, response) {
  const type = request.adminQuery.type ?? 'overview';
  const data = await analytics.report(type, request.adminQuery);
  const rows = [];
  reportRows(data, '', rows);
  return sendCsv(response, `winestore-${type}-report.csv`, ['metric', 'value'], rows);
}

module.exports = { dashboard, report, exportReport };
