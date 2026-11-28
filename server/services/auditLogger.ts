import { getRedis } from './redisClient';

export type SecurityEventType =
  | 'LOGIN_SUCCESS'
  | 'LOGIN_FAILED'
  | 'REGISTER_SUCCESS'
  | 'INVALID_TOKEN'
  | 'EXPIRED_TOKEN'
  | 'REFRESH_ROTATION'
  | 'REFRESH_REUSE_DETECTED'
  | 'SESSION_CREATED'
  | 'SESSION_EXPIRED'
  | 'SESSION_REVOKED'
  | 'LOGOUT'
  | 'LOGOUT_ALL'
  | 'UNAUTHORIZED_ACCESS'
  | 'RATE_LIMIT_EXCEEDED';

export interface SecurityAuditEvent {
  timestamp: string;
  eventType: SecurityEventType;
  userId?: string;
  sessionId?: string;
  email?: string;
  ip?: string;
  userAgent?: string;
  details?: string;
}

const AUDIT_LOG_KEY = 'vyntra:audit:logs';
const MAX_AUDIT_LOGS = 500;

export class AuditLogger {
  /**
   * Logs structured security events to stdout and Redis.
   * Never logs passwords, raw tokens, cookie values, or Redis credentials.
   */
  public static async log(event: Omit<SecurityAuditEvent, 'timestamp'>): Promise<void> {
    const entry: SecurityAuditEvent = {
      timestamp: new Date().toISOString(),
      ...event,
    };

    console.info(`[VYNTRA AUDIT] ${JSON.stringify(entry)}`);

    try {
      const redis = getRedis();
      await redis.lpush(AUDIT_LOG_KEY, JSON.stringify(entry));
      await redis.ltrim(AUDIT_LOG_KEY, 0, MAX_AUDIT_LOGS - 1);
    } catch {
      // Never block request flow if audit persistence fails
    }
  }

  public static async getRecentLogs(limit = 100): Promise<SecurityAuditEvent[]> {
    try {
      const redis = getRedis();
      const raw = await redis.lrange(AUDIT_LOG_KEY, 0, Math.max(0, limit - 1));
      return raw.map((item) => JSON.parse(item) as SecurityAuditEvent);
    } catch {
      return [];
    }
  }
}

