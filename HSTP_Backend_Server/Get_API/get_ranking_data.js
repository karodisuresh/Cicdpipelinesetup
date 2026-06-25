const express = require('express');
const executeQuery = require('../models/executeQuery');
const dotenv = require('dotenv');
dotenv.config();
const cacheWithFallback = require('../Controller/cacheWithFallback');

exports.getranking = async (req, res) => {
    try {
        // Extract state_id and district_ids from the request body
        const { state_id, district_ids } = req.body;

        // Validate input
        if (!state_id || !district_ids || !Array.isArray(district_ids) || district_ids.length === 0) {
            return res.status(400).json({
                status: false,
                message: "Invalid input: state_id and district_ids (non-empty array) are required",
            });
        }

        // Create placeholders for district_ids
        const districtPlaceholders = district_ids.map(() => '?').join(',');

        const userId = req.session.userData?.id;
        // ✅ Create a consistent cache key based on state_id, district_ids, and quarter
        const cacheKey = `getranking_${state_id}_${district_ids}`;
        const ttl = parseInt(process.env.REDIS_TTL_SECONDS);

        const { fromCache, data } = await cacheWithFallback(cacheKey, ttl, async () => {
            const sql =
                `SELECT
                r.state_id,
                r.district_name,
                r.taluka_name,
                r.quater,
                r.Enrolment_30_Score_out_10,
                r.Screening_Score_out_of_20,
                r.ABHA_score_of_10,
                r.Under_Control_HTN_Score_out_of_10,
                r.Under_Control_DM_Score_out_of_10,
                r.Diagnosed_among_screened_Score_out_of_20,
                r.Follow_Ups_Score_out_of_20,
                r.Total_Score_out_of_100
            FROM ranking_data r
            JOIN districts d ON r.district_name = d.district_name
            WHERE r.state_id = ? AND d.district_id IN (${districtPlaceholders})
            `;
            const results = await executeQuery(sql, [state_id, ...district_ids]);
            return results;
        },userId);

        // Check if any data is returned
        if (data.length === 0) {
            return res.status(404).json({
                status: false,
                message: "No data found for the provided state_id and district_ids",
            });
        }

        res.status(200).json({
            status: true,
            message: fromCache
                ? 'Ranking Data (cache)'
                : 'Ranking Data (from DB)',
            data: data,
        });

    } catch (error) {
        res.status(500).json({
            status: false,
            message: "Internal Server Error",
        });
    }
};