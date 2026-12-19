const AuditLog = require('../models/AuditLog');

function auditMiddleware(action, targetType) {
  return (request, _response, next) => {
    request.audit = (targetId, outcome = 'success', session = null) => new AuditLog({
      administrator: request.user._id,
      action,
      targetType,
      targetId,
      outcome,
    }).save({ session });
    next();
  };
}

module.exports = auditMiddleware;
