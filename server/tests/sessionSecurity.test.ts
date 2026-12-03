import assert from 'assert';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { redisManager } from '../services/redisClient';
import { UserStore } from '../services/userStore';
import { SessionService } from '../services/sessionService';
import { TokenService } from '../services/tokenService';
import { AuditLogger } from '../services/auditLogger';

async function runTests() {
  console.log('=== VYNTRA Redis Session & Security Test Suite ===\n');
  let passed = 0;

  const test = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
      console.log(`âœ… PASS: ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`âŒ FAIL: ${name} -> ${err.message}`);
      process.exitCode = 1;
    }
  };

  await test('1. Redis health check responds', async () => {
    const health = await redisManager.healthCheck();
    assert(health.status === 'ok' || health.status === 'degraded');
    assert(typeof health.latencyMs === 'number');
  });

  await test('2. Successful login creates Redis session & valid JWT', async () => {
    const user = await UserStore.findByEmail('client@enterprise.com')!;
    const valid = await UserStore.verifyPassword('ClientPartner2026!', user.passwordHash);
    assert.strictEqual(valid, true);

    const { session, accessToken, refreshToken } = await SessionService.createSession(
      UserStore.sanitize(user),
      { ip: '127.0.0.1', userAgent: 'Chrome/120 Windows' }
    );
    assert(session.sessionId);
    assert(refreshToken.length >= 64);

    const decoded = TokenService.verifyAccessToken(accessToken);
    assert.strictEqual(decoded.sub, user.id);
    assert.strictEqual(decoded.sid, session.sessionId);
    assert.strictEqual(decoded.role, 'client');
  });

  await test('3. Invalid credentials rejected & rate limiting works', async () => {
    const user = await UserStore.findByEmail('client@enterprise.com')!;
    const valid = await UserStore.verifyPassword('WrongPassword!', user.passwordHash);
    assert.strictEqual(valid, false);

    const email = 'ratelimit-test@vyntra.com';
    await SessionService.clearLoginAttempts(email);
    for (let i = 0; i < env.RATE_LIMIT_MAX_ATTEMPTS; i++) {
      const check = await SessionService.checkAndIncrementLoginAttempts(email);
      assert.strictEqual(check.allowed, true);
    }
    const blocked = await SessionService.checkAndIncrementLoginAttempts(email);
    assert.strictEqual(blocked.allowed, false);
    await SessionService.clearLoginAttempts(email);
  });

  await test('4. Expired access token is rejected by TokenService', async () => {
    const expiredToken = jwt.sign(
      { sub: 'usr_client_001', sid: 'sid_test', role: 'client' },
      env.JWT_ACCESS_SECRET,
      { expiresIn: -10, issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE }
    );
    assert.throws(() => TokenService.verifyAccessToken(expiredToken), jwt.TokenExpiredError);
  });

  await test('5. Refresh-token rotation & reuse detection revokes session', async () => {
    const user = UserStore.sanitize(await UserStore.findByEmail('client@enterprise.com')!);
    const { session, refreshToken: rt1 } = await SessionService.createSession(user, {
      ip: '127.0.0.1',
      userAgent: 'Firefox/121 Linux',
    });

    const rotated = await SessionService.rotateRefreshToken(session.sessionId, rt1, {
      ip: '127.0.0.1',
      userAgent: 'Firefox/121 Linux',
    });
    assert(rotated !== null);
    assert.notStrictEqual(rotated!.refreshToken, rt1);

    // Reuse old token rt1 -> must detect reuse and revoke session
    const reuseAttempt = await SessionService.rotateRefreshToken(session.sessionId, rt1, {
      ip: '127.0.0.1',
      userAgent: 'Firefox/121 Linux',
    });
    assert.strictEqual(reuseAttempt, null);

    const afterRevoke = await SessionService.getSession(session.sessionId);
    assert.strictEqual(afterRevoke, null);
  });

  await test('6. Multi-device concurrent sessions & single-device logout', async () => {
    const user = UserStore.sanitize(await UserStore.findByEmail('admin@vyntra.com')!);
    const s1 = await SessionService.createSession(user, { ip: '10.0.0.1', userAgent: 'Chrome Windows' });
    const s2 = await SessionService.createSession(user, { ip: '10.0.0.2', userAgent: 'Safari macOS' });

    const listBefore = await SessionService.listUserSessions(user.id, s1.session.sessionId);
    assert(listBefore.length >= 2);

    await SessionService.revokeSession(s1.session.sessionId, user.id, 'LOGOUT');
    assert.strictEqual(await SessionService.getSession(s1.session.sessionId), null);
    assert.notStrictEqual(await SessionService.getSession(s2.session.sessionId), null);

    await SessionService.revokeAllUserSessions(user.id);
    assert.strictEqual(await SessionService.getSession(s2.session.sessionId), null);
  });

  await test('7. Access token blacklisting works', async () => {
    const token = TokenService.signAccessToken('usr_client_001', 'sid_123', 'client');
    assert.strictEqual(await TokenService.isTokenBlacklisted(token), false);
    await TokenService.blacklistAccessToken(token, 60);
    assert.strictEqual(await TokenService.isTokenBlacklisted(token), true);
  });

  await test('8. Security audit logs are recorded without sensitive secrets', async () => {
    const logs = await AuditLogger.getRecentLogs(10);
    assert(logs.length > 0);
    const serialized = JSON.stringify(logs);
    assert(!serialized.includes('VyntraAdmin2026!'));
    assert(!serialized.includes('ClientPartner2026!'));
  });

  console.log(`\n=== Completed: ${passed}/8 tests passed ===`);
  await redisManager.shutdown();
}

runTests();

