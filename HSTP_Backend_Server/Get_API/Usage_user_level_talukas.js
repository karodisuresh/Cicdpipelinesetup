const express = require('express');
const executeQuery = require('../models/executeQuery');
const dotenv = require('dotenv');
dotenv.config();
const cacheWithFallback = require('../Controller/cacheWithFallback');

exports.user_level_talukas = async (req, res) => {
  try {
    // console.log('Request body:', req.body); // Debug log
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

    // Prepare quarter pattern (e.g., 'Q1-2025' for 'Till-Q1-2025')
    const quarterPattern = quarter ? `%${String(quarter).toUpperCase().replace('TILL-', '')}%` : '%';

    const userId = req.session.userData?.id;
    const ttl = parseInt(process.env.REDIS_TTL_SECONDS);
    // ✅ Create a consistent cache key based on state_id, district_id, and quarter
        const cacheKey = `user_level_talukas:${state_id}:${district_id}:${district_ids}:${quarter}`;

// Use cacheWithFallback to handle caching
    const { fromCache, data } = await cacheWithFallback(cacheKey, ttl,
      async () => {
    const query = `
      WITH ur_combined AS (
        SELECT 
          urc.facility_id AS mapped_facility_id,
          urc.user_role_id,
          urc.active_user_logged_in_once,
          urc.registered_user,
          urc.quarter,
          'CHC_DH' AS source
        FROM user_report_chc_dh urc
        UNION ALL
        SELECT 
          urp.phc_id AS mapped_facility_id,
          urp.user_role_id,
          urp.active_user_logged_in_once,
          urp.registered_user,
          urp.quarter,
          'PHC' AS source
        FROM user_report_phc urp
        UNION ALL
        SELECT 
          urs.subcenter_id AS mapped_facility_id,
          urs.user_role_id,
          urs.active_user_logged_in_once,
          urs.registered_user,
          urs.quarter,
          'Subcenter' AS source
        FROM user_report_subcenter urs
      ),
      parsed_data AS (
        SELECT 
          uc.*,
          TRIM(UPPER(uc.quarter)) AS cleaned_quarter,
          CAST(RIGHT(SUBSTRING_INDEX(TRIM(uc.quarter), '-', -1), 2) AS UNSIGNED) AS year_part
        FROM ur_combined uc
      ),
      enhanced_data AS (
        SELECT 
          pd.*,
          CASE 
            WHEN cleaned_quarter LIKE '%TILL-Q4-2023%' THEN 0
            WHEN cleaned_quarter LIKE '%Q1%' THEN 1
            WHEN cleaned_quarter LIKE '%Q2%' THEN 2
            WHEN cleaned_quarter LIKE '%Q3%' THEN 3
            WHEN cleaned_quarter LIKE '%Q4%' THEN 4
            ELSE 9
          END AS quarter_num,
          CASE 
            WHEN cleaned_quarter LIKE '%TILL-Q4-2023%' THEN 'Till Dec'
            WHEN cleaned_quarter LIKE '%Q1%' THEN 'Jan-Mar'
            WHEN cleaned_quarter LIKE '%Q2%' THEN 'Apr-Jun'
            WHEN cleaned_quarter LIKE '%Q3%' THEN 'Jul-Sep'
            WHEN cleaned_quarter LIKE '%Q4%' THEN 'Oct-Dec'
            ELSE 'Unknown'
          END AS quarter_label
        FROM parsed_data pd
      )
      -- PHC
      SELECT 
        d.district_id AS "District ID",
        d.district_name AS "District",
        CASE 
          WHEN ed.quarter_num = 0 THEN CONCAT(LPAD(ed.year_part, 2, '0'), ' ', ed.quarter_label)
          ELSE CONCAT(LPAD(ed.year_part, 2, '0'), ' ', ed.quarter_num, ' ', ed.quarter_label)
        END AS "Quarter",
        ed.year_part AS "Year",
        ur.user_role AS "User Role",
        SUM(COALESCE(ed.registered_user, 0)) AS "Total Registered Users",
        SUM(COALESCE(ed.active_user_logged_in_once, 0)) AS "Total Active Users",
        CAST(
          ROUND(
            SUM(COALESCE(ed.active_user_logged_in_once, 0)) * 100.0 /
            NULLIF(SUM(COALESCE(ed.registered_user, 0)), 0), 
            1
          ) AS DECIMAL(5,1)
        ) AS "Active User Percentage",
        ed.year_part * 10 + ed.quarter_num AS quarter_sort_key
      FROM enhanced_data ed
      JOIN user_roles ur ON ur.user_role_id = ed.user_role_id
      LEFT JOIN phcs p ON ed.source = 'PHC' AND ed.mapped_facility_id = p.phc_id
      LEFT JOIN talukas t ON p.taluka_id = t.taluka_id
      LEFT JOIN districts d ON t.district_id = d.district_id
      LEFT JOIN states s ON d.state_id = s.state_id
      WHERE ed.source = 'PHC'
        AND s.state_id = ?
        AND d.district_id IN (${placeholders})
        ${quarter ? 'AND TRIM(UPPER(ed.quarter)) LIKE ?' : ''}
      GROUP BY 
        d.district_id, d.district_name,
        ed.quarter, ed.year_part, quarter_sort_key, ur.user_role
      UNION ALL
      -- Subcenter
      SELECT 
        d.district_id AS "District ID",
        d.district_name AS "District",
        CASE 
          WHEN ed.quarter_num = 0 THEN CONCAT(LPAD(ed.year_part, 2, '0'), ' ', ed.quarter_label)
          ELSE CONCAT(LPAD(ed.year_part, 2, '0'), ' ', ed.quarter_num, ' ', ed.quarter_label)
        END AS "Quarter",
        ed.year_part AS "Year",
        ur.user_role AS "User Role",
        SUM(COALESCE(ed.registered_user, 0)) AS "Total Registered Users",
        SUM(COALESCE(ed.active_user_logged_in_once, 0)) AS "Total Active Users",
        CAST(
          ROUND(
            SUM(COALESCE(ed.active_user_logged_in_once, 0)) * 100.0 /
            NULLIF(SUM(COALESCE(ed.registered_user, 0)), 0), 
            1
          ) AS DECIMAL(5,1)
        ) AS "Active User Percentage",
        ed.year_part * 10 + ed.quarter_num AS quarter_sort_key
      FROM enhanced_data ed
      JOIN user_roles ur ON ur.user_role_id = ed.user_role_id
      LEFT JOIN subcenters sc ON ed.source = 'Subcenter' AND ed.mapped_facility_id = sc.subcenter_id
      LEFT JOIN phcs p ON sc.phc_id = p.phc_id
      LEFT JOIN talukas t ON p.taluka_id = t.taluka_id
      LEFT JOIN districts d ON t.district_id = d.district_id
      LEFT JOIN states s ON d.state_id = s.state_id
      WHERE ed.source = 'Subcenter'
        AND s.state_id = ?
        AND d.district_id IN (${placeholders})
        ${quarter ? 'AND TRIM(UPPER(ed.quarter)) LIKE ?' : ''}
      GROUP BY 
        d.district_id, d.district_name,
        ed.quarter, ed.year_part, quarter_sort_key, ur.user_role
      ORDER BY 
        "District ID",
        quarter_sort_key,
        "User Role"
    `;

    // Prepare query parameters
    const params = quarter
      ? [String(state_id), ...validDistrictIds, quarterPattern, String(state_id), ...validDistrictIds, quarterPattern]
      : [String(state_id), ...validDistrictIds, String(state_id), ...validDistrictIds];

    // Execute the query
    const results = await executeQuery(query, params);

    return results;
      },
      userId // Pass userId to track cache key
    );

    res.status(200).json({
      status: true,
      message: `Usage User Activity Data Talukas Level (${fromCache ? 'cache' : 'from DB'})`,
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
