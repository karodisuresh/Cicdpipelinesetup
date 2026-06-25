const redisClient = require('../MiddleWare/redisClient');

/**
 * Attempts to fetch from cache, falls back to queryFn if no cache hit.
 * @param {string} cacheKey - Unique Redis key
 * @param {number} ttl - Time to live in seconds
 * @param {Function} queryFn - Async function to get data if not cached
 * @param {string|number} [userId] - Optional user ID to track user-specific cache keys
 * @returns {Promise<any>} - Cached or fresh data
 */
const cacheWithFallback = async (cacheKey, ttl, queryFn, userId) => {
  try {
    const cached = await redisClient.get(cacheKey);
    if (cached) {
      return { fromCache: true, data: JSON.parse(cached) };
    }

    const data = await queryFn();
    if (data) {
      await redisClient.setEx(cacheKey, ttl, JSON.stringify(data));
      // If userId is provided, add cacheKey to user's cache key set
      if (userId) {
        await redisClient.sAdd(`user:${userId}:cacheKeys`, cacheKey);
      }
    }

    return { fromCache: false, data };
  } catch (error) {
    console.error(`CacheWithFallback Error for key: ${cacheKey}`, error);
    throw error;
  }
};

module.exports = cacheWithFallback;