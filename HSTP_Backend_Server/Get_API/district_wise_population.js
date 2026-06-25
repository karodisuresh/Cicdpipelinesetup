const express = require('express');
const dotenv = require('dotenv');
dotenv.config();
const cacheWithFallback = require('../Controller/cacheWithFallback');
const executeQuery = require('../models/executeQuery');

// API endpoint to fetch district data
exports.district_wise_population = async (req, res) => {
  try {
    const { district_ids } = req.body;

    // Validate input
    if (!Array.isArray(district_ids) || district_ids.length === 0) {
      return res.status(400).json({
        status: false,
        error: 'district_ids must be a non-empty array'
      });

    }
    // Sanitize and prepare the query
    const placeholders = district_ids.map(() => '?').join(',');

    const userId = req.session.userData?.id;
    const ttl = parseInt(process.env.REDIS_TTL_SECONDS);

    // ✅ Create a consistent cache key based on district_ids
    const cacheKey = `district_population:${district_ids.sort().join(',')}`;

    // Use cacheWithFallback to handle caching
    const { fromCache, data } = await cacheWithFallback(cacheKey, ttl,
      async () => {
        const query = `
      SELECT 
        district_name AS "District Name",
      CONCAT(ROUND(total_population / 100000, 2), ' lakhs') AS "Total Population"
      FROM districts 
      WHERE district_id IN (${placeholders}) 
    `;

        // Execute the query with the provided district IDs
        const results = await executeQuery(query, district_ids);
        return results;
      },
      userId // Pass userId to track cache key
    );

    // Send the response
    res.status(200).json({
      status: true,
      message: `Data District Wise Population (${fromCache ? 'cache' : 'from DB'})`,
      data: data
    }
    );
  } catch (error) {
    console.error('Error executing query:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
}

