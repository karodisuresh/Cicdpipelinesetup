const express = require('express');
const executeQuery = require('../models/executeQuery');
const dotenv = require('dotenv');
dotenv.config();
const cacheWithFallback = require('../Controller/cacheWithFallback');

exports.health_infrastructure = async (req, res) => {
  try {
    // console.log('Request body:', req.body); // Debug log
    const { state_id } = req.params;

    // Convert state_id to number and validate
    const stateIdNum = Number(state_id);
    if (!Number.isInteger(stateIdNum) || stateIdNum <= 0) {
      return res.status(400).json({
        success: false,
        error: 'state_id must be a positive integer'
      });
    }

    const userId = req.session.userData?.id;
    const ttl = parseInt(process.env.REDIS_TTL_SECONDS);
    // ✅ Create a consistent cache key based on district_ids
    const cacheKey = `health_infrastructure:${stateIdNum}`;

    // Use cacheWithFallback to handle caching
    const { fromCache, data } = await cacheWithFallback(cacheKey, ttl,
      async () => {
        const query = `
      SELECT 
        state_district AS "State District",
        SUM(sub_centers_rural + sub_centers_urban) AS "Sub Centers",
        SUM(phc_rural + phc_urban) AS "PHC",
        SUM(chc_rural + chc_urban ) AS "CHC",
        dh AS "DH",
        sdh AS "SDH",
        mc AS "MC"
      FROM health_infrastructure
      WHERE state_id = ?
      GROUP BY state_district, sdh, dh, mc
    `;

        // Execute the query with the provided state_id
        const results = await executeQuery(query, [stateIdNum]);
        return results;
      },
      userId // Pass userId to track cache key
    );

    // Send the response
    res.json({
      status: true,
      message: `Health Infrastructure Report Data (${fromCache ? 'cache' : 'from DB'})`,
      data: data
    });
  } catch (error) {
    console.error('Error executing query:', error);
    res.status(500).json({
      status: false,
      message: 'Internal server error'
    });
  }
}