import { Router, Request, Response } from 'express';
import { env } from '../config/env';
import { UserStore } from '../services/userStore';
import { SessionService } from '../services/sessionService';
import { TokenService, UserRole } from '../services/tokenService';
import { AuditLogger } from '../services/auditLogger';
import { authenticate, AuthenticatedRequest } from '../middleware/authMiddleware';

const router = Router();

const REFRESH_COOKIE_NAME = 'vyntra_refresh_token';
const SESSION_COOKIE_NAME = 'vyntra_session_id';

function getClientMeta(req: Request): { ip: string; userAgent: string } {
  const forwarded = req.headers['x-forwarded-for'];
  const ip = typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : req.ip || req.socket.remoteAddress || 'unknown';
  const userAgent = req.headers['user-agent'] || 'unknown';
  return { ip, userAgent };
}

function setAuthCookies(res: Response, refreshToken: string, sessionId: string): void {
  const cookieOpts = {
    httpOnly: env.COOKIE_HTTP_ONLY,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    maxAge: env.REFRESH_TOKEN_TTL_SECONDS * 1000,
    path: '/',
  };
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, cookieOpts);
  res.cookie(SESSION_COOKIE_NAME, sessionId, cookieOpts);
}

function clearAuthCookies(res: Response): void {
  const clearOpts = {
    httpOnly: env.COOKIE_HTTP_ONLY,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/',
  };
  res.clearCookie(REFRESH_COOKIE_NAME, clearOpts);
  res.clearCookie(SESSION_COOKIE_NAME, clearOpts);
}

/**
 * POST /api/auth/login
 * Authenticates user, enforces rate limiting, creates Redis session, sets HttpOnly cookies.
 */
