const regulations = require('../data/state-regulations.json');
const StateRegulation = require('../models/StateRegulation');
const insertMissing = require('./insertMissing');

async function seedRegulations() {
  await StateRegulation.init();
  let inserted = 0;
  for (const { state, notes } of regulations) {
    if ((await insertMissing(StateRegulation, { state }, { notes, verified: false, allowed: false })).created) inserted++;
  }
  return { stateregulations: inserted };
}

module.exports = { seedRegulations };
