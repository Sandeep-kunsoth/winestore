const StateRegulation = require('../models/StateRegulation');
const calculateAge = require('../utils/calculateAge');

async function isEligible({ dateOfBirth, state }, asOf = new Date()) {
  const age = calculateAge(dateOfBirth, asOf);
  if (age === null || typeof state !== 'string' || !state.trim()) return false;

  const rule = await StateRegulation.findOne({ state: state.trim().toLowerCase() }).lean();
  return Boolean(rule?.verified === true && rule.allowed === true &&
    (!rule.effectiveFrom || rule.effectiveFrom <= asOf) && (!rule.effectiveUntil || rule.effectiveUntil > asOf) &&
    Number.isInteger(rule.minimumAge) && rule.minimumAge >= 0 && age >= rule.minimumAge);
}

module.exports = { isEligible };
