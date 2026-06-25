const express = require('express');
const executeQuery = require('../models/executeQuery');
const dotenv = require('dotenv');
dotenv.config();
const cacheWithFallback = require('../Controller/cacheWithFallback');

exports.burden_district_level = async (req, res) => {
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

    // Prepare quarter pattern
    let quarterPattern = null;
    let params = [String(state_id), ...validDistrictIds];

    if (quarter) {
      // Handle specific quarter (e.g., "Q1-2025" or "Till-Q4-2023")
      quarterPattern = `%${String(quarter).toUpperCase().replace('TILL-', '')}%`;
      params.push(quarterPattern);
    }

    const userId = req.session.userData?.id;
    const ttl = parseInt(process.env.REDIS_TTL_SECONDS);

    // ✅ Create a consistent cache key based on state_id, district_ids, and quarter
    const cacheKey = `burden_district_level:${state_id}:${quarterPattern}:${districts.join(',')}`;

    // Use cacheWithFallback to handle caching
    const { fromCache, data } = await cacheWithFallback(cacheKey, ttl,
      async () => {
    const query = `
      SELECT 
        CONCAT(
          'Till ',
          CASE 
            WHEN UPPER(TRIM(SUBSTRING(hr.quarter, 1, 20))) LIKE '%TILL-Q4-2023%' THEN 'Dec'
            WHEN UPPER(TRIM(hr.quarter)) LIKE '%Q1%' THEN 'Jan - Mar'
            WHEN UPPER(TRIM(hr.quarter)) LIKE '%Q2%' THEN 'Apr - Jun'
            WHEN UPPER(TRIM(hr.quarter)) LIKE '%Q3%' THEN 'July - Sep'
            WHEN UPPER(TRIM(hr.quarter)) LIKE '%Q4%' THEN 'Oct - Dec'
            ELSE 'Unknown'
          END,
          ' ',
          CAST(SUBSTRING_INDEX(TRIM(UPPER(hr.quarter)), '-', -1) AS UNSIGNED)
        ) AS "Quarter",
        CAST(SUBSTRING_INDEX(TRIM(UPPER(hr.quarter)), '-', -1) AS UNSIGNED) AS year_part,
        CASE 
          WHEN TRIM(UPPER(hr.quarter)) LIKE '%Q1%' THEN 1
          WHEN TRIM(UPPER(hr.quarter)) LIKE '%Q2%' THEN 2
          WHEN TRIM(UPPER(hr.quarter)) LIKE '%Q3%' THEN 3
          WHEN TRIM(UPPER(hr.quarter)) LIKE '%Q4%' THEN 4
          ELSE 9
        END AS quarter_order,
        d.district_name,
        ROUND(
          (
            COALESCE(SUM(hr.diagnosed_ht), 0) / 
            NULLIF(SUM(hr.screened_ht), 0)
          ) * 100, 
          1
        ) AS hypertension_prevalence,
        ROUND(
          (
            COALESCE(SUM(hr.diagnosed_dm), 0) / 
            NULLIF(SUM(hr.screened_dm), 0)
          ) * 100, 
          1
        ) AS diabetes_prevalence,
        ROUND(
          (
            COALESCE(SUM(hr.diagnosed_bc), 0) /
            NULLIF(SUM(hr.screened_bc), 0)
            * 100000
          ), 
          1
        ) AS breastcancer_prevalence,
        ROUND(
          (
            COALESCE(SUM(hr.diagnosed_cc), 0) /
            NULLIF(SUM(hr.screened_cc), 0)
            * 100000
          ), 
          1
        ) AS cervicalcancer_prevalence,
        ROUND(
          (
            COALESCE(SUM(hr.diagnosed_oc), 0) /
            NULLIF(SUM(hr.screened_oc), 0)
            * 100000
          ), 
          1
        ) AS oralcancer_prevalence,
        COALESCE(SUM(hr.diagnosed_ht), 0) AS ht_cases_count,
        COALESCE(SUM(hr.diagnosed_dm), 0) AS dm_cases_count,
        COALESCE(SUM(hr.diagnosed_bc), 0) AS bc_cases_count,
        COALESCE(SUM(hr.diagnosed_cc), 0) AS cc_cases_count,
        COALESCE(SUM(hr.diagnosed_oc), 0) AS oc_cases_count
      FROM health_report hr
      JOIN subcenters sc ON hr.subcenter_id = sc.subcenter_id
      JOIN phcs p ON sc.phc_id = p.phc_id
      JOIN talukas t ON p.taluka_id = t.taluka_id
      JOIN districts d ON t.district_id = d.district_id
      JOIN states s ON d.state_id = s.state_id
      WHERE hr.quarter IS NOT NULL
        AND s.state_id = ?
        AND d.district_id IN (${placeholders})
        ${quarterPattern ? 'AND TRIM(UPPER(hr.quarter)) LIKE ?' : ''}
        AND t.population > 0
      GROUP BY 
        Quarter,
        year_part,
        quarter_order,
        d.district_name
      ORDER BY 
        year_part,
        quarter_order,
        d.district_name
      LIMIT 5000
    `;

    // Execute the query
    const results = await executeQuery(query, params);
    return results;
      },
      userId // Pass userId to track cache key
    );

    // Send response
    res.status(200).json({
      status: true,
      message: `Burden Report Data District level (${fromCache ? 'cache' : 'from DB'})`,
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