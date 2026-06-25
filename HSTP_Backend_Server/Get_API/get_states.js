const express = require('express');
const dotenv = require('dotenv');
dotenv.config();
const cacheWithFallback = require('../Controller/cacheWithFallback');
const executeQuery = require('../models/executeQuery');

exports.getstates = async (req, res) => {
  try {
    const userId = req.session.userData?.id;
    const ttl = parseInt(process.env.REDIS_TTL_SECONDS);

    const cacheKey = 'states:list'; // unique cache key

    // Use cacheWithFallback to handle caching
    const { fromCache, data } = await cacheWithFallback(cacheKey, ttl,
      async () => {
        const sql = `
      SELECT 
        state_id, 
        state_name,
        total_population
      FROM states`;

        const results = await executeQuery(sql);
        return results;
      },
      userId // Pass userId to track cache key
    );

    // ✅ Send response
    res.status(200).json({
      status: true,
      message: `Get State Names (${fromCache ? 'cache' : 'from DB'})`,
      data: data,
    });

  } catch (error) {
    console.error('Redis/DB Error:', error);
    res.status(500).json({
      status: false,
      message: "Internal Server Error",
      error: error.message
    });
  }
};