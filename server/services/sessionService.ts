import crypto from 'crypto';
import { env } from '../config/env';
import { getRedis } from './redisClient';
import { TokenService, UserRole } from './tokenService';
import { AuditLogger } from './auditLogger';
import { SanitizedUser } from './userStore';

export interface RedisSessionRecord {
  sessionId: string;
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  organization: string;
  title: string;
  badge: string;
  avatarInitials: string;
  createdAt: number;
  lastActivity: number;
  expiresAt: number;
  refreshTokenHash: string;
  previousRefreshTokenHash?: string;
  ip: string;
  userAgent: string;
  device: string;
}

export interface PublicSessionInfo {
  sessionId: string;
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  organization: string;
  createdAt: string;
  lastActivity: string;
  expiresAt: string;
  ip: string;
  device: string;
  isCurrent?: boolean;
}

function parseDeviceLabel(userAgent: string): string {
  const ua = userAgent.toLowerCase();
  const browser = ua.includes('edg')
    ? 'Edge'
    : ua.includes('chrome')
      ? 'Chrome'
      : ua.includes('firefox')
        ? 'Firefox'
        : ua.includes('safari')
          ? 'Safari'
          : 'Browser';
  const os = ua.includes('windows')
    ? 'Windows'
    : ua.includes('mac')
      ? 'macOS'
      : ua.includes('linux')
        ? 'Linux'
        : ua.includes('android')
          ? 'Android'
          : ua.includes('iphone') || ua.includes('ipad')
            ? 'iOS'
            : 'Unknown OS';
  return `${browser} on ${os}`;
}

export class SessionService {
  private static sessionKey(sessionId: string): string {
    return `vyntra:session:${sessionId}`;
  }

  private static userSessionsKey(userId: string): string {
    return `vyntra:user:sessions:${userId}`;
  }

  private static loginAttemptsKey(email: string): string {
    return `vyntra:login:attempts:${email.trim().toLowerCase()}`;
  }

  /**
   * Computes the effective Redis TTL (minimum of idle timeout and remaining absolute lifetime).
   */
  private static computeEffectiveTtl(expiresAt: number): number {
    const remainingAbsolute = Math.max(1, Math.floor((expiresAt - Date.now()) / 1000));
    return Math.min(env.SESSION_IDLE_TTL_SECONDS, remainingAbsolute);
  }

  /**
   * Creates a new centralized Redis session and issues dual tokens.
   */
  public static async createSession(
    user: SanitizedUser,
    meta: { ip: string; userAgent: string }
  ): Promise<{ session: RedisSessionRecord; accessToken: string; refreshToken: string }> {
    const redis = getRedis();
    const sessionId = crypto.randomUUID();
    const refreshToken = TokenService.generateRefreshToken();
    const refreshTokenHash = TokenService.hashToken(refreshToken);

    const now = Date.now();
    const expiresAt = now + env.SESSION_ABSOLUTE_TTL_SECONDS * 1000;

    const session: RedisSessionRecord = {
      sessionId,
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      organization: user.organization,
      title: user.title,
      badge: user.badge,
      avatarInitials: user.avatarInitials,
      createdAt: now,
      lastActivity: now,
      expiresAt,
      refreshTokenHash,
      ip: meta.ip,
      userAgent: meta.userAgent,
      device: parseDeviceLabel(meta.userAgent),
    };

    const ttl = this.computeEffectiveTtl(expiresAt);
    await redis.set(this.sessionKey(sessionId), JSON.stringify(session), 'EX', ttl);
    await redis.sadd(this.userSessionsKey(user.id), sessionId);
    await redis.expire(this.userSessionsKey(user.id), env.SESSION_ABSOLUTE_TTL_SECONDS);

    const accessToken = TokenService.signAccessToken(user.id, sessionId, user.role);

    await AuditLogger.log({
      eventType: 'SESSION_CREATED',
      userId: user.id,
      sessionId,
      email: user.email,
      ip: meta.ip,
      userAgent: meta.userAgent,
      details: `Device: ${session.device}`,
    });

    return { session, accessToken, refreshToken };
  }

  /**
   * Retrieves an active session from Redis and checks absolute lifetime.
   */
  public static async getSession(sessionId: string): Promise<RedisSessionRecord | null> {
    const redis = getRedis();
    const raw = await redis.get(this.sessionKey(sessionId));
    if (!raw) return null;

    const session = JSON.parse(raw) as RedisSessionRecord;
    if (Date.now() >= session.expiresAt) {
      await this.revokeSession(sessionId, session.userId, 'SESSION_EXPIRED');
      return null;
    }
    return session;
  }

  /**
   * Updates lastActivity timestamp and slides the idle TTL in Redis.
   */
  public static async touchSession(session: RedisSessionRecord): Promise<void> {
    const redis = getRedis();
    session.lastActivity = Date.now();
    const ttl = this.computeEffectiveTtl(session.expiresAt);
    await redis.set(this.sessionKey(session.sessionId), JSON.stringify(session), 'EX', ttl);
  }

