function requireRole(roleKey, { AuditLog, recordAuditEvent } = {}) {
  return async function checkRole(req, res, next) {
    const allowedRoles = Array.isArray(roleKey) ? roleKey : [roleKey];
    if (!allowedRoles.includes(req.authUser?.role.key)) {
      await recordAuditEvent({
        AuditLog,
        action: 'security.authorization.denied',
        actorUserId: req.authUser?.id ?? null,
        metadata: {
          method: req.method,
          route: req.baseUrl + req.route.path,
        },
      });
      return res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'You do not have permission to perform this action' },
      });
    }
    return next();
  };
}

module.exports = { requireRole };
