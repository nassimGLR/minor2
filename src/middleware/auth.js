const { jsonResponse } = require('../utils/response');
const { getCurrentUser } = require('../services/sessionService');

async function attachCurrentUser(req, res, next) {
  try {
    req.user = await getCurrentUser(req, false);
    next();
  } catch (error) {
    next(error);
  }
}

async function requireAuth(req, res, next) {
  try {
    const user = await getCurrentUser(req, false);
    if (!user) {
      return jsonResponse(res, { success: false, message: 'Authentication required' }, 401);
    }
    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

async function requireAdmin(req, res, next) {
  try {
    const user = req.user || (await getCurrentUser(req, false));
    if (!user || !user.is_admin) {
      return jsonResponse(res, { success: false, message: 'Admin access required' }, 403);
    }
    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  attachCurrentUser,
  requireAuth,
  requireAdmin
};
