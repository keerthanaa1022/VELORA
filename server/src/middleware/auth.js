const jwt = require('jsonwebtoken');
const prisma = require('../config/prisma');
const env = require('../config/env');
const { UnauthorizedError, ForbiddenError } = require('../utils/errors');

function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies && req.cookies.velora_access_token) {
    return req.cookies.velora_access_token;
  }
  return null;
}

async function loadAuthenticatedUser(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      phone: true,
      userType: true,
      isEmailVerified: true,
      isActive: true,
      deletedAt: true,
      preferredLanguage: true,
      roles: {
        include: {
          role: {
            include: {
              permissions: {
                include: { permission: true },
              },
            },
          },
        },
      },
      staffAssignments: {
        where: { isActive: true },
        select: { propertyId: true, isPrimary: true },
      },
    },
  });

  if (!user || !user.isActive || user.deletedAt) {
    return null;
  }

  const roleNames = user.roles.map((ur) => ur.role.name);
  const permissions = new Set();
  for (const ur of user.roles) {
    for (const rp of ur.role.permissions) {
      permissions.add(rp.permission.code);
    }
  }

  const assignedPropertyIds = user.staffAssignments
    .map((sa) => sa.propertyId)
    .filter(Boolean);

  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    phone: user.phone,
    userType: user.userType,
    isEmailVerified: user.isEmailVerified,
    preferredLanguage: user.preferredLanguage,
    roles: roleNames,
    permissions: Array.from(permissions),
    assignedPropertyIds,
    isSuperAdmin: roleNames.includes('SUPER_ADMIN'),
  };
}

async function authenticate(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      throw new UnauthorizedError('Authentication token required');
    }

    let payload;
    try {
      payload = jwt.verify(token, env.jwt.accessSecret);
    } catch {
      throw new UnauthorizedError('Invalid or expired access token', 'TOKEN_EXPIRED');
    }

    const user = await loadAuthenticatedUser(payload.sub);
    if (!user) {
      throw new UnauthorizedError('User account is inactive or no longer exists');
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

async function optionalAuth(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      req.user = null;
      return next();
    }
    try {
      const payload = jwt.verify(token, env.jwt.accessSecret);
      req.user = await loadAuthenticatedUser(payload.sub);
    } catch {
      req.user = null;
    }
    next();
  } catch (err) {
    next(err);
  }
}

function requireUserType(userType) {
  return (req, res, next) => {
    if (!req.user) return next(new UnauthorizedError());
    if (req.user.userType !== userType) {
      return next(new ForbiddenError(`Access restricted to ${userType} accounts`));
    }
    next();
  };
}

function requirePermission(...requiredPermissions) {
  return (req, res, next) => {
    if (!req.user) return next(new UnauthorizedError());
    if (req.user.isSuperAdmin) return next();

    const hasAll = requiredPermissions.every((perm) => req.user.permissions.includes(perm));
    if (!hasAll) {
      return next(new ForbiddenError(`Missing required permission: ${requiredPermissions.join(', ')}`));
    }
    next();
  };
}

function requireAnyPermission(...permissions) {
  return (req, res, next) => {
    if (!req.user) return next(new UnauthorizedError());
    if (req.user.isSuperAdmin) return next();

    const hasAny = permissions.some((perm) => req.user.permissions.includes(perm));
    if (!hasAny) {
      return next(new ForbiddenError(`Requires one of: ${permissions.join(', ')}`));
    }
    next();
  };
}

function assertPropertyAccess(user, propertyId) {
  if (!user) throw new UnauthorizedError();
  if (user.isSuperAdmin) return true;
  if (!propertyId) return false;
  if (user.assignedPropertyIds.includes(propertyId)) return true;
  throw new ForbiddenError('You are not authorized to access this property');
}

function requirePropertyAccess(extractor = (req) => req.params.propertyId || req.body.propertyId || req.query.propertyId) {
  return (req, res, next) => {
    try {
      if (!req.user) throw new UnauthorizedError();
      if (req.user.isSuperAdmin) return next();
      const propertyId = extractor(req);
      if (!propertyId) {
        return next(new ForbiddenError('Property scope is required for this operation'));
      }
      assertPropertyAccess(req.user, propertyId);
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = {
  authenticate,
  optionalAuth,
  requireUserType,
  requirePermission,
  requireAnyPermission,
  assertPropertyAccess,
  requirePropertyAccess,
};
