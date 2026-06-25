const express = require('express');
const executeQuery = require('../models/executeQuery');
const dotenv = require('dotenv');
dotenv.config();
const cacheWithFallback = require('../Controller/cacheWithFallback');

exports.lowest_diagnosis_phc = async (req, res) => {
  try {
    // console.log('Request body:', req.body); // Debug log
    const { state_id, district_ids, quarter } = req.body;

    // Validate inputs
    if (!state_id || (typeof state_id !== 'string' && typeof state_id !== 'number')) {
      return res.status(400).json({
        status: false,
        error: 'state_id must be a non-empty string or number'
      });
    }
    if (!Array.isArray(district_ids) || district_ids.length === 0) {
      return res.status(400).json({
        status: false,
        error: 'district_ids must be a non-empty array'
      });
    }
    if (!quarter || typeof quarter !== 'string') {
      return res.status(400).json({
        status: false,
        error: 'quarter must be a non-empty string'
      });
    }

    // Validate district_ids
    const validDistrictIds = district_ids.map(id => String(id)).filter(id => id && (typeof id === 'string' || typeof id === 'number'));
    if (validDistrictIds.length !== district_ids.length) {
      return res.status(400).json({
        status: false,
        error: 'All district_ids must be non-empty strings or numbers'
      });
    }

    // Prepare placeholders for district_ids
    const placeholders = validDistrictIds.map(() => '?').join(',');

    const userId = req.session.userData?.id;
    const ttl = parseInt(process.env.REDIS_TTL_SECONDS);
    // ✅ Create a consistent cache key based on state_id, district_ids, and quarter
    const cacheKey = `lowest_diagnosis_phc:${state_id}:${quarter}:${district_ids.join(',')}`;

    // Use cacheWithFallback to handle caching
    const { fromCache, data } = await cacheWithFallback(cacheKey, ttl,
      async () => {
        const query = `
      SELECT 
        s.state_name AS "State Name",
        d.district_name AS "District",
        t.taluka_name AS "Taluka",
        p.phc_name AS "PHC",
        SUM(COALESCE(hr.total_diagnosed, 0)) AS "Total Diagnosed"
      FROM health_report hr
      JOIN subcenters sc ON hr.subcenter_id = sc.subcenter_id
      JOIN phcs p ON sc.phc_id = p.phc_id
      JOIN talukas t ON p.taluka_id = t.taluka_id
      JOIN districts d ON t.district_id = d.district_id
      JOIN states s ON d.state_id = s.state_id
      WHERE hr.quarter = ?
        AND s.state_id = ?
        AND d.district_id IN (${placeholders})
      GROUP BY 
        s.state_name,
        d.district_name,
        t.taluka_name,
        p.phc_name
      ORDER BY 
        "Total Diagnosed" ASC
      LIMIT 50
    `;

        // Execute the query
        const results = await executeQuery(query, [quarter, String(state_id), ...validDistrictIds]);

        return results;
      },
      userId // Pass userId to track cache key
    );

    res.status(200).json({
      status: true,
      message: `Lowest Diagnosed Data PHC (${fromCache ? 'cache' : 'from DB'})`,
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
