function generateOrderId(operationId) {
  return `DEMO-${String(operationId).toUpperCase()}`;
}

module.exports = generateOrderId;
