const mongoose = require('mongoose');

const capabilities = new WeakMap();

async function supportsTransactions(connection = mongoose.connection) {
  const client = connection.getClient();
  if (!client || connection.readyState !== mongoose.STATES.connected) return false;
  if (!capabilities.has(client)) {
    const check = connection.db.admin().command({ hello: 1 }).then(reply => (
      Number.isInteger(reply.logicalSessionTimeoutMinutes) &&
      ((Boolean(reply.setName) && reply.maxWireVersion >= 7) ||
        (reply.msg === 'isdbgrid' && reply.maxWireVersion >= 8))
    )).catch(error => {
      capabilities.delete(client);
      throw error;
    });
    capabilities.set(client, check);
  }
  return capabilities.get(client);
}

async function runTransaction(work, connection = mongoose.connection) {
  if (!await supportsTransactions(connection)) return work(null);
  return connection.transaction(work, {
    readConcern: { level: 'snapshot' },
    writeConcern: { w: 'majority', j: true },
    readPreference: 'primary',
    timeoutMS: 30_000,
  });
}

module.exports = { supportsTransactions, runTransaction };

