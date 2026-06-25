const express = require('express');
const executeQuery = require('../models/executeQuery');
const dotenv = require('dotenv');
dotenv.config();
const cacheWithFallback = require('../Controller/cacheWithFallback');

exports.staff_training = async (req, res) => {
  try {
    // console.log('Request body:', req.body); // Debug log
    const { state_id } = req.params;

    // Validate state_id (accept string or number)
    if (!state_id || (typeof state_id !== 'string' && typeof state_id !== 'number')) {
      return res.status(400).json({
        success: false,
        error: 'state_id must be a non-empty string or number'
      });
    }

    const userId = req.session.userData?.id;
    const ttl = parseInt(process.env.REDIS_TTL_SECONDS);
    // ✅ Create a consistent cache key based on district_ids
    const cacheKey = `staff_training:${state_id}`;

    // Use cacheWithFallback to handle caching
    const { fromCache, data } = await cacheWithFallback(cacheKey, ttl,
      async () => {
        const query = `
      SELECT 
        ts.district AS "District",
        COALESCE(ROUND((ts.anm / NULLIF(asf.total_anms, 0)) * 100, 1), 0) AS "ANM Trained %",
        COALESCE(ROUND((ts.cho / NULLIF(asf.total_chos, 0)) * 100, 1), 0) AS "CHO Trained %",
        COALESCE(ROUND((ts.mpw / NULLIF(asf.total_mpws, 0)) * 100, 1), 0) AS "MPW Trained %",
        COALESCE(ROUND((ts.mo / NULLIF(asf.total_mos, 0)) * 100, 1), 0) AS "MO Trained %",
        COALESCE(ROUND((ts.sn / NULLIF(asf.total_staff_nurse, 0)) * 100, 1), 0) AS "SN Trained %",
        COALESCE(ROUND((ts.deo / NULLIF(asf.total_deos, 0)) * 100, 1), 0) AS "DEO Trained %"
      FROM training_staff ts
      JOIN available_staff asf
        ON ts.district = asf.state_district
      WHERE ts.state_id = ? AND asf.state_id = ?
    `;

        // Execute the query with state_id for both conditions
        const results = await executeQuery(query, [state_id, state_id]);
        return results;
      },
      userId // Pass userId to track cache key
    );

    res.json({
      success: true,
      message: `Training Staff Report Data (${fromCache ? 'cache' : 'from DB'})`,
      data: data
    });
  } catch (error) {
    console.error('Error executing query:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};