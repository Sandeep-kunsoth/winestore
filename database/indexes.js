// Schema definitions own the index specifications. This list provisions them without dropping indexes.
const models = [
  require('../backend/models/User'),
  require('../backend/models/Category'),
  require('../backend/models/Subcategory'),
  require('../backend/models/Brand'),
  require('../backend/models/Product'),
  require('../backend/models/Inventory'),
  require('../backend/models/InventoryLog'),
  require('../backend/models/Cart'),
  require('../backend/models/Wishlist'),
  require('../backend/models/Address'),
  require('../backend/models/Review'),
  require('../backend/models/Notification'),
  require('../backend/models/Order'),
  require('../backend/models/Payment'),
  require('../backend/models/Banner'),
  require('../backend/models/SupportTicket'),
  require('../backend/models/StateRegulation'),
  require('../backend/models/AuditLog'),
  require('../backend/models/ManagementOperation'),
  require('../backend/models/Settings'),
  require('../backend/models/RuntimeLease'),
  require('../backend/models/RuntimeQuota'),
  require('../backend/models/ImageCleanup'),
];

async function ensureIndexes() {
  await Promise.all(models.map(async (Model) => {
    await Model.createCollection();
    await Model.createIndexes();
  }));
}

module.exports = { models, ensureIndexes };
