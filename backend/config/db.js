const { setTimeout: delay } = require('node:timers/promises');
const mongoose = require('mongoose');
const { mongoOptions } = require('./environment');
const { supportsTransactions } = require('./transactions');
const RuntimeLease = require('../models/RuntimeLease');
const RuntimeQuota = require('../models/RuntimeQuota');
const ImageCleanup = require('../models/ImageCleanup');
const { ensureIndexes } = require('../../database/indexes');

let serverReadiness = null;
function requireReadiness() { serverReadiness = false; }

async function connectDatabase(database, signal, options) {
  const production = process.env.NODE_ENV === 'production';
  const settings = options ?? mongoOptions(database, { cloud: production });
  while (!signal.aborted) {
    try {
      await mongoose.connect(database.uri, settings);
      break;
    } catch (error) {
      if (signal.aborted) return;
      if (production || error.name !== 'MongooseServerSelectionError') throw error;
      console.error('MongoDB connection unavailable. Retrying.');
      await delay(5000, undefined, { signal }).catch(waitError => {
        if (waitError.name !== 'AbortError') throw waitError;
      });
    }
  }
  if (signal.aborted) return;
  if (production && !await supportsTransactions()) throw new Error('Production MongoDB must support transactions.');
  if (production) await ensureIndexes();
  else await Promise.all([RuntimeLease.init(), RuntimeQuota.init(), ImageCleanup.init()]);
  serverReadiness = true;
  console.info('MongoDB connected.');
}

function disconnectDatabase() {
  if (serverReadiness !== null) serverReadiness = false;
  return mongoose.disconnect();
}

function isDatabaseConnected() {
  return serverReadiness !== false && mongoose.connection.readyState === mongoose.STATES.connected;
}

module.exports = { connectDatabase, disconnectDatabase, isDatabaseConnected, requireReadiness };

