const express = require('express');
const executeQuery = require('../models/executeQuery');
const router = express.Router();
const dotenv = require('dotenv');
dotenv.config();
const cacheWithFallback = require('../Controller/cacheWithFallback');

exports.appilcation_usage = async (req, res) => {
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
    // ✅ Create a consistent cache key based on state_id, district_ids, and quarter
    const cacheKey = `appilcation_usage:${state_id}:${quarterPattern}:${validDistrictIds.join(',')}`;
    const ttl = parseInt(process.env.REDIS_TTL_SECONDS);

    // Prepare the query
    const { fromCache, data } = await cacheWithFallback(cacheKey, ttl, async () => {
      const query = `
      SELECT 
        CONCAT(
          CAST(SUBSTRING_INDEX(TRIM(ur_combined.quarter), '-', -1) AS UNSIGNED),
          ' - ',
          CASE 
            WHEN UPPER(TRIM(SUBSTRING(ur_combined.quarter, 1, 30))) LIKE '%TILL-Q4-2023%' THEN ''
            WHEN UPPER(TRIM(ur_combined.quarter)) LIKE '%Q1%' THEN '1'
            WHEN UPPER(TRIM(ur_combined.quarter)) LIKE '%Q2%' THEN '2'
            WHEN UPPER(TRIM(ur_combined.quarter)) LIKE '%Q3%' THEN '3'
            WHEN UPPER(TRIM(ur_combined.quarter)) LIKE '%Q4%' THEN '4'
            ELSE '9'
          END,
          '   ',
          CASE 
            WHEN UPPER(TRIM(SUBSTRING(ur_combined.quarter, 1, 30))) LIKE '%TILL-Q4-2023%' THEN 'Till-Dec'
            WHEN UPPER(TRIM(ur_combined.quarter)) LIKE '%Q1%' THEN 'Jan-Mar'
            WHEN UPPER(TRIM(ur_combined.quarter)) LIKE '%Q2%' THEN 'Apr-Jun'
            WHEN UPPER(TRIM(ur_combined.quarter)) LIKE '%Q3%' THEN 'Jul-Sep'
            WHEN UPPER(TRIM(ur_combined.quarter)) LIKE '%Q4%' THEN 'Oct-Dec'
            ELSE 'Unknown'
          END
        ) AS quarter_with_year,
        CAST(SUBSTRING_INDEX(TRIM(ur_combined.quarter), '-', -1) AS UNSIGNED) AS year_part,
        d.district_name AS "District Name",
        t.taluka_name AS "Taluka Name",
        COALESCE(p.phc_name, 'N/A') AS "Facility Name",
        ur.user_role,
        SUM(COALESCE(ur_combined.registered_user, 0)) AS total_registered_users,
        SUM(COALESCE(ur_combined.active_user_logged_in_once, 0)) AS total_active_users,
        ROUND(
          SUM(COALESCE(ur_combined.active_user_logged_in_once, 0)) * 100.0 /
          NULLIF(SUM(COALESCE(ur_combined.registered_user, 0)), 0), 
          2
        ) AS active_user_percentage,
        CAST(SUBSTRING_INDEX(TRIM(UPPER(ur_combined.quarter)), '-', -1) AS UNSIGNED) * 10 +
          CASE 
            WHEN UPPER(TRIM(SUBSTRING(ur_combined.quarter, 1, 30))) LIKE '%TILL-OCTOBER-DECEMBER-2023%' THEN 0
            WHEN UPPER(TRIM(ur_combined.quarter)) LIKE '%Q1%' THEN 1
            WHEN UPPER(TRIM(ur_combined.quarter)) LIKE '%Q2%' THEN 2
            WHEN UPPER(TRIM(ur_combined.quarter)) LIKE '%Q3%' THEN 3
            WHEN UPPER(TRIM(ur_combined.quarter)) LIKE '%Q4%' THEN 4
            ELSE 9
          END AS quarter_sort_key
      FROM (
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
          p.phc_id AS mapped_facility_id,
          urp.user_role_id,
          urp.active_user_logged_in_once,
          urp.registered_user,
          urp.quarter,
          'PHC' AS source
        FROM user_report_phc urp
        JOIN phcs p ON urp.phc_id = p.phc_id
        UNION ALL
        SELECT 
          sc.subcenter_id AS mapped_facility_id,
          urs.user_role_id,
          urs.active_user_logged_in_once,
          urs.registered_user,
          urs.quarter,
          'Subcenter' AS source
        FROM user_report_subcenter urs
        JOIN subcenters sc ON urs.subcenter_id = sc.subcenter_id
      ) ur_combined
      JOIN user_roles ur ON ur.user_role_id = ur_combined.user_role_id
      LEFT JOIN subcenters sc ON ur_combined.source = 'Subcenter' AND ur_combined.mapped_facility_id = sc.subcenter_id
      LEFT JOIN phcs p ON 
        (ur_combined.source = 'PHC' AND ur_combined.mapped_facility_id = p.phc_id)
        OR (ur_combined.source = 'Subcenter' AND sc.phc_id = p.phc_id)
      LEFT JOIN talukas t ON p.taluka_id = t.taluka_id
      LEFT JOIN districts d ON t.district_id = d.district_id
      LEFT JOIN states s ON d.state_id = s.state_id
      WHERE s.state_id = ?
        AND d.district_id IN (${placeholders})
        ${quarterPattern ? 'AND TRIM(UPPER(ur_combined.quarter)) LIKE ?' : ''}
      GROUP BY 
        ur_combined.quarter,
        year_part,
        quarter_sort_key,
        d.district_name,
        t.taluka_name,
        p.phc_name,
        ur.user_role
      ORDER BY 
        year_part,
        quarter_sort_key,
        d.district_name,
        t.taluka_name,
        p.phc_name,
        ur.user_role
    `;


      // Execute the query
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