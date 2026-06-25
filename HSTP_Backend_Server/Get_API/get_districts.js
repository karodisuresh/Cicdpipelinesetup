const express = require('express');
const dotenv = require('dotenv');
dotenv.config();
const cacheWithFallback = require('../Controller/cacheWithFallback');
const executeQuery = require('../models/executeQuery');

exports.getdistricts = async (req, res) => {
    try {
        const userId = req.session.userData?.id;
        const ttl = parseInt(process.env.REDIS_TTL_SECONDS);

        const cacheKey = 'districts:list'; // unique cache key

        // Use cacheWithFallback to handle caching
        const { fromCache, data } = await cacheWithFallback(cacheKey, ttl,
            async () => {
                const sql =
                    `SELECT
                    district_id,
                    district_name,
                    total_population,
                    state_id
                    FROM districts`;
                const results = await executeQuery(sql)
                return results;
            },
            userId
        );

        res.status(200).json({
            status: true,
            message: `Get Districts Names (${fromCache ? 'cache' : 'from DB'})`,
            data: data,
        });
    } catch (error) {
        console.error('Redis/DB Error:', error);
        res.status(500).json({
            status: false,
            message: "Internal Server Error",
            error: error.message
        });
    }
};