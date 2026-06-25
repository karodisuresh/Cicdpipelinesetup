const express = require('express');
const executeQuery = require('../models/executeQuery');
const dotenv = require('dotenv');
dotenv.config();
const cacheWithFallback = require('../Controller/cacheWithFallback');

exports.getpopulation_health_center = async (req, res) => {
    try {
        const { district_ids } = req.body;

        // Validate input
        if (!Array.isArray(district_ids) || district_ids.length === 0) {
            return res.status(400).json({
                status: false,
                error: 'district_ids must be a non-empty array'
            });
        }
        // Sanitize and prepare the query
        const placeholders = district_ids.map(() => '?').join(',');

        const userId = req.session.userData?.id;
        // ✅ Create a consistent cache key based on state_id, district_ids, and quarter
        const cacheKey = `getpopulation_health_center:${district_ids.join(',')}`;
        const ttl = parseInt(process.env.REDIS_TTL_SECONDS);

        const { fromCache, data } = await cacheWithFallback(cacheKey, ttl, async () => {
            const sql =
                `
                 SELECT
    d.district_id,
    CONCAT(ROUND(d.total_population / 100000, 2), ' lakhs') AS "Total Population",
    SUM(h.sub_centers_rural + h.sub_centers_urban + h.phc_rural + h.phc_urban + h.chc_rural + h.chc_urban + h.dh + h.sdh + h.mc) AS "Total Health Centers",
    ROUND(d.total_population / NULLIF((h.sub_centers_rural + h.sub_centers_urban + h.phc_rural + h.phc_urban + h.chc_rural + h.chc_urban + h.dh + h.sdh + h.mc), 0), 2) AS "Population per Health Center"
    FROM districts AS d
    INNER JOIN health_infrastructure AS h
    ON d.state_id = h.state_id
    AND d.district_name = h.state_district
    WHERE district_id IN (${placeholders})
    GROUP BY d.district_id, d.total_population
    `
            const results = await executeQuery(sql, district_ids);
            return results;
        },userId);

        // Send the response
        res.status(200).json({
            status: true,
            message: fromCache
                ? 'Get Population per Health Center (cache)'
                : 'Get Population per Health Center (from DB)',
            data: data
        })

    } catch (error) {
        res.status(500).json({
            status: false,
            message: "Internal Server Error",

        })
    }
}