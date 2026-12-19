const { randomBytes } = require('node:crypto');

function generateSKU(slug) {
  return `WS-${slug.slice(0, 36).toUpperCase()}-${randomBytes(8).toString('hex').toUpperCase()}`;
}

module.exports = generateSKU;
