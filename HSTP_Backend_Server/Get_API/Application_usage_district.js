const express = require('express');
const executeQuery = require('../models/executeQuery');
const dotenv = require('dotenv');
dotenv.config();
const cacheWithFallback = require('../Controller/cacheWithFallback');

exports.application_usage_district = async (req, res) => {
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
        error: 'All district IDs must be non-empty strings or numbers',
      });
    }

    // Prepare placeholders
    const placeholders = validDistrictIds.map(() => '?').join(',');

    // Prepare quarter pattern
    let quarterPattern = null;
    let params = [String(state_id).trim(), ...validDistrictIds];

    if (quarter) {
      quarterPattern = `%${String(quarter).toUpperCase().replace('TILL-', '').replace('-', ' ').trim()}%`;
      params.push(quarterPattern);

    }

    const userId = req.session.userData?.id;
    // ✅ Create a consistent cache key based on state_id, district_ids, and quarter
    const cacheKey = `application_usage_district:${state_id}:${quarterPattern}:${validDistrictIds.join(',')}`;
    const ttl = parseInt(process.env.REDIS_TTL_SECONDS);
    
    const { fromCache, data } = await cacheWithFallback(cacheKey, ttl, async () => {
    // Debug data relationships
    const [districtData] = await executeQuery(
      `SELECT district_id, district_name, state_id FROM districts WHERE state_id = ?`,
      [String(state_id).trim()]
    );
    const [talukaData] = await executeQuery(
      `SELECT taluka_id, taluka_name, district_id FROM talukas WHERE district_id IN (${placeholders})`,
      validDistrictIds
    );
    const [phcLinkCount] = await executeQuery(`
      SELECT COUNT(*) AS count FROM user_report_phc urp
      JOIN phcs p ON TRIM(urp.phc_id) = TRIM(p.phc_id)
      WHERE p.taluka_id IN (SELECT taluka_id FROM talukas WHERE district_id IN (${placeholders}))
    `, validDistrictIds);
    const [subcenterLinkCount] = await executeQuery(`
      SELECT COUNT(*) AS count FROM user_report_subcenter urs
      JOIN subcenters sc ON TRIM(urs.subcenter_id) = TRIM(sc.subcenter_id)
      JOIN phcs p ON TRIM(sc.phc_id) = TRIM(p.phc_id)
      WHERE p.taluka_id IN (SELECT taluka_id FROM talukas WHERE district_id IN (${placeholders}))
    `, validDistrictIds);
    const [joinDebug] = await executeQuery(`
      SELECT pd.mapped_facility_id, pd.source, COALESCE(p.phc_id, sc.subcenter_id) AS facility_id, 
             COALESCE(p.taluka_id, p2.taluka_id) AS taluka_id, t.taluka_name, d.district_name
      FROM (
        SELECT phc_id AS mapped_facility_id, 'PHC' AS source FROM user_report_phc
        UNION ALL
        SELECT subcenter_id, 'Subcenter' FROM user_report_subcenter
      ) pd
      LEFT JOIN phcs p ON pd.source = 'PHC' AND TRIM(pd.mapped_facility_id) = TRIM(p.phc_id)
      LEFT JOIN subcenters sc ON pd.source = 'Subcenter' AND TRIM(pd.mapped_facility_id) = TRIM(sc.subcenter_id)
      LEFT JOIN phcs p2 ON TRIM(sc.phc_id) = TRIM(p2.phc_id)
      LEFT JOIN talukas t ON COALESCE(p.taluka_id, p2.taluka_id) = t.taluka_id
      LEFT JOIN districts d ON t.district_id = d.district_id
      WHERE d.district_id IN (${placeholders})
      LIMIT 10
    `, validDistrictIds);

    // Main query

      const query = `
      WITH ur_combined AS (
        SELECT 
            mapped_facility_id,
            active_user_logged_in_once,
            registered_user,
            quarter,
            source
        FROM (
            SELECT facility_id AS mapped_facility_id, active_user_logged_in_once, registered_user, quarter, 'CHC_DH' AS source 
            FROM user_report_chc_dh
            UNION ALL
            SELECT phc_id, active_user_logged_in_once, registered_user, quarter, 'PHC' 
            FROM user_report_phc
            UNION ALL
            SELECT subcenter_id, active_user_logged_in_once, registered_user, quarter, 'Subcenter' 
            FROM user_report_subcenter
        ) uc
        WHERE source IN ('PHC', 'Subcenter')
      ),
      parsed_data AS (
        SELECT 
            mapped_facility_id,
            active_user_logged_in_once,
            registered_user,
            quarter,
            source,
            CAST(RIGHT(SUBSTRING_INDEX(TRIM(quarter), '-', -1), 2) AS UNSIGNED) AS year_part,
            CASE 
                WHEN UPPER(TRIM(SUBSTRING(quarter, 1, 30))) LIKE '%TILL-Q4-2023%' THEN ''
                WHEN UPPER(TRIM(quarter)) LIKE '%Q1%' THEN '1'
                WHEN UPPER(TRIM(quarter)) LIKE '%Q2%' THEN '2'
                WHEN UPPER(TRIM(quarter)) LIKE '%Q3%' THEN '3'
                WHEN UPPER(TRIM(quarter)) LIKE '%Q4%' THEN '4'
                ELSE '9'
            END AS quarter_num,
            CASE 
                WHEN UPPER(TRIM(SUBSTRING(quarter, 1, 30))) LIKE '%TILL-Q4-2023%' THEN 'Till Dec'
                WHEN UPPER(TRIM(quarter)) LIKE '%Q1%' THEN 'Jan-Mar'
                WHEN UPPER(TRIM(quarter)) LIKE '%Q2%' THEN 'Apr-Jun'
                WHEN UPPER(TRIM(quarter)) LIKE '%Q3%' THEN 'Jul-Sep'
                WHEN UPPER(TRIM(quarter)) LIKE '%Q4%' THEN 'Oct-Dec'
                ELSE 'Unknown'
            END AS quarter_label
        FROM ur_combined
      )
      SELECT 
          CONCAT(
              pd.year_part, '-',
              CASE WHEN pd.quarter_num = 0 THEN '' ELSE pd.quarter_num END,
              '',
              pd.quarter_label
          ) AS quarter_with_year,
          pd.year_part,
          d.district_name AS "District Name",
          SUM(pd.registered_user) AS total_registered_users,
          SUM(pd.active_user_logged_in_once) AS total_active_users,
          ROUND(
              SUM(pd.active_user_logged_in_once) * 100.0 / 
              NULLIF(SUM(pd.registered_user), 0), 
              1
          ) AS active_user_percentage
      FROM parsed_data pd
      LEFT JOIN phcs p ON pd.source = 'PHC' AND TRIM(pd.mapped_facility_id) = TRIM(p.phc_id)
      LEFT JOIN subcenters sc ON pd.source = 'Subcenter' AND TRIM(pd.mapped_facility_id) = TRIM(sc.subcenter_id)
      LEFT JOIN phcs p2 ON TRIM(sc.phc_id) = TRIM(p2.phc_id)
      LEFT JOIN talukas t ON COALESCE(p.taluka_id, p2.taluka_id) = t.taluka_id
      LEFT JOIN districts d ON t.district_id = d.district_id
      WHERE d.district_id IN (${placeholders})
        ${quarterPattern ? 'AND TRIM(UPPER(ur_combined.quarter)) LIKE ?' : ''}
        AND EXISTS (
            SELECT 1 
            FROM states s 
            WHERE s.state_id = ?
            AND s.state_id = d.state_id
        )
      GROUP BY 
          pd.quarter, pd.year_part, pd.quarter_num, pd.quarter_label, 
          d.district_name
      ORDER BY 
          pd.year_part, pd.quarter_num, d.district_name;
    `;

    // Update params for EXISTS clause
    params = quarter ? [...validDistrictIds, quarterPattern, String(state_id).trim()] : [...validDistrictIds, String(state_id).trim()];
  
      const results = await executeQuery(query, params);
      return results;
    },userId);
    // Send response
    res.status(200).json({
      success: true,
      message: fromCache
        ? 'User Activity Report Data by District (cache)'
        : 'User Activity Report Data by District (from DB)',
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