  /**
   * Rotates a refresh token. Detects reuse of previously rotated tokens and revokes the session.
   */
  public static async rotateRefreshToken(
    sessionId: string,
    presentedRefreshToken: string,
    meta: { ip: string; userAgent: string }
  ): Promise<{ accessToken: string; refreshToken: string; session: RedisSessionRecord } | null> {
    const session = await this.getSession(sessionId);
    if (!session) return null;

    const presentedHash = TokenService.hashToken(presentedRefreshToken);

    // Reuse detection: if the old rotated token is presented again, revoke immediately!
    if (session.previousRefreshTokenHash && presentedHash === session.previousRefreshTokenHash) {
      await AuditLogger.log({
        eventType: 'REFRESH_REUSE_DETECTED',
        userId: session.userId,
        sessionId: session.sessionId,
        email: session.email,
        ip: meta.ip,
        userAgent: meta.userAgent,
        details: 'Previously rotated refresh token was reused; session revoked.',
      });
      await this.revokeSession(session.sessionId, session.userId, 'SESSION_REVOKED');
      return null;
    }

    if (presentedHash !== session.refreshTokenHash) {
      return null;
    }

    const newRefreshToken = TokenService.generateRefreshToken();
    const newRefreshHash = TokenService.hashToken(newRefreshToken);

    session.previousRefreshTokenHash = session.refreshTokenHash;
    session.refreshTokenHash = newRefreshHash;
    session.lastActivity = Date.now();

    const redis = getRedis();
    const ttl = this.computeEffectiveTtl(session.expiresAt);
    await redis.set(this.sessionKey(session.sessionId), JSON.stringify(session), 'EX', ttl);

    const accessToken = TokenService.signAccessToken(session.userId, session.sessionId, session.role);

    await AuditLogger.log({
      eventType: 'REFRESH_ROTATION',
      userId: session.userId,
      sessionId: session.sessionId,
      email: session.email,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return { accessToken, refreshToken: newRefreshToken, session };
  }

  /**
   * Revokes a single session in Redis and removes it from the user's active session index.
   */
  public static async revokeSession(
    sessionId: string,
    userId?: string,
    reason: 'LOGOUT' | 'SESSION_REVOKED' | 'SESSION_EXPIRED' = 'SESSION_REVOKED'
  ): Promise<void> {
    const redis = getRedis();
    let resolvedUserId = userId;
    if (!resolvedUserId) {
      const raw = await redis.get(this.sessionKey(sessionId));
      if (raw) {
        resolvedUserId = (JSON.parse(raw) as RedisSessionRecord).userId;
      }
    }

    await redis.del(this.sessionKey(sessionId));
    if (resolvedUserId) {
      await redis.srem(this.userSessionsKey(resolvedUserId), sessionId);
    }

    await AuditLogger.log({
      eventType: reason,
      userId: resolvedUserId,
      sessionId,
    });
  }

  /**
   * Revokes all active sessions for a given user across all devices.
   */
  public static async revokeAllUserSessions(userId: string): Promise<number> {
    const redis = getRedis();
    const sessionIds = await redis.smembers(this.userSessionsKey(userId));
    for (const sid of sessionIds) {
      await redis.del(this.sessionKey(sid));
    }
    await redis.del(this.userSessionsKey(userId));

    await AuditLogger.log({
      eventType: 'LOGOUT_ALL',
      userId,
      details: `Revoked ${sessionIds.length} active session(s)`,
    });

    return sessionIds.length;
  }

  /**
   * Lists all active sessions for a user (sanitized, never exposing token hashes).
   */
  public static async listUserSessions(userId: string, currentSessionId?: string): Promise<PublicSessionInfo[]> {
    const redis = getRedis();
    const sessionIds = await redis.smembers(this.userSessionsKey(userId));
    const results: PublicSessionInfo[] = [];

    for (const sid of sessionIds) {
      const session = await this.getSession(sid);
      if (!session) {
        await redis.srem(this.userSessionsKey(userId), sid);
        continue;
      }
      results.push({
        sessionId: session.sessionId,
        userId: session.userId,
        email: session.email,
        name: session.name,
        role: session.role,
        organization: session.organization,
        createdAt: new Date(session.createdAt).toISOString(),
        lastActivity: new Date(session.lastActivity).toISOString(),
        expiresAt: new Date(session.expiresAt).toISOString(),
        ip: session.ip,
        device: session.device,
        isCurrent: sid === currentSessionId,
      });
    }

    return results.sort((a, b) => b.lastActivity.localeCompare(a.lastActivity));
  }

  /**
   * Tracks failed login attempts per email for rate limiting.
   */
  public static async checkAndIncrementLoginAttempts(email: string): Promise<{ allowed: boolean; attempts: number }> {
    const redis = getRedis();
    const key = this.loginAttemptsKey(email);
    const currentRaw = await redis.get(key);
    const current = currentRaw ? parseInt(currentRaw, 10) : 0;

    if (current >= env.RATE_LIMIT_MAX_ATTEMPTS) {
      return { allowed: false, attempts: current };
    }

    const next = await redis.incr(key);
    if (next === 1) {
      await redis.expire(key, env.RATE_LIMIT_WINDOW_SECONDS);
    }
    return { allowed: true, attempts: next };
  }

  public static async clearLoginAttempts(email: string): Promise<void> {
    const redis = getRedis();
    await redis.del(this.loginAttemptsKey(email));
  }
}

