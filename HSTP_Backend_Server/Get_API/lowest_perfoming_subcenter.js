const express = require('express');
const executeQuery = require('../models/executeQuery');
const dotenv = require('dotenv');
dotenv.config();
const cacheWithFallback = require('../Controller/cacheWithFallback');

exports.lowest_subcenter = async (req, res) => {
    try {
        // console.log('Request body:', req.body); // Debug log
        const { state_id, district_id, quarter } = req.body;

        // Validate inputs
        if (!state_id || (typeof state_id !== 'string' && typeof state_id !== 'number')) {
            return res.status(400).json({
                status: false,
                error: 'state_id must be a non-empty string or number'
            });
        }
        if (!district_id || (typeof district_id !== 'string' && typeof district_id !== 'number')) {
            return res.status(400).json({
                status: false,
                error: 'district_id must be a non-empty string or number'
            });
        }
        if (!quarter || typeof quarter !== 'string') {
            return res.status(400).json({
                status: false,
                error: 'quarter must be a non-empty string'
            });
        }

        const userId = req.session.userData?.id;
        const ttl = parseInt(process.env.REDIS_TTL_SECONDS);

        // ✅ Create a consistent cache key based on state_id, district_id, and quarter
        const cacheKey = `lowest_perfoming_subcenter:${state_id}:${district_id}:${quarter}`;

        // Use cacheWithFallback to handle caching
        const { fromCache, data } = await cacheWithFallback(cacheKey, ttl,
            async () => {
                const query = `
            SELECT 
            s.state_name,
            d.district_name as "District",
            t.taluka_name as "Taluka",
            p.phc_name as "PHC",
            sc.subcenter_name as "Subcenter",
            COALESCE(hr.total_enrolled, 0) AS "Total Enrolled"
        FROM health_report hr
        JOIN subcenters sc ON hr.subcenter_id = sc.subcenter_id
        JOIN phcs p ON sc.phc_id = p.phc_id
        JOIN talukas t ON p.taluka_id = t.taluka_id
        JOIN districts d ON t.district_id = d.district_id
        JOIN states s ON d.state_id = s.state_id
        WHERE hr.quarter = ?
        AND s.state_id = ?
        AND d.district_id = ?
        ORDER BY "Total Enrolled" ASC
        LIMIT 50
    `;

                // Execute the query
                const results = await executeQuery(query, [quarter, String(state_id), String(district_id)]);
                return results;
            },
            userId // Pass userId to track cache key
        );

        res.status(200).json({
            status: true,
            message: `Lowest Performing Data SubCenter (${fromCache ? 'cache' : 'from DB'})`,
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


