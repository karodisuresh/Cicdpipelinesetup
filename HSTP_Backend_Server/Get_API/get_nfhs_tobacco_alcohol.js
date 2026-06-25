const express = require('express');
const executeQuery = require('../models/executeQuery');

exports.getnfhs_tobacco_alcohol = async (req, res) => {
    try {
        const sql =
            `
        SELECT 
        state_id,
         district_id, 
         district_name, 
         Men_age_30_alcohol, 
         Women_age_30_alcohol, 
         Men_age_30_tobacco, 
         Women_age_30_tobacco
         from alcohol_tobacco
        `
        const result = await executeQuery(sql);
        res.status(200).json({
            status: true,
            message: 'NFHS Tobacco And Alcohol Data fetched Successfully',
            data: result
        })
    } catch (error) {
        res.status(500).json({
            status: false,
            message: 'Internal Server Error',
            error: error
        })

    }
}
