const auth = require('../middleware/authMiddleware');
const customer = require('../middleware/customerMiddleware');

function noStore(_request, response, next) {
  response.set('Cache-Control', 'no-store');
  next();
}

module.exports = [noStore, auth, customer];
