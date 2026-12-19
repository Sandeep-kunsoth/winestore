const { Router } = require('express');
const analytics = require('../controllers/analyticsController');
const { reportQuery } = require('../validators/adminValidator');

const router = Router();
for (const name of ['overview', 'products', 'inventory', 'customers', 'orders', 'revenue']) {
  router.get(`/${name}`, reportQuery, analytics.report(name));
}
module.exports = router;
