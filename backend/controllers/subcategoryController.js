const Subcategory = require('../models/Subcategory');
const createController = require('./catalogTaxonomyController');

module.exports = createController(Subcategory, 'subcategory');
