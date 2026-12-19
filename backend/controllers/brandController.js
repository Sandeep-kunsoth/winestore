const Brand = require('../models/Brand');
const createController = require('./catalogTaxonomyController');

module.exports = createController(Brand, 'brand');
