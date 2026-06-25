const express = require('express');
const executeQuery = require('../models/executeQuery');
const dotenv = require('dotenv');
dotenv.config();
const cacheWithFallback = require('../Controller/cacheWithFallback');

exports.burden_case_report = async (req, res) => {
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

    // Prepare quarter pattern (map 'Till-Q1-2025' to '%Q1-2025%')
    const quarterPattern = quarter ? `%${String(quarter).toUpperCase().replace('TILL-', '')}%` : null;

    const userId = req.session.userData?.id;
    const ttl = parseInt(process.env.REDIS_TTL_SECONDS);

    // ✅ Create a consistent cache key based on state_id, district_ids, and quarter
    const cacheKey = `burden_case_report:${state_id}:${quarterPattern}:${districts.join(',')}`;
    
    // Use cacheWithFallback to handle caching
    const { fromCache, data } = await cacheWithFallback(cacheKey, ttl,
      async () => {
        const query = `
      WITH filtered_health_data AS (
        SELECT
          d.district_id,
          hr.quarter,
          hr.diagnosed_ht, hr.screened_ht,
          hr.diagnosed_dm, hr.screened_dm,
          hr.diagnosed_bc, hr.screened_bc,
          hr.diagnosed_cc, hr.screened_cc,
          hr.diagnosed_oc, hr.screened_oc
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
      ),
      aggregated_data AS (
  SELECT
    district_id,
    quarter,
    SUM(diagnosed_ht) AS diagnosed_ht,
    SUM(screened_ht) AS screened_ht,
    SUM(diagnosed_dm) AS diagnosed_dm, 
    SUM(screened_dm) AS screened_dm,    
    SUM(diagnosed_bc) AS diagnosed_bc,
    SUM(screened_bc) AS screened_bc,
    SUM(diagnosed_cc) AS diagnosed_cc,
    SUM(screened_cc) AS screened_cc,
    SUM(diagnosed_oc) AS diagnosed_oc,
    SUM(screened_oc) AS screened_oc
  FROM filtered_health_data
  GROUP BY district_id, quarter
),
      quarter_parsed AS (
        SELECT
          district_id,
          quarter,
          UPPER(TRIM(quarter)) AS quarter_norm,
          CAST(SUBSTRING_INDEX(TRIM(UPPER(quarter)), '-', -1) AS UNSIGNED) AS year_part,
          CASE 
            WHEN TRIM(UPPER(quarter)) LIKE '%Q1%' THEN 1
            WHEN TRIM(UPPER(quarter)) LIKE '%Q2%' THEN 2
            WHEN TRIM(UPPER(quarter)) LIKE '%Q3%' THEN 3
            WHEN TRIM(UPPER(quarter)) LIKE '%Q4%' THEN 4
            ELSE 9
          END AS quarter_order
        FROM aggregated_data
      ),
      ncd_expanded AS (
        SELECT 
          qp.district_id,
          qp.quarter,
          qp.quarter_norm,
          qp.year_part,
          qp.quarter_order,
          'Hypertension' AS ncd_type,
          COALESCE(ad.diagnosed_ht, 0) AS case_count,
          COALESCE((ad.diagnosed_ht / NULLIF(ad.screened_ht, 0)) * 100, 0) AS prevalence_value
        FROM quarter_parsed qp
        JOIN aggregated_data ad ON qp.district_id = ad.district_id AND qp.quarter = ad.quarter
        UNION ALL
        SELECT 
          qp.district_id,
          qp.quarter,
          qp.quarter_norm,
          qp.year_part,
          qp.quarter_order,
          'Diabetes' AS ncd_type,
          COALESCE(ad.diagnosed_dm, 0),
          COALESCE((ad.diagnosed_dm / NULLIF(ad.screened_dm, 0)) * 100, 0)
        FROM quarter_parsed qp
        JOIN aggregated_data ad ON qp.district_id = ad.district_id AND qp.quarter = ad.quarter
        UNION ALL
        SELECT 
          qp.district_id,
          qp.quarter,
          qp.quarter_norm,
          qp.year_part,
          qp.quarter_order,
          'Breast Cancer' AS ncd_type,
          COALESCE(ad.diagnosed_bc, 0),
          COALESCE((ad.diagnosed_bc / NULLIF(ad.screened_bc, 0)) * 100000, 0)
        FROM quarter_parsed qp
        JOIN aggregated_data ad ON qp.district_id = ad.district_id AND qp.quarter = ad.quarter
        UNION ALL
        SELECT 
          qp.district_id,
          qp.quarter,
          qp.quarter_norm,
          qp.year_part,
          qp.quarter_order,
          'Cervical Cancer' AS ncd_type,
          COALESCE(ad.diagnosed_cc, 0),
          COALESCE((ad.diagnosed_cc / NULLIF(ad.screened_cc, 0)) * 100000, 0)
        FROM quarter_parsed qp
        JOIN aggregated_data ad ON qp.district_id = ad.district_id AND qp.quarter = ad.quarter
        UNION ALL
        SELECT 
          qp.district_id,
          qp.quarter,
          qp.quarter_norm,
          qp.year_part,
          qp.quarter_order,
          'Oral Cancer' AS ncd_type,
          COALESCE(ad.diagnosed_oc, 0),
          COALESCE((ad.diagnosed_oc / NULLIF(ad.screened_oc, 0)) * 100000, 0)
        FROM quarter_parsed qp
        JOIN aggregated_data ad ON qp.district_id = ad.district_id AND qp.quarter = ad.quarter
      )
      SELECT 
        CONCAT(
          'Till ',
          CASE 
            WHEN quarter_norm LIKE '%TILL-Q4-2023%' THEN 'Dec'
            WHEN quarter_norm LIKE '%Q1%' THEN 'Jan - Mar'
            WHEN quarter_norm LIKE '%Q2%' THEN 'Apr - Jun'
            WHEN quarter_norm LIKE '%Q3%' THEN 'July - Sep'
            WHEN quarter_norm LIKE '%Q4%' THEN 'Oct - Dec'
            ELSE 'Unknown'
          END,
          ' ',
          year_part
        ) AS "Quarter",
        year_part AS "Year",
        quarter_order AS "Quarter Order",
        d.district_name AS "District Name",
        n.ncd_type AS "NCD Type",
        ROUND(n.prevalence_value, 2) AS "Prevalence Value",
        n.case_count AS "Case Count"
      FROM ncd_expanded n
      JOIN districts d ON n.district_id = d.district_id
      ORDER BY 
        year_part,
        quarter_order,
        d.district_name,
        n.ncd_type
    `;

        // Prepare query parameters
        const params = quarterPattern
          ? [String(state_id), ...validDistrictIds, quarterPattern]
          : [String(state_id), ...validDistrictIds];

        // Execute the query
        const results = await executeQuery(query, params);
        return results;
      },
      userId // Pass userId to track cache key
    );

    res.status(200).json({
      status: true,
      message: `Burden Case Count Report Data (${fromCache ? 'cache' : 'from DB'})`,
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

