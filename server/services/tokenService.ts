import crypto from 'crypto';
import jwt, { SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';
import { getRedis } from './redisClient';

export type UserRole = 'admin' | 'client';

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  role: UserRole;
  iss: string;
  aud: string;
  iat?: number;
  exp?: number;
}

export class TokenService {
  /**
   * Generates a short-lived signed JWT access token.
   */
  public static signAccessToken(userId: string, sessionId: string, role: UserRole): string {
    const options: SignOptions = {
      expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
    };
    return jwt.sign({ sub: userId, sid: sessionId, role }, env.JWT_ACCESS_SECRET, options);
  }

  /**
   * Verifies a JWT access token signature, issuer, audience, and expiration.
   */
  public static verifyAccessToken(token: string): AccessTokenPayload {
    return jwt.verify(token, env.JWT_ACCESS_SECRET, {
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
    }) as AccessTokenPayload;
  }

  /**
   * Generates a cryptographically secure opaque refresh token.
   */
  public static generateRefreshToken(): string {
    return crypto.randomBytes(48).toString('hex');
  }

  /**
   * Hashes a token using SHA-256 before storing in Redis.
   */
  public static hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  /**
   * Blacklists an access token in Redis until its natural expiration.
   */
  public static async blacklistAccessToken(token: string, ttlSeconds = env.ACCESS_TOKEN_TTL_SECONDS): Promise<void> {
    const tokenHash = this.hashToken(token);
    const redis = getRedis();
    await redis.set(`vyntra:token:blacklist:${tokenHash}`, '1', 'EX', Math.max(1, ttlSeconds));
  }

  /**
   * Checks whether an access token has been blacklisted.
   */
  public static async isTokenBlacklisted(token: string): Promise<boolean> {
    const tokenHash = this.hashToken(token);
    const redis = getRedis();
    const result = await redis.get(`vyntra:token:blacklist:${tokenHash}`);
    return result !== null;
  }
}

