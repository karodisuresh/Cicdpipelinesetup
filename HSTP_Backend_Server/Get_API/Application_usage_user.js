const express = require('express');
const executeQuery = require('../models/executeQuery');
const dotenv = require('dotenv');
dotenv.config();
const cacheWithFallback = require('../Controller/cacheWithFallback');

exports.application_usage_user = async (req, res) => {
  try {
    const { state_id, district_id, district_ids, quarter } = req.body;

    // Normalize district_ids
    const districts = Array.isArray(district_id)
      ? district_id
      : Array.isArray(district_ids)
        ? district_ids
        : [];

    // Validate inputs
    if (!state_id || (typeof state_id !== 'string' && typeof state_id !== 'number')) {
      return res.status(400).json({
        success: false,
        error: 'state_id must be a non-empty string or number',
      });
    }
    if (!Array.isArray(districts) || districts.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'district_id or district_ids must be a non-empty array',
      });
    }
    if (quarter && typeof quarter !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'quarter must be a string if provided',
      });
    }

    // Validate and trim district IDs
    const validDistrictIds = districts
      .map(id => (id ? String(id).trim() : null))
      .filter(id => id !== null);
    if (validDistrictIds.length !== districts.length) {
      return res.status(400).json({
        success: false,
        error: 'All district_ids must be non-empty strings or numbers',
      });
    }

    // Prepare placeholders
    const placeholders = validDistrictIds.map(() => '?').join(',');

    // Prepare quarter filter
    let quarterPattern = '';
    let params = [];
    if (quarter) {
      quarterPattern = ' AND TRIM(UPPER(quarter)) LIKE ?';
      const pattern = `%${String(quarter).toUpperCase().replace('TILL-', '').replace('-', ' ').trim()}%`;
      params.push(pattern);
      //   console.log('Quarter pattern:', pattern);
    }

    const userId = req.session.userData?.id;
    // ✅ Create a consistent cache key based on state_id, district_ids, and quarter
    const cacheKey = `application_usage_user:${state_id}:${quarterPattern}:${validDistrictIds.join(',')}`;
    const ttl = parseInt(process.env.REDIS_TTL_SECONDS);

    // Main query
    const { fromCache, data } = await cacheWithFallback(cacheKey, ttl, async () => {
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
    CASE 
        WHEN ed.quarter_num = 0 THEN CONCAT(LPAD(ed.year_part, 2, '0'), ' ', ed.quarter_label)
        ELSE CONCAT(LPAD(ed.year_part, 2, '0'), ' ', ed.quarter_num, ' ', ed.quarter_label)
    END AS quarter_with_year,

    ed.year_part,
    ur.user_role,

    SUM(COALESCE(ed.registered_user, 0)) AS total_registered_users,
    SUM(COALESCE(ed.active_user_logged_in_once, 0)) AS total_active_users,

    CAST(
    ROUND(
        SUM(COALESCE(ed.active_user_logged_in_once, 0)) * 100.0 /
        NULLIF(SUM(COALESCE(ed.registered_user, 0)), 0), 
        1
    ) AS DECIMAL(5,1)
) AS active_user_percentage,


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
        ${quarterPattern ? 'AND TRIM(UPPER(ur_combined.quarter)) LIKE ?' : ''}

GROUP BY 
    ed.quarter, ed.year_part, quarter_sort_key, ur.user_role

UNION ALL

-- Subcenter
SELECT 
    CASE 
        WHEN ed.quarter_num = 0 THEN CONCAT(LPAD(ed.year_part, 2, '0'), ' ', ed.quarter_label)
        ELSE CONCAT(LPAD(ed.year_part, 2, '0'), ' ', ed.quarter_num, ' ', ed.quarter_label)
    END AS quarter_with_year,

    ed.year_part,
    ur.user_role,

    SUM(COALESCE(ed.registered_user, 0)) AS total_registered_users,
    SUM(COALESCE(ed.active_user_logged_in_once, 0)) AS total_active_users,

    CAST(
    ROUND(
        SUM(COALESCE(ed.active_user_logged_in_once, 0)) * 100.0 /
        NULLIF(SUM(COALESCE(ed.registered_user, 0)), 0), 
        1
    ) AS DECIMAL(5,1)
) AS active_user_percentage,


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
        ${quarterPattern ? 'AND TRIM(UPPER(ur_combined.quarter)) LIKE ?' : ''}

GROUP BY 
    ed.quarter, ed.year_part, quarter_sort_key,ur.user_role

ORDER BY 
    quarter_sort_key, user_role
    `;

      if (quarter) {
        params = [
          String(state_id).trim(), ...validDistrictIds, params[0], // PHC part
          String(state_id).trim(), ...validDistrictIds, params[0]  // Subcenter part
        ];
      } else {
        params = [
          String(state_id).trim(), ...validDistrictIds, // PHC part
          String(state_id).trim(), ...validDistrictIds  // Subcenter part
        ];
      }

      const results = await executeQuery(query, params);
      return results;
    },userId);
    // Send response
    res.status(200).json({
      success: true,
      message: fromCache
        ? 'User Activity Report Data by Role (cache)'
        : 'User Activity Report Data by Role (from DB)',
      data: data,
    });
  } catch (error) {
    console.error('Error executing query:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal Server Error',
      error: error.message,
    });
  }
};