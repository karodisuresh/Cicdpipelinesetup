const express = require('express');
const executeQuery = require('../models/executeQuery');
const router = express.Router();
const dotenv = require('dotenv');
dotenv.config();
const cacheWithFallback = require('../Controller/cacheWithFallback');

exports.programAnalysis2_taluka = async (req, res) => {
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
    const cacheKey = `programAnalysis2_taluka:${state_id}:${quarterPattern}:${validDistrictIds.join(',')}`;
    const ttl = parseInt(process.env.REDIS_TTL_SECONDS);

    // Prepare the query
    const { fromCache, data } = await cacheWithFallback(cacheKey, ttl, async () => {
      const query = `
      SELECT 
    CONCAT(
        'Till ',
        CASE 
            WHEN TRIM(UPPER(quarter)) LIKE '%Till-Q4-2023%' THEN 'Dec'
            WHEN TRIM(UPPER(quarter)) LIKE '%Q1%' THEN 'Jan - Mar'
            WHEN TRIM(UPPER(quarter)) LIKE '%Q2%' THEN 'Apr - Jun'
            WHEN TRIM(UPPER(quarter)) LIKE '%Q3%' THEN 'Jul - Sep'
            WHEN TRIM(UPPER(quarter)) LIKE '%Q4%' THEN 'Oct - Dec'
            ELSE 'Unknown'
        END,
        ' ',
        SUBSTRING_INDEX(TRIM(UPPER(quarter)), '-', -1)
    ) AS "Quarter",

    SUBSTRING_INDEX(TRIM(UPPER(quarter)), '-', -1) AS year_part,

    CASE 
        WHEN TRIM(UPPER(quarter)) LIKE '%Q1%' THEN 1
        WHEN TRIM(UPPER(quarter)) LIKE '%Q2%' THEN 2
        WHEN TRIM(UPPER(quarter)) LIKE '%Q3%' THEN 3
        WHEN TRIM(UPPER(quarter)) LIKE '%Q4%' THEN 4
        ELSE 9
    END AS quarter_order,

    district_name as "District Name",
    taluka_name as "Taluka Name",
    ncd_type as "NCD",
    ROUND(
        (
            COALESCE(SUM(diagnosed), 0) / 
            NULLIF(SUM(screened), 0)
        ) * 100, 
        1
    ) AS diagnosed_vs_screened_percentage,
    ROUND(
        (
            COALESCE(SUM(diagnosed), 0) / 
            NULLIF(SUM(examined), 0)
        ) * 100, 
        1
    ) AS diagnosed_ncd_vs_examined_percentage,
    ROUND(
        (
            COALESCE(SUM(under_treatment), 0) / 
            NULLIF(SUM(diagnosed), 0)
        ) * 100, 
        1
    ) AS under_treatment_vs_diagnosed_percentage,
ROUND(
    (
        SUM(COALESCE(follow_up_adherence_ht, 0) + COALESCE(follow_up_adherence_dm, 0)) / 
        NULLIF(SUM(COALESCE(under_treatment_dm, 0) + COALESCE(under_treatment_ht, 0)), 0)
    ) * 100, 
    1
) AS follow_up_vs_under_treatment_percentage,

ROUND(
    (
        SUM(COALESCE(control_dm, 0) + COALESCE(control_ht, 0)) / 
        NULLIF(SUM(COALESCE(under_treatment_dm, 0) + COALESCE(under_treatment_ht, 0)), 0)
    ) * 100, 
    1
) AS under_control_vs_under_treatment_percentage

FROM (SELECT 
        hr.quarter,
        d.district_name,
        t.taluka_name,
        'Breast Cancer' AS ncd_type,
        hr.diagnosed_bc AS diagnosed,
        hr.screened_bc AS screened,
        hr.examined_bc AS examined,
        hr.under_treatment_bc AS under_treatment,
        0 AS follow_up_adherence_dm,
        0 AS follow_up_adherence_ht,
        0 AS control_dm,
        0 AS control_ht,
        0 AS under_treatment_dm,
        0 AS under_treatment_ht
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

    UNION ALL

    -- Repeat similarly for Oral Cancer, Cervical Cancer, Diabetes Mellitus, Hypertension
    SELECT 
        hr.quarter,
        d.district_name,
        t.taluka_name,
        'Oral Cancer' AS ncd_type,
        hr.diagnosed_oc AS diagnosed,
        hr.screened_oc AS screened,
        hr.examined_oc AS examined,
        hr.under_treatment_oc AS under_treatment,
        0 AS follow_up_adherence_dm,
        0 AS follow_up_adherence_ht,
        0 AS control_dm,
        0 AS control_ht,
        0 AS under_treatment_dm,
        0 AS under_treatment_ht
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

    UNION ALL

    SELECT 
        hr.quarter,
        d.district_name,
        t.taluka_name,
        'Cervical Cancer' AS ncd_type,
        hr.diagnosed_cc AS diagnosed,
        hr.screened_cc AS screened,
        hr.examined_cc AS examined,
        hr.under_treatment_cc AS under_treatment,
        0 AS follow_up_adherence_dm,
        0 AS follow_up_adherence_ht,
        0 AS control_dm,
        0 AS control_ht,
        0 AS under_treatment_dm,
        0 AS under_treatment_ht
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

    UNION ALL

    SELECT 
        hr.quarter,
        d.district_name,
        t.taluka_name,
        'Diabetes Mellitus' AS ncd_type,
        hr.diagnosed_dm AS diagnosed,
        hr.screened_dm AS screened,
        hr.examined_dm AS examined,
        hr.under_treatment_dm AS under_treatment,
        hr.follow_up_adherence_dm,
        hr.follow_up_adherence_ht,
        hr.control_dm,
        hr.control_ht,
        hr.under_treatment_dm,
        hr.under_treatment_ht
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

    UNION ALL

    SELECT 
        hr.quarter,
        d.district_name,
        t.taluka_name,
        'Hypertension' AS ncd_type,
        hr.diagnosed_ht AS diagnosed,
        hr.screened_ht AS screened,
        hr.examined_ht AS examined,
        hr.under_treatment_ht AS under_treatment,
        hr.follow_up_adherence_dm,
        hr.follow_up_adherence_ht,
        hr.control_dm,
        hr.control_ht,
        hr.under_treatment_dm,
        hr.under_treatment_ht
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
) AS ncd_data
GROUP BY 
    CAST(SUBSTRING_INDEX(TRIM(UPPER(quarter)), '-', -1) AS UNSIGNED),
    quarter,
    district_name,
    taluka_name,
    ncd_type
ORDER BY 
    CAST(SUBSTRING_INDEX(TRIM(UPPER(quarter)), '-', -1) AS UNSIGNED),
    CASE 
        WHEN TRIM(UPPER(quarter)) = 'TILL-OCTOBER-DECEMBER-2023' THEN 0
        WHEN TRIM(UPPER(quarter)) LIKE 'TILL-Q1-%' OR TRIM(UPPER(quarter)) LIKE 'Q1-%' THEN 1
        WHEN TRIM(UPPER(quarter)) LIKE 'TILL-Q2-%' OR TRIM(UPPER(quarter)) LIKE 'Q2-%' THEN 2
        WHEN TRIM(UPPER(quarter)) LIKE 'TILL-Q3-%' OR TRIM(UPPER(quarter)) LIKE 'Q3-%' THEN 3
        WHEN TRIM(UPPER(quarter)) LIKE 'TILL-Q4-%' OR TRIM(UPPER(quarter)) LIKE 'Q4-%' THEN 4
        ELSE 5
    END,
    district_name,
    taluka_name,
    ncd_type
LIMIT 0, 5000; 
    `;


      // Adjust parameters for UNION ALL (repeat state_id, district_ids, and quarter for each subquery)
      const unionParams = quarterPattern
        ? [
          String(state_id), ...validDistrictIds, quarterPattern,
          String(state_id), ...validDistrictIds, quarterPattern,
          String(state_id), ...validDistrictIds, quarterPattern,
          String(state_id), ...validDistrictIds, quarterPattern,
          String(state_id), ...validDistrictIds, quarterPattern
        ]
        : [
          String(state_id), ...validDistrictIds,
          String(state_id), ...validDistrictIds,
          String(state_id), ...validDistrictIds,
          String(state_id), ...validDistrictIds,
          String(state_id), ...validDistrictIds
        ];

      // Execute the query
      const results = await executeQuery(query, unionParams);
      return results;
    },
      userId
    );

    // Send response
    res.status(200).json({
      status: true,

      message: fromCache
        ? 'Program Analysis two Report Data talukas (cache)'
        : 'Program Analysis two Report Data talukas (from DB)',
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