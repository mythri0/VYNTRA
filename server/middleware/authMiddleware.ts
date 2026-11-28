import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { TokenService, AccessTokenPayload, UserRole } from '../services/tokenService';
import { SessionService, RedisSessionRecord } from '../services/sessionService';
import { AuditLogger } from '../services/auditLogger';

export interface AuthenticatedRequest extends Request {
  auth?: {
    userId: string;
    sessionId: string;
    role: UserRole;
    accessToken: string;
    session: RedisSessionRecord;
  };
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') return forwarded.split(',')[0].trim();
  return req.ip || req.socket.remoteAddress || 'unknown';
}

/**
 * Centralized API authentication middleware:
 * - Verifies Bearer JWT signature & expiration
 * - Checks Redis token blacklist
 * - Validates active Redis session (not expired or revoked)
 * - Updates session lastActivity & slides idle TTL
 */
export async function authenticate(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const ip = getClientIp(req);
  const userAgent = req.headers['user-agent'] || 'unknown';

  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      await AuditLogger.log({
        eventType: 'UNAUTHORIZED_ACCESS',
        ip,
        userAgent,
        details: `Missing Bearer token on ${req.method} ${req.originalUrl}`,
      });
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      res.status(401).json({ error: 'Malformed authorization header' });
      return;
    }

    // Check blacklist
    if (await TokenService.isTokenBlacklisted(token)) {
      await AuditLogger.log({
        eventType: 'INVALID_TOKEN',
        ip,
        userAgent,
        details: 'Attempted use of blacklisted access token',
      });
      res.status(401).json({ error: 'Token has been revoked' });
      return;
    }

    let payload: AccessTokenPayload;
    try {
      payload = TokenService.verifyAccessToken(token);
    } catch (err) {
      if (err instanceof jwt.TokenExpiredError) {
        await AuditLogger.log({
          eventType: 'EXPIRED_TOKEN',
          ip,
          userAgent,
          details: `Expired access token on ${req.originalUrl}`,
        });
        res.status(401).json({ error: 'Access token expired', code: 'TOKEN_EXPIRED' });
        return;
      }
      await AuditLogger.log({
        eventType: 'INVALID_TOKEN',
        ip,
        userAgent,
        details: `Invalid access token on ${req.originalUrl}`,
      });
      res.status(401).json({ error: 'Invalid access token' });
      return;
    }

    // Validate Redis session
    const session = await SessionService.getSession(payload.sid);
    if (!session || session.userId !== payload.sub) {
      await AuditLogger.log({
        eventType: 'UNAUTHORIZED_ACCESS',
        userId: payload.sub,
        sessionId: payload.sid,
        ip,
        userAgent,
        details: 'Redis session missing, expired, or revoked',
      });
      res.status(401).json({ error: 'Session is no longer active' });
      return;
    }

    // Slide idle TTL
    await SessionService.touchSession(session);

    req.auth = {
      userId: session.userId,
      sessionId: session.sessionId,
      role: session.role,
      accessToken: token,
      session,
    };

    next();
  } catch (err) {
    console.error('[VYNTRA Auth Middleware Error]', err);
    res.status(500).json({ error: 'Internal authentication error' });
  }
}

/**
 * Role-Based Access Control (RBAC) middleware.
 */
export function requireRole(...allowedRoles: UserRole[]) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    if (!allowedRoles.includes(req.auth.role)) {
      await AuditLogger.log({
        eventType: 'UNAUTHORIZED_ACCESS',
        userId: req.auth.userId,
        sessionId: req.auth.sessionId,
        ip: getClientIp(req),
        userAgent: req.headers['user-agent'] || 'unknown',
        details: `RBAC denied for role "${req.auth.role}" on ${req.method} ${req.originalUrl}`,
      });
      res.status(403).json({ error: 'Insufficient permissions for this resource' });
      return;
    }

    next();
  };
}

