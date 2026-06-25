const express = require('express');
const executeQuery = require('../models/executeQuery');

/**
 * API endpoint to retrieve NFHS cancer screening data.
 *
 * This function executes a SQL query to fetch cancer screening information
 * from the 'nfhs_cancer_screening' table and returns the results as a JSON response.
 * The data includes state and district identifiers, district name, and screening
 * details for ovarian cancer (oc), breast cancer, and cervix cancer.
 *
 * @param {Object} req - The HTTP request object.
 * @param {Object} res - The HTTP response object.
 * @returns {void} Sends a JSON response with the query results or an error message.
 */

exports.get_cancer_screening = async (req, res) => {
    try {
        const sql =
        `SELECT  
        state_id,
        district_id,
        district_name,
        oc,
        Breast,
        Cervix
        from  nfhs_cancer_screening `

        const result = await executeQuery(sql);

        res.status(200).json({
            status: true,
            message: 'NFHS Cancer Screening Get Successfully',
            data: result
        })

    } catch (error) {
        res.status(500).json({
            status: false,
            message: 'Internal Server Error'
        })

    }
}
