const express = require('express');
const executeQuery = require('../models/executeQuery');
const dotenv = require('dotenv');
dotenv.config();
const cacheWithFallback = require('../Controller/cacheWithFallback');

exports.rankingtablenine = async (req, res) => {
    try {
        const { state_id, quarter, district_ids } = req.body;

        // Validate inputs
        if (!state_id || !quarter || !district_ids || !Array.isArray(district_ids) || district_ids.length === 0) {
            return res.status(400).json({
                status: false,
                message: "state_id, quarter, and district_ids (non-empty array) are required in the request body",
            });
        }

        // Create placeholders for district_ids
        const districtPlaceholders = district_ids.map(() => '?').join(',');

        // ✅ Create a consistent cache key based on state_id, district_ids, and quarter
        const cacheKey = `rankingtablenine:${state_id}:${quarter}:${districtPlaceholders.join(',')}`;
        const ttl = parseInt(process.env.REDIS_TTL_SECONDS);

        const { fromCache, data } = await cacheWithFallback(cacheKey, ttl, async () => {
            const sql = `
            SELECT 
                s.state_id,
                d.district_name,
                t.taluka_name,
                h.total_referred_screening,
                COALESCE(h.examined_bc, 0) + 
                COALESCE(h.examined_oc, 0) + 
                COALESCE(h.examined_dm, 0) + 
                COALESCE(h.examined_cc, 0) + 
                COALESCE(h.examined_ht, 0) AS Examined,
                COALESCE(h.diagnosed_oc, 0) + 
                COALESCE(h.diagnosed_bc, 0) + 
                COALESCE(h.diagnosed_dm, 0) + 
                COALESCE(h.diagnosed_ht, 0) + 
                COALESCE(h.diagnosed_cc, 0) AS Diagnosed,
                COALESCE(h.under_treatment_bc, 0) + 
                COALESCE(h.under_treatment_oc, 0) + 
                COALESCE(h.under_treatment_dm, 0) + 
                COALESCE(h.under_treatment_ht, 0) + 
                COALESCE(h.under_treatment_cc, 0) AS Under_Trearment,
                COALESCE(h.follow_up_adherence_dm, 0) + 
                COALESCE(h.follow_up_adherence_ht, 0) AS Follow_Up_Adherence,
                h.total_referred_secondary
            FROM states AS s
            LEFT JOIN districts AS d ON d.state_id = s.state_id
            LEFT JOIN talukas AS t ON t.district_id = d.district_id
            LEFT JOIN phcs AS p ON p.taluka_id = t.taluka_id
            LEFT JOIN subcenters AS su ON su.phc_id = p.phc_id
            LEFT JOIN health_report AS h ON h.subcenter_id = su.subcenter_id
            WHERE s.state_id = ? 
            AND h.quarter = ? 
            AND d.district_id IN (${districtPlaceholders})
        `;

            // Combine parameters for the query
            const params = [state_id, quarter, ...district_ids];

            const results = await executeQuery(sql, params);
            return results;
        });

        res.status(200).json({
            status: true,
            message: fromCache
                ? 'Ranking Data Retrieved Successfully (cache)'
                : 'Ranking Data Retrieved Successfully (from DB)',
            data: data,
        });
    } catch (error) {
        console.error('Error fetching health report:', error);
        res.status(500).json({
            status: false,
            message: "Internal Server Error",
        });
    }
};