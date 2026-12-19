const Settings = require('../models/Settings');
const { validateInput } = require('../middleware/validationMiddleware');
const { number, boolean, text, oneOf } = require('../validators/catalogFields');
const { plainText } = require('../validators/customerFields');
const { httpsUrl } = require('../validators/adminValidator');
const { recordAudit } = require('../services/adminDataService');
const send = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const { suppliedImageUrl } = require('../services/imageService');
const { runTransaction } = require('../config/transactions');

const booleans = (fields) => Object.fromEntries(fields.map((field) => [field, boolean]));
function nested(fields) {
  return (value, field) => {
    if (!value || typeof value !== 'object' || Array.isArray(value) || !Object.keys(value).length ||
        Object.keys(value).some((key) => !Object.hasOwn(fields, key))) throw new ApiError(400, `Unsupported ${field} setting.`);
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fields[key](item, `${field}.${key}`)]));
  };
}

const email = text(254, { pattern: /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/, transform: (value) => value.toLowerCase() });
const validateSettings = validateInput({
  storeName: plainText(120), storeDescription: plainText(1000, 0), supportEmail: (value, field) => value === null ? null : email(value, field),
  contactInformation: plainText(500, 0), storeLogo: (value, field) => suppliedImageUrl(httpsUrl(value, field)), publicAnnouncement: plainText(500, 0), maintenanceMode: boolean,
  currency: oneOf(['INR']), defaultDeliveryChargePaise: number(0, Number.MAX_SAFE_INTEGER),
  homepage: nested(booleans(['showBanners', 'showFeatured', 'showNewArrivals'])),
  lowStock: nested({ defaultThreshold: number(0, Number.MAX_SAFE_INTEGER), alertsEnabled: boolean }),
  notificationPreferences: nested(booleans(['stock', 'customerRegistrations', 'orders', 'reviews', 'support', 'security'])),
  featureFlags: nested(booleans(['catalogEnabled', 'reviewsEnabled', 'reviewModerationRequired', 'supportEnabled'])),
});

async function current(session = null) {
  return await Settings.findOne({ key: 'store' }).session(session) ?? new Settings({ storeName: 'Winestore' });
}

function publicView(settings) {
  const { storeName, storeDescription, supportEmail, contactInformation, storeLogo, publicAnnouncement, maintenanceMode, currency, homepage, featureFlags } = settings;
  return { storeName, storeDescription, supportEmail, contactInformation, storeLogo, publicAnnouncement, maintenanceMode, currency, homepage,
    featureFlags: { catalogEnabled: featureFlags.catalogEnabled, reviewsEnabled: featureFlags.reviewsEnabled, supportEnabled: featureFlags.supportEnabled } };
}

async function publicSettings(_request, response) {
  return send(response, 200, { message: 'Public store settings retrieved.', data: publicView(await current()) });
}

async function adminSettings(_request, response) {
  const settings = await current();
  const { __v, ...data } = settings.toObject();
  return send(response, 200, { message: 'Store settings retrieved.', data });
}

async function update(request, response) {
  await Settings.init();
  await runTransaction(session => updateSettings(request, session));
  return adminSettings(request, response);
}

async function updateSettings(request, session) {
  const settings = await current(session);
  const before = {};
  const after = {};
  for (const [field, value] of Object.entries(request.input)) {
    if (value && typeof value === 'object') {
      before[field] = {};
      after[field] = {};
      for (const [key, entry] of Object.entries(value)) {
        before[field][key] = settings.get(`${field}.${key}`);
        settings.set(`${field}.${key}`, entry);
        after[field][key] = entry;
      }
    } else {
      before[field] = settings.get(field);
      settings.set(field, value);
      after[field] = value;
    }
  }
  settings.updatedBy = request.user._id;
  await settings.save({ session });
  await recordAudit(request, 'settings.update', 'Settings', settings._id, { before, after }, session);
}

module.exports = { validateSettings, publicSettings, adminSettings, update };
