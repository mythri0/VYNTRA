import Redis from 'ioredis';
import { env } from '../config/env';

/**
 * Minimal Redis-compatible interface used by VYNTRA session & security services.
 * Backed by ioredis in production, with an automatic in-memory fallback when
 * no local Redis daemon is reachable during development/testing.
 */
export interface RedisStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, expiryMode?: 'EX', time?: number): Promise<'OK' | null>;
  del(...keys: string[]): Promise<number>;
  expire(key: string, seconds: number): Promise<number>;
  ttl(key: string): Promise<number>;
  incr(key: string): Promise<number>;
  sadd(key: string, ...members: string[]): Promise<number>;
  srem(key: string, ...members: string[]): Promise<number>;
  smembers(key: string): Promise<string[]>;
  lpush(key: string, ...values: string[]): Promise<number>;
  ltrim(key: string, start: number, stop: number): Promise<'OK'>;
  lrange(key: string, start: number, stop: number): Promise<string[]>;
  ping(): Promise<string>;
  quit(): Promise<string>;
  isFallback(): boolean;
}

class InMemoryRedisFallback implements RedisStore {
  private kv = new Map<string, { value: string; expiresAt: number | null }>();
  private sets = new Map<string, Set<string>>();
  private lists = new Map<string, string[]>();

  private purgeIfExpired(key: string): void {
    const entry = this.kv.get(key);
    if (entry && entry.expiresAt !== null && Date.now() >= entry.expiresAt) {
      this.kv.delete(key);
    }
  }

  async get(key: string): Promise<string | null> {
    this.purgeIfExpired(key);
    return this.kv.get(key)?.value ?? null;
  }

  async set(key: string, value: string, expiryMode?: 'EX', time?: number): Promise<'OK'> {
    const expiresAt = expiryMode === 'EX' && typeof time === 'number' ? Date.now() + time * 1000 : null;
    this.kv.set(key, { value, expiresAt });
    return 'OK';
  }

  async del(...keys: string[]): Promise<number> {
    let count = 0;
    for (const k of keys) {
      if (this.kv.delete(k)) count++;
      if (this.sets.delete(k)) count++;
      if (this.lists.delete(k)) count++;
    }
    return count;
  }

  async expire(key: string, seconds: number): Promise<number> {
    this.purgeIfExpired(key);
    const entry = this.kv.get(key);
    if (!entry) return 0;
    entry.expiresAt = Date.now() + seconds * 1000;
    return 1;
  }

  async ttl(key: string): Promise<number> {
    this.purgeIfExpired(key);
    const entry = this.kv.get(key);
    if (!entry) return -2;
    if (entry.expiresAt === null) return -1;
    return Math.max(0, Math.ceil((entry.expiresAt - Date.now()) / 1000));
  }

  async incr(key: string): Promise<number> {
    this.purgeIfExpired(key);
    const entry = this.kv.get(key);
    const next = (entry ? parseInt(entry.value, 10) || 0 : 0) + 1;
    this.kv.set(key, { value: String(next), expiresAt: entry?.expiresAt ?? null });
    return next;
  }

  async sadd(key: string, ...members: string[]): Promise<number> {
    let set = this.sets.get(key);
    if (!set) {
      set = new Set<string>();
      this.sets.set(key, set);
    }
    let added = 0;
    for (const m of members) {
      if (!set.has(m)) {
        set.add(m);
        added++;
      }
    }
    return added;
  }

  async srem(key: string, ...members: string[]): Promise<number> {
    const set = this.sets.get(key);
    if (!set) return 0;
    let removed = 0;
    for (const m of members) {
      if (set.delete(m)) removed++;
    }
    return removed;
  }

  async smembers(key: string): Promise<string[]> {
    return Array.from(this.sets.get(key) ?? []);
  }

  async lpush(key: string, ...values: string[]): Promise<number> {
    let list = this.lists.get(key);
    if (!list) {
      list = [];
      this.lists.set(key, list);
    }
    for (const v of values) {
      list.unshift(v);
    }
    return list.length;
  }

