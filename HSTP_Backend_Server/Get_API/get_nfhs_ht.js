const express = require('express')
const executeQuery = require('../models/executeQuery');

exports.getnfhs_ht = async (req, res) => {
    try {
        const sql =
        `SELECT 
        state_id,
        district_id,
        district_name,
        ht,
        diabetes
        from  nfhs_ht_diabetes`

        const result = await executeQuery(sql);

        res.status(200).json({
            status: true,
            message: 'NFHS HT Data get Succesfully',
            data: result
        })

    } catch (error) {
        res.status(500).json({
            status: false,
            message: 'Internal Server Error'
        })

    }
}


