// const jwt = require('jsonwebtoken')

// const createToken = (user) => {
//     const accessToken = jwt.sign(
//         {
//             email: user.email,
//             id: user.id
//         },
//         process.env.SECRET_KEY,
//         { expiresIn: '24h' }
//     );

//     return accessToken;
// }

// const validateToken = (req, res, next) => {
//     const accessToken = req.cookies["hstp-access-token"];
//     if (!accessToken) {
//         return res.status(400).json({ error: "User not Authenticated !" });
//     }
//     try {
//         const validToken = jwt.verify(accessToken, process.env.SECRET_KEY);
//         if (validToken) {
//             req.authenticated = true;
//             return next();
//         }
//     } catch (err) {
//         return res.status(400).json({
//             error: err
//         });
//     }
// };

// module.exports = { createToken, validateToken }

const jwt = require('jsonwebtoken');
const redis = require('redis');
require('dotenv').config();

// Validate environment variables
const REDIS_HOST = process.env.REDIS_HOST;
const REDIS_PORT = process.env.REDIS_PORT;

console.log('Connecting to Redis at:', `redis://${REDIS_HOST}:${REDIS_PORT}`);

// Initialize Redis client
const redisClient = redis.createClient({
  url: `redis://${REDIS_HOST}:${REDIS_PORT}`,
  socket: {
    reconnectStrategy: (retries) => {
      if (retries > 5) {
        console.error('Redis connection failed after 5 retries');
        return new Error('Redis connection failed');
      }
      return Math.min(retries * 100, 2000);
    }
  }
});

redisClient.on('connect', () => {
  console.log(`Connected to Redis at ${REDIS_HOST}:${REDIS_PORT}`);
});

redisClient.on('error', (err) => {
  console.error('Redis error:', err);
});

// Connect to Redis
redisClient.connect().catch((err) => {
  console.error('Redis connection failed:', err);
});

const createToken = async (user) => {
  const accessToken = jwt.sign(
    { email: user.email, id: user.id,  role: user.role || null },
    process.env.JWT_SECRET,
    { expiresIn: '24h' }
  );

  const refreshToken = jwt.sign(
    { id: user.id },
    process.env.SESSION_SECRET_KEY,
    { expiresIn: '7d' }
  );

  try {
    if (redisClient.isOpen) {
      await redisClient.setEx(`accessToken:${user.id}`, 24 * 60 * 60, accessToken);
      await redisClient.setEx(`refreshToken:${user.id}`, 7 * 24 * 60 * 60, refreshToken);
      console.log(`Tokens stored in Redis for user:${user.id}`);
    } else {
      console.warn('Redis not connected, skipping token storage');
    }
  } catch (err) {
    console.error('Error storing tokens in Redis:', err);
  }

  return { accessToken, refreshToken };
};

const validateToken = async (req, res, next) => {
  const accessToken = req.cookies['hstp-access-token'];
  if (!accessToken) {
    return res.status(400).json({ error: 'User not authenticated!' });
  }

  try {
    const validToken = jwt.verify(accessToken, process.env.JWT_SECRET);
    if (redisClient.isOpen) {
      const storedToken = await redisClient.get(`accessToken:${validToken.id}`);
      if (!storedToken || storedToken !== accessToken) {
        return res.status(401).json({ 
          status: false,
          message: 'Invalid or blacklisted access token!' 
        });
      }
    } else {
      console.warn('Redis not connected, skipping token validation');
    }

    req.authenticated = true;
    req.user = { id: validToken.id, email: validToken.email, role: validToken.role || null };
    return next();
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
};

const invalidateToken = async (userId) => {
  try {
    if (redisClient.isOpen) {
      await redisClient.del(`accessToken:${userId}`);
      await redisClient.del(`refreshToken:${userId}`);
      console.log(`Tokens invalidated for user:${userId}`);
    }
  } catch (err) {
    console.error('Error invalidating tokens in Redis:', err);
  }
};

module.exports = { createToken, validateToken, invalidateToken, redisClient };