router.post('/login', async (req: Request, res: Response): Promise<void> => {
  const meta = getClientMeta(req);
  try {
    const { email, password, role = 'client', adminPasscode } = req.body as {
      email?: string;
      password?: string;
      role?: UserRole;
      adminPasscode?: string;
    };

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();

    // Rate limiting check
    const rateCheck = await SessionService.checkAndIncrementLoginAttempts(cleanEmail);
    if (!rateCheck.allowed) {
      await AuditLogger.log({
        eventType: 'RATE_LIMIT_EXCEEDED',
        email: cleanEmail,
        ip: meta.ip,
        userAgent: meta.userAgent,
        details: 'Too many failed login attempts',
      });
      res.status(429).json({ error: 'Too many login attempts. Please try again later.' });
      return;
    }

    const user = await UserStore.findByEmail(cleanEmail);
    if (!user) {
      await AuditLogger.log({
        eventType: 'LOGIN_FAILED',
        email: cleanEmail,
        ip: meta.ip,
        userAgent: meta.userAgent,
        details: 'Account not found',
      });
      res.status(401).json({ error: 'No account found with this email. Please check your spelling or click "Sign Up" to register.' });
      return;
    }

    if (role === 'admin' && user.role !== 'admin') {
      await AuditLogger.log({
        eventType: 'LOGIN_FAILED',
        userId: user.id,
        email: cleanEmail,
        ip: meta.ip,
        userAgent: meta.userAgent,
        details: 'Non-admin attempted admin login',
      });
      res.status(403).json({ error: 'Access Denied: This account does not possess administrator privileges.' });
      return;
    }

    if (role === 'admin') {
      const validPasscode = adminPasscode?.trim() === 'VYNTRA-ADMIN-909' || adminPasscode?.trim() === 'MYTHRI-2026';
      if (!validPasscode) {
        await AuditLogger.log({
          eventType: 'LOGIN_FAILED',
          userId: user.id,
          email: cleanEmail,
          ip: meta.ip,
          userAgent: meta.userAgent,
          details: 'Invalid executive master passcode',
        });
        res.status(401).json({ error: 'Access Denied: Invalid executive master key passcode.' });
        return;
      }
    }

    const passwordValid = await UserStore.verifyPassword(password, user.passwordHash);
    if (!passwordValid) {
      await AuditLogger.log({
        eventType: 'LOGIN_FAILED',
        userId: user.id,
        email: cleanEmail,
        ip: meta.ip,
        userAgent: meta.userAgent,
        details: 'Incorrect password',
      });
      res.status(401).json({ error: 'Incorrect password. Please verify and try again.' });
      return;
    }

    // Clear failed attempts on success
    await SessionService.clearLoginAttempts(cleanEmail);

    const sanitized = UserStore.sanitize(user);
    const { session, accessToken, refreshToken } = await SessionService.createSession(sanitized, meta);

    setAuthCookies(res, refreshToken, session.sessionId);

    await AuditLogger.log({
      eventType: 'LOGIN_SUCCESS',
      userId: user.id,
      sessionId: session.sessionId,
      email: user.email,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    res.status(200).json({
      user: sanitized,
      accessToken,
      sessionId: session.sessionId,
    });
  } catch (err) {
    console.error('[VYNTRA Login Error]', err);
    res.status(500).json({ error: 'Internal server error during login.' });
  }
});

/**
 * POST /api/auth/register
 * Registers a new Enterprise Client account, creates Redis session, sets HttpOnly cookies.
 */
router.post('/register', async (req: Request, res: Response): Promise<void> => {
  const meta = getClientMeta(req);
  try {
    const { name, email, password, organization = '', title = '' } = req.body as {
      name?: string;
      email?: string;
      password?: string;
      organization?: string;
      title?: string;
    };

    if (!name || !email || !password) {
      res.status(400).json({ error: 'Name, email, and password are required.' });
      return;
    }

    if (password.length < 6) {
      res.status(400).json({ error: 'Password must contain at least 6 characters.' });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (await UserStore.findByEmail(cleanEmail)) {
      res.status(409).json({ error: 'An account with this email already exists. Please switch to "Sign In".' });
      return;
    }

    const user = await UserStore.createUser({
      name,
      email: cleanEmail,
      password,
      organization,
      title,
      role: 'client',
    });

    const sanitized = UserStore.sanitize(user);
    const { session, accessToken, refreshToken } = await SessionService.createSession(sanitized, meta);

    setAuthCookies(res, refreshToken, session.sessionId);

    await AuditLogger.log({
      eventType: 'REGISTER_SUCCESS',
      userId: user.id,
      sessionId: session.sessionId,
      email: user.email,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    res.status(201).json({
      user: sanitized,
      accessToken,
      sessionId: session.sessionId,
    });
  } catch (err) {
    console.error('[VYNTRA Register Error]', err);
    res.status(500).json({ error: 'Internal server error during registration.' });
  }
});

/**
 * POST /api/auth/refresh
 * Validates HttpOnly refresh token cookie, rotates refresh token, issues new access token.
 */
router.post('/refresh', async (req: Request, res: Response): Promise<void> => {
  const meta = getClientMeta(req);
  try {
    const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    const sessionId = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;

    if (!refreshToken || !sessionId) {
      res.status(401).json({ error: 'Refresh credentials missing' });
      return;
    }

    const rotated = await SessionService.rotateRefreshToken(sessionId, refreshToken, meta);
    if (!rotated) {
      clearAuthCookies(res);
      res.status(401).json({ error: 'Refresh token invalid, expired, or reused' });
      return;
    }

    setAuthCookies(res, rotated.refreshToken, rotated.session.sessionId);

    const userRecord = await UserStore.findById(rotated.session.userId);
    const sanitized = userRecord
      ? UserStore.sanitize(userRecord)
      : {
          id: rotated.session.userId,
          name: rotated.session.name,
          email: rotated.session.email,
          role: rotated.session.role,
          organization: rotated.session.organization,
          title: rotated.session.title,
          badge: rotated.session.badge,
          avatarInitials: rotated.session.avatarInitials,
          joinedAt: new Date(rotated.session.createdAt).toISOString().split('T')[0],
        };

    res.status(200).json({
      user: sanitized,
      accessToken: rotated.accessToken,
      sessionId: rotated.session.sessionId,
    });
  } catch (err) {
    console.error('[VYNTRA Refresh Error]', err);
    res.status(500).json({ error: 'Internal server error during token refresh.' });
  }
});

/**
 * POST /api/auth/logout
 * Revokes current Redis session, blacklists access token, clears cookies.
 */
router.post('/logout', async (req: Request, res: Response): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      if (token) {
        await TokenService.blacklistAccessToken(token);
      }
    }

    const sessionId = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    if (sessionId) {
      await SessionService.revokeSession(sessionId, undefined, 'LOGOUT');
    }

    clearAuthCookies(res);
    res.status(200).json({ success: true, message: 'Logged out successfully' });
  } catch (err) {
    console.error('[VYNTRA Logout Error]', err);
    res.status(500).json({ error: 'Internal server error during logout.' });
  }
});

/**
 * POST /api/auth/logout-all
 * Revokes all active sessions for the authenticated user across all devices.
 */
router.post('/logout-all', authenticate, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    await TokenService.blacklistAccessToken(req.auth.accessToken);
    const revokedCount = await SessionService.revokeAllUserSessions(req.auth.userId);
    clearAuthCookies(res);

    res.status(200).json({
      success: true,
      revokedSessions: revokedCount,
    });
  } catch (err) {
    console.error('[VYNTRA Logout-All Error]', err);
    res.status(500).json({ error: 'Internal server error during logout-all.' });
  }
});

/**
 * GET /api/auth/me
 * Returns current authenticated user profile & session metadata.
 */
router.get('/me', authenticate, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const s = req.auth!.session;
  res.status(200).json({
    user: {
      id: s.userId,
      name: s.name,
      email: s.email,
      role: s.role,
      organization: s.organization,
      title: s.title,
      badge: s.badge,
      avatarInitials: s.avatarInitials,
      joinedAt: new Date(s.createdAt).toISOString().split('T')[0],
    },
    sessionId: s.sessionId,
  });
});

/**
 * GET /api/auth/sessions
 * Lists all active sessions for the current user across devices.
 */
router.get('/sessions', authenticate, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const sessions = await SessionService.listUserSessions(req.auth!.userId, req.auth!.sessionId);
  res.status(200).json({ sessions });
});

/**
 * DELETE /api/auth/sessions/:sessionId
 * Revokes a specific session belonging to the authenticated user.
 */
router.delete('/sessions/:sessionId', authenticate, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const targetId = req.params.sessionId;
  const target = await SessionService.getSession(targetId);

  if (!target || target.userId !== req.auth!.userId) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }

  await SessionService.revokeSession(targetId, req.auth!.userId, 'SESSION_REVOKED');
  if (targetId === req.auth!.sessionId) {
    await TokenService.blacklistAccessToken(req.auth!.accessToken);
    clearAuthCookies(res);
  }

  res.status(200).json({ success: true });
});

export default router;

