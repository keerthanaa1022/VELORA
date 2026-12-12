const authService = require('../services/auth.service');
const env = require('../config/env');

const REFRESH_COOKIE_NAME = 'velora_refresh_token';

function setRefreshCookie(res, refreshToken) {
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    secure: env.cookie.secure,
    sameSite: env.cookie.sameSite,
    path: '/api/auth',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.cookie.secure,
    sameSite: env.cookie.sameSite,
    path: '/api/auth',
  });
}

function getReqMeta(req) {
  return {
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'] || null,
  };
}

async function register(req, res, next) {
  try {
    const result = await authService.registerGuest(req.body, getReqMeta(req));
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function verifyOtp(req, res, next) {
  try {
    const session = await authService.verifyOtpAndAuthenticate(req.body, getReqMeta(req));
    setRefreshCookie(res, session.refreshToken);
    res.json({
      success: true,
      data: {
        accessToken: session.accessToken,
        user: session.user,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function resendOtp(req, res, next) {
  try {
    const { email, purpose } = req.body;
    await authService.createAndDispatchOtp({ email, purpose });
    res.json({ success: true, message: 'Verification code dispatched if account is eligible.' });
  } catch (err) {
    next(err);
  }
}

async function login(req, res, next) {
  try {
    const result = await authService.loginGuest(req.body, getReqMeta(req));
    if (result.requiresOtpVerification) {
      return res.json({ success: true, data: result });
    }
    setRefreshCookie(res, result.refreshToken);
    res.json({
      success: true,
      data: {
        accessToken: result.accessToken,
        user: result.user,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function staffLogin(req, res, next) {
  try {
    const result = await authService.loginStaffStepOne(req.body, getReqMeta(req));
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function staffVerify2fa(req, res, next) {
  try {
    const session = await authService.verifyOtpAndAuthenticate(
      {
        email: req.body.email,
        code: req.body.code,
        purpose: 'STAFF_2FA',
        deviceInfo: req.body.deviceInfo,
      },
      getReqMeta(req)
    );
    setRefreshCookie(res, session.refreshToken);
    res.json({
      success: true,
      data: {
        accessToken: session.accessToken,
        user: session.user,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function refresh(req, res, next) {
  try {
    const rawRefresh = req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refreshToken;
    const session = await authService.rotateRefreshToken(rawRefresh, getReqMeta(req));
    setRefreshCookie(res, session.refreshToken);
    res.json({
      success: true,
      data: {
        accessToken: session.accessToken,
        user: session.user,
      },
    });
  } catch (err) {
    clearRefreshCookie(res);
    next(err);
  }
}

async function logout(req, res, next) {
  try {
    const rawRefresh = req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refreshToken;
    await authService.logoutSession(rawRefresh, req.user?.id, getReqMeta(req));
    clearRefreshCookie(res);
    res.json({ success: true, message: 'Signed out successfully' });
  } catch (err) {
    next(err);
  }
}

async function me(req, res, next) {
  try {
    const user = await authService.formatUserForSession(req.user.id);
    res.json({ success: true, data: { user } });
  } catch (err) {
    next(err);
  }
}

async function acceptInvitation(req, res, next) {
  try {
    const user = await authService.acceptStaffInvitation(req.body, getReqMeta(req));
    res.status(201).json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  register,
  verifyOtp,
  resendOtp,
  login,
  staffLogin,
  staffVerify2fa,
  refresh,
  logout,
  me,
  acceptInvitation,
};
