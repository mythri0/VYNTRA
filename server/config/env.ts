import dotenv from 'dotenv';

dotenv.config();

/**
 * Parses human-readable duration strings (e.g., "15m", "30m", "7d", "3600s") into seconds.
 */
export function parseDurationToSeconds(value: string, fallbackSeconds: number): number {
  const trimmed = (value || '').trim().toLowerCase();
  const match = trimmed.match(/^(\d+)\s*([smhd])$/);
  if (!match) {
    const numeric = Number(trimmed);
    return Number.isFinite(numeric) && numeric > 0 ? Math.floor(numeric) : fallbackSeconds;
  }
  const amount = parseInt(match[1], 10);
  const unit = match[2];
  switch (unit) {
    case 's': return amount;
    case 'm': return amount * 60;
    case 'h': return amount * 3600;
    case 'd': return amount * 86400;
    default: return fallbackSeconds;
  }
}

export const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT || '4000', 10),
  FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:5173',

  REDIS_URL: process.env.REDIS_URL || 'redis://127.0.0.1:6379',

  JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET || 'vyntra_dev_access_secret_change_in_production_2026',
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET || 'vyntra_dev_refresh_secret_change_in_production_2026',
  JWT_ISSUER: process.env.JWT_ISSUER || 'vyntra-auth-gateway',
  JWT_AUDIENCE: process.env.JWT_AUDIENCE || 'vyntra-enterprise-platform',

  ACCESS_TOKEN_EXPIRY: process.env.ACCESS_TOKEN_EXPIRY || '15m',
  REFRESH_TOKEN_EXPIRY: process.env.REFRESH_TOKEN_EXPIRY || '7d',
  SESSION_IDLE_TIMEOUT: process.env.SESSION_IDLE_TIMEOUT || '30m',
  SESSION_ABSOLUTE_TIMEOUT: process.env.SESSION_ABSOLUTE_TIMEOUT || '7d',

  ACCESS_TOKEN_TTL_SECONDS: parseDurationToSeconds(process.env.ACCESS_TOKEN_EXPIRY || '15m', 900),
  REFRESH_TOKEN_TTL_SECONDS: parseDurationToSeconds(process.env.REFRESH_TOKEN_EXPIRY || '7d', 604800),
  SESSION_IDLE_TTL_SECONDS: parseDurationToSeconds(process.env.SESSION_IDLE_TIMEOUT || '30m', 1800),
  SESSION_ABSOLUTE_TTL_SECONDS: parseDurationToSeconds(process.env.SESSION_ABSOLUTE_TIMEOUT || '7d', 604800),

  COOKIE_SECURE: process.env.COOKIE_SECURE === 'true' || process.env.NODE_ENV === 'production',
  COOKIE_HTTP_ONLY: process.env.COOKIE_HTTP_ONLY !== 'false',
  COOKIE_SAME_SITE: (process.env.COOKIE_SAME_SITE as 'strict' | 'lax' | 'none') || 'strict',

  RATE_LIMIT_MAX_ATTEMPTS: parseInt(process.env.RATE_LIMIT_MAX_ATTEMPTS || '5', 10),
  RATE_LIMIT_WINDOW_SECONDS: parseInt(process.env.RATE_LIMIT_WINDOW_SECONDS || '300', 10),
};

