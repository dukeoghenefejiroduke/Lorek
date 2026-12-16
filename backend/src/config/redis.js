const Redis = require('ioredis');
const { logger } = require('./logger');

class RedisClient {
  constructor() {
    this.client = null;
    this.isConnected = false;
    this.memoryFallback = new Map();
  }

  async connect() {
    if (!process.env.REDIS_URL && process.env.NODE_ENV !== 'production') {
      logger.warn('Redis URL not set — using in-memory fallback cache');
      return;
    }
    try {
      const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
      
      this.client = new Redis(redisUrl, {
        retryStrategy: (times) => {
          if (times > 2) return null;
          return Math.min(times * 50, 500);
        },
        maxRetriesPerRequest: 1,
        enableReadyCheck: true,
        lazyConnect: true,
      });

      this.client.on('connect', () => {
        this.isConnected = true;
        logger.info('Redis client connected');
      });

      this.client.on('error', (error) => {
        this.isConnected = false;
        logger.warn('Redis unavailable, using in-memory fallback:', error.message);
      });

      this.client.on('close', () => {
        this.isConnected = false;
      });

      await this.client.connect();
    } catch (error) {
      this.isConnected = false;
      logger.warn('Redis connection skipped, using in-memory fallback:', error.message);
    }
  }

  async keys(pattern) {
    if (!this.isConnected) return Array.from(this.memoryFallback.keys());
    try {
      return await this.client.keys(pattern);
    } catch (error) {
      return Array.from(this.memoryFallback.keys());
    }
  }

  async get(key) {
    if (!this.isConnected) return this.memoryFallback.get(key) ?? null;
    try {
      const value = await this.client.get(key);
      if (!value) return null;
      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    } catch {
      return this.memoryFallback.get(key) ?? null;
    }
  }

  async set(key, value, ttl = 3600) {
    if (!this.isConnected) {
      this.memoryFallback.set(key, value);
      return true;
    }
    try {
      const stringValue = typeof value === 'object' ? JSON.stringify(value) : value;
      if (typeof ttl === 'object' && ttl !== null) {
        const args = [key, stringValue];
        if (ttl.EX) args.push('EX', ttl.EX);
        else if (ttl.PX) args.push('PX', ttl.PX);
        await this.client.set(...args);
      } else if (ttl) {
        await this.client.set(key, stringValue, 'EX', ttl);
      } else {
        await this.client.set(key, stringValue);
      }
      return true;
    } catch {
      this.memoryFallback.set(key, value);
      return true;
    }
  }

  async setex(key, ttl, value) {
    return this.set(key, value, ttl);
  }

  async del(key) {
    if (!this.isConnected) {
      this.memoryFallback.delete(key);
      return true;
    }
    try {
      await this.client.del(key);
      return true;
    } catch {
      this.memoryFallback.delete(key);
      return true;
    }
  }

  async flush() {
    if (!this.isConnected) {
      this.memoryFallback.clear();
      return true;
    }
    try {
      await this.client.flushall();
      return true;
    } catch {
      this.memoryFallback.clear();
      return true;
    }
  }
}

module.exports = new RedisClient();
