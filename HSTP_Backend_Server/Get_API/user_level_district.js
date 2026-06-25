const express = require('express');
const executeQuery = require('../models/executeQuery');
const dotenv = require('dotenv');
dotenv.config();
const cacheWithFallback = require('../Controller/cacheWithFallback');

exports.user_level_district = async (req, res) => {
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

    // Prepare quarter value (map 'Till-Q1-2025' to 'Q1-2025')
    const quarterValue = quarter ? String(quarter).toUpperCase().replace('TILL-', '') : null;

    const userId = req.session.userData?.id;
    const ttl = parseInt(process.env.REDIS_TTL_SECONDS);
    // ✅ Create a consistent cache key based on state_id, district_ids, and quarter
    const cacheKey = `user_level_district:${state_id}:${quarterValue}:${districts.join(',')}`;

    // Use cacheWithFallback to handle caching
    const { fromCache, data } = await cacheWithFallback(cacheKey, ttl,
      async () => {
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
        ) AS "Quarter",
        pd.year_part AS "Year",
        d.district_name AS "District Name",
        SUM(pd.registered_user) AS "Total Registered Users",
        SUM(pd.active_user_logged_in_once) AS "Total Active Users",
        ROUND(
          SUM(pd.active_user_logged_in_once) * 100.0 / 
          NULLIF(SUM(pd.registered_user), 0), 
          1
        ) AS "Active User Percentage"
      FROM parsed_data pd
      LEFT JOIN (
        SELECT sc.subcenter_id, p.taluka_id
        FROM subcenters sc
        JOIN phcs p ON sc.phc_id = p.phc_id
        UNION
        SELECT phc_id, taluka_id
        FROM phcs
      ) f ON pd.mapped_facility_id = f.subcenter_id AND pd.source IN ('PHC', 'Subcenter')
      LEFT JOIN talukas t ON f.taluka_id = t.taluka_id
      LEFT JOIN districts d ON t.district_id = d.district_id
      WHERE d.district_id IN (${placeholders})
        AND EXISTS (
          SELECT 1 
          FROM states s 
          WHERE s.state_id = ?
          AND s.state_id = d.state_id
        )
        ${quarterValue ? 'AND TRIM(UPPER(pd.quarter)) = ?' : ''}
      GROUP BY 
        pd.quarter, pd.year_part, pd.quarter_num, pd.quarter_label, 
        d.district_name
      ORDER BY 
        pd.year_part, pd.quarter_num, d.district_name
    `;

        // Prepare query parameters
        const params = quarterValue
          ? [...validDistrictIds, String(state_id), quarterValue]
          : [...validDistrictIds, String(state_id)];

        // Execute the query
        const results = await executeQuery(query, params);

        return results;
      },
      userId // Pass userId to track cache key
    );

    res.status(200).json({
      status: true,
      message: `User Activity Data District Level (${fromCache ? 'cache' : 'from DB'})`,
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