  async ltrim(key: string, start: number, stop: number): Promise<'OK'> {
    const list = this.lists.get(key);
    if (!list) return 'OK';
    const end = stop < 0 ? list.length + stop + 1 : stop + 1;
    this.lists.set(key, list.slice(start, end));
    return 'OK';
  }

  async lrange(key: string, start: number, stop: number): Promise<string[]> {
    const list = this.lists.get(key) ?? [];
    const end = stop < 0 ? list.length + stop + 1 : stop + 1;
    return list.slice(start, end);
  }

  async ping(): Promise<string> {
    return 'PONG (in-memory-fallback)';
  }

  async quit(): Promise<string> {
    this.kv.clear();
    this.sets.clear();
    this.lists.clear();
    return 'OK';
  }

  isFallback(): boolean {
    return true;
  }
}

class RedisManager {
  private client: Redis | null = null;
  private fallback = new InMemoryRedisFallback();
  private usingFallback = false;

  constructor() {
    this.init();
  }

  private init(): void {
    try {
      this.client = new Redis(env.REDIS_URL, {
        maxRetriesPerRequest: 2,
        enableReadyCheck: true,
        lazyConnect: true,
        retryStrategy: (times: number) => {
          if (times > 3) {
            this.usingFallback = true;
            return null; // Stop retrying after 3 attempts and use fallback
          }
          return Math.min(times * 200, 1000);
        },
      });

      this.client.on('connect', () => {
        this.usingFallback = false;
        console.info('[VYNTRA Redis] Connected to Redis server');
      });

      this.client.on('error', (err: Error) => {
        if (!this.usingFallback) {
          console.warn(`[VYNTRA Redis] Connection error (${err.message}). Using in-memory fallback until Redis is available.`);
          this.usingFallback = true;
        }
      });

      this.client.connect().catch(() => {
        this.usingFallback = true;
      });
    } catch {
      this.usingFallback = true;
    }
  }

  public getStore(): RedisStore {
    if (this.usingFallback || !this.client || this.client.status !== 'ready') {
      return this.fallback;
    }

    const c = this.client;
    return {
      get: (k) => c.get(k),
      set: (k, v, mode, ttl) => (mode && ttl ? c.set(k, v, mode, ttl) : c.set(k, v)),
      del: (...keys) => c.del(...keys),
      expire: (k, s) => c.expire(k, s),
      ttl: (k) => c.ttl(k),
      incr: (k) => c.incr(k),
      sadd: (k, ...m) => c.sadd(k, ...m),
      srem: (k, ...m) => c.srem(k, ...m),
      smembers: (k) => c.smembers(k),
      lpush: (k, ...v) => c.lpush(k, ...v),
      ltrim: (k, start, stop) => c.ltrim(k, start, stop),
      lrange: (k, start, stop) => c.lrange(k, start, stop),
      ping: () => c.ping(),
      quit: () => c.quit(),
      isFallback: () => false,
    };
  }

  public async healthCheck(): Promise<{ status: 'ok' | 'degraded'; mode: 'redis' | 'in-memory-fallback'; latencyMs: number }> {
    const start = Date.now();
    const store = this.getStore();
    try {
      await store.ping();
      return {
        status: store.isFallback() ? 'degraded' : 'ok',
        mode: store.isFallback() ? 'in-memory-fallback' : 'redis',
        latencyMs: Date.now() - start,
      };
    } catch {
      return {
        status: 'degraded',
        mode: 'in-memory-fallback',
        latencyMs: Date.now() - start,
      };
    }
  }

  public async shutdown(): Promise<void> {
    if (this.client && this.client.status === 'ready') {
      await this.client.quit();
    }
    await this.fallback.quit();
  }
}

export const redisManager = new RedisManager();
export const getRedis = (): RedisStore => redisManager.getStore();

