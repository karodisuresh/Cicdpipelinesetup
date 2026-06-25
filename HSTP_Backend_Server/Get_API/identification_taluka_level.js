const express = require('express');
const executeQuery = require('../models/executeQuery');
const dotenv = require('dotenv');
dotenv.config();
const cacheWithFallback = require('../Controller/cacheWithFallback');

exports.identity_talukas_level = async (req, res) => {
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
    const cacheKey = `identity_talukas_level:${state_id}:${quarterPattern}:${districts.join(',')}`;

    // Use cacheWithFallback to handle caching
    const { fromCache, data } = await cacheWithFallback(cacheKey, ttl,
      async () => {
        const query = `
        
SELECT
    CONCAT(
        CAST(RIGHT(SUBSTRING_INDEX(TRIM(cr.quarter), '-', -1), 2) AS UNSIGNED),  -- Year
        '-',
        CASE
            WHEN UPPER(TRIM(SUBSTRING(cr.quarter, 1, 30))) LIKE '%TILL-Q4-2023%' THEN ''
            WHEN UPPER(TRIM(cr.quarter)) LIKE '%Q1%' THEN 'Q1 '
            WHEN UPPER(TRIM(cr.quarter)) LIKE '%Q2%' THEN 'Q2 '
            WHEN UPPER(TRIM(cr.quarter)) LIKE '%Q3%' THEN 'Q3 '
            WHEN UPPER(TRIM(cr.quarter)) LIKE '%Q4%' THEN 'Q4 '
            ELSE '9'
        END,
        '',
        CASE
            WHEN UPPER(TRIM(SUBSTRING(cr.quarter, 1, 30))) LIKE '%TILL-Q4-2023%' THEN 'Till Dec'
            WHEN UPPER(TRIM(cr.quarter)) LIKE '%Q1%' THEN 'Jan-Mar'
            WHEN UPPER(TRIM(cr.quarter)) LIKE '%Q2%' THEN 'Apr-Jun'
            WHEN UPPER(TRIM(cr.quarter)) LIKE '%Q3%' THEN 'Jul-Sep'
            WHEN UPPER(TRIM(cr.quarter)) LIKE '%Q4%' THEN 'Oct-Dec'
            ELSE 'Unknown'
        END
    ) AS quarter_with_year,
 
    CAST(SUBSTRING_INDEX(TRIM(cr.quarter), '-', -1) AS UNSIGNED) AS year,
 
    d.district_name AS "District Name",
    t.taluka_name AS "Taluka Name",
 
    ROUND((
        COALESCE(SUM(cr.cbac_filled_female + cr.cbac_filled_male + cr.cbac_filled_other), 0) /
        NULLIF(0.37 * (t.population), 0)
    ) * 100, 1) AS cbac_filled_vs_target_pop_percentage,
 
    ROUND((COALESCE(SUM(cr.alcohol_consumption_female), 0) / NULLIF(SUM(cr.cbac_filled_female), 0)) * 100, 1) AS female_alcohol_use_percentage,
    ROUND((COALESCE(SUM(cr.alcohol_consumption_male), 0) / NULLIF(SUM(cr.cbac_filled_male), 0)) * 100, 1) AS male_alcohol_use_percentage,
 
    ROUND((COALESCE(SUM(cr.tobacco_consumption_female), 0) / NULLIF(SUM(cr.cbac_filled_female), 0)) * 100, 1) AS female_tobacco_use_percentage,
    ROUND((COALESCE(SUM(cr.tobacco_consumption_male), 0) / NULLIF(SUM(cr.cbac_filled_male), 0)) * 100, 1) AS male_tobacco_use_percentage,
 
    ROUND((
        SUM(COALESCE(cr.waist_91_100cm_male, 0) + COALESCE(cr.waist_gt100cm_male, 0)) /
        NULLIF(SUM(cr.cbac_filled_male), 0)
    ) * 100, 1) AS male_waist_gt90cm_percentage,
    ROUND((
        SUM(COALESCE(cr.waist_81_90cm_female, 0) + COALESCE(cr.waist_gt90cm_female, 0)) /
        NULLIF(SUM(cr.cbac_filled_female), 0)
    ) * 100, 1) AS female_waist_gt80cm_percentage,
 
ROUND((
SUM(
       COALESCE(cr.physicalactivity_male, 0) +
       COALESCE(cr.physicalactivity_female, 0) +
       COALESCE(cr.physicalactivity_other, 0)
        )* 100.0
      ) /
      NULLIF(
        SUM(
          COALESCE(cr.cbac_filled_male, 0) +
          COALESCE(cr.cbac_filled_female, 0) +
          COALESCE(cr.cbac_filled_other, 0)
        ), 0
      )
) AS low_physical_activity_percentage,
 
    ROUND((
        SUM(
            COALESCE(cr.cbac_score_gt4_male, 0) +
            COALESCE(cr.cbac_score_gt4_female, 0) +
            COALESCE(cr.cbac_score_gt4_other, 0)
        ) * 100.0
    ) /
    NULLIF(
        SUM(
            COALESCE(cr.cbac_filled_male, 0) +
            COALESCE(cr.cbac_filled_female, 0) +
            COALESCE(cr.cbac_filled_other, 0)
        ), 0
    ), 1
) AS cbac_score_gt4_percentage,
 
    (
        CAST(SUBSTRING_INDEX(TRIM(UPPER(cr.quarter)), '-', -1) AS UNSIGNED) * 10 +
        CASE
            WHEN UPPER(TRIM(SUBSTRING(cr.quarter, 1, 30))) LIKE '%TILL-OCTOBER-DECEMBER-2023%' THEN 0
            WHEN UPPER(TRIM(cr.quarter)) LIKE '%Q1%' THEN 1
            WHEN UPPER(TRIM(cr.quarter)) LIKE '%Q2%' THEN 2
            WHEN UPPER(TRIM(cr.quarter)) LIKE '%Q3%' THEN 3
            WHEN UPPER(TRIM(cr.quarter)) LIKE '%Q4%' THEN 4
            ELSE 9
        END
    ) AS quarter_sort_key
 
FROM cbac_report cr
JOIN subcenters sc ON cr.subcenter_id = sc.subcenter_id
JOIN phcs p ON sc.phc_id = p.phc_id
JOIN talukas t ON p.taluka_id = t.taluka_id
JOIN districts d ON t.district_id = d.district_id
JOIN states s ON d.state_id = s.state_id
WHERE cr.quarter IS NOT NULL
    AND s.state_id = ?
   AND d.district_id IN (${placeholders})
          ${quarterPattern ? 'AND TRIM(UPPER(cr.quarter)) LIKE ?' : ''}
    AND t.population > 0
GROUP BY
    cr.quarter,
    quarter_with_year,
    year,
    d.district_name,
    t.taluka_name,
    t.population
ORDER BY
    quarter_sort_key ASC,
    d.district_name,
    t.taluka_name
LIMIT 0, 5000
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
      message: `Identification Report Data Taluka Level (${fromCache ? 'cache' : 'from DB'})`,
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