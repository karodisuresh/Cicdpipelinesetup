const express = require('express');
const dotenv = require('dotenv');
dotenv.config();
const cacheWithFallback = require('../Controller/cacheWithFallback');
const executeQuery = require('../models/executeQuery');

// API endpoint to get districts by state_id
exports.getDistrictsByState = async (req, res) => {
  try {
    // Extract state_id from request body
    const { state_id } = req.params;

    // Validate state_id
    if (!state_id || (typeof state_id !== 'string' && typeof state_id !== 'number')) {
      return res.status(400).json({
        status: false,
        error: 'state_id must be a non-empty string or number'
      });
    }

    const userId = req.session.userData?.id;
    const ttl = parseInt(process.env.REDIS_TTL_SECONDS);

    // ✅ Create a consistent cache key based on district_ids
    const cacheKey = `getdistrictsbystate:${state_id}`;

    // Use cacheWithFallback to handle caching
    const { fromCache, data } = await cacheWithFallback(cacheKey, ttl,
      async () => {
        const sql = `
      SELECT 
        district_id, 
        district_name,
        state_id
      FROM districts
      WHERE state_id = ?
    `;
        const params = [String(state_id)];

        // Execute the query
        const results = await executeQuery(sql, params);
        return results;
      },
      userId // Pass userId to track cache key
    );

    // Send response
    res.status(200).json({
      status: true,
      message: `Districts for State Report Data (${fromCache ? 'cache' : 'from DB'})`,
      data: data
    });
  } catch (error) {
    console.error('Error executing query:', error);
    res.status(500).json({
      status: false,
      message: "Internal Server Error"
    });
  }
};