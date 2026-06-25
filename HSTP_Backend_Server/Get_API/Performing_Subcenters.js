const express = require('express');
const executeQuery = require('../models/executeQuery');
const router = express.Router();
const dotenv = require('dotenv');
dotenv.config();
const cacheWithFallback = require('../Controller/cacheWithFallback');;

exports.performing_subcenter = async (req, res) => {
  try {

    const { state_id, district_id, district_ids, quarter } = req.body;

    // Normalize district_ids (accept district_id or district_ids)
    const districts = Array.isArray(district_id) ? district_id : Array.isArray(district_ids) ? district_ids : [];

    // Validate inputs
    if (!state_id || (typeof state_id !== 'string' && typeof state_id !== 'number')) {
      return res.status(400).json({
        status: false,
        error: 'state_id must be a non-empty string or number'
      });
    }
    if (!Array.isArray(districts) || districts.length === 0) {
      return res.status(400).json({
        status: false,
        error: 'district_id or district_ids must be a non-empty array'
      });
    }
    if (quarter && typeof quarter !== 'string') {
      return res.status(400).json({
        status: false,
        error: 'quarter must be a string if provided'
      });
    }

    // Validate district IDs
    const validDistrictIds = districts.map(id => String(id)).filter(id => id && (typeof id === 'string' || typeof id === 'number'));
    if (validDistrictIds.length !== districts.length) {
      return res.status(400).json({
        status: false,
        error: 'All district IDs must be non-empty strings or numbers'
      });
    }

    // Prepare placeholders for district_ids
    const placeholders = validDistrictIds.map(() => '?').join(',');

    // Prepare quarter value
    const quarterValue = quarter || 'Till-Q1-2025'; // Default to 'Till-Q1-2025' if not provided
    const params = [quarterValue, String(state_id), ...validDistrictIds];

    const userId = req.session.userData?.id;
    // ✅ Create a consistent cache key based on state_id, district_ids, and quarter
    const cacheKey = `performing_subcenter:${state_id}:${quarterValue}:${validDistrictIds.join(',')}`;
    const ttl = parseInt(process.env.REDIS_TTL_SECONDS);

    // Prepare the query
    const { fromCache, data } = await cacheWithFallback(cacheKey, ttl, async () => {
      const query = `
      SELECT 
        s.state_name,
        d.district_name AS "District",
        t.taluka_name AS "Taluka",
        p.phc_name AS "PHC",
        sc.subcenter_name AS "Subcenter",
        COALESCE(hr.total_enrolled, 0) AS "Total Enrolled"
      FROM health_report hr
      JOIN subcenters sc ON hr.subcenter_id = sc.subcenter_id
      JOIN phcs p ON sc.phc_id = p.phc_id
      JOIN talukas t ON p.taluka_id = t.taluka_id
      JOIN districts d ON t.district_id = d.district_id
      JOIN states s ON d.state_id = s.state_id
      WHERE hr.quarter = ?
        AND s.state_id = ?
        AND d.district_id IN (${placeholders})
      ORDER BY "Total Enrolled" ASC
      LIMIT 50
    `;

      const results = await executeQuery(query, params);
      return results;
    },userId);

    // Send response
    res.status(200).json({
      status: true,
      message: fromCache
        ? 'User Activity Report Data (cache)'
        : 'User Activity Report Data (from DB)',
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