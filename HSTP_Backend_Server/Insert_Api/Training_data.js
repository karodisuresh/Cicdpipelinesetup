const xlsx = require('xlsx');
const fs = require('fs');
const executeQuery = require('../models/executeQuery');

const Training_staff = async (req, res) => {
    try {
        // Check if file is uploaded
        if (!req.file) {
            return res.status(400).json({ error: 'No Excel file uploaded' });
        }

        // Read the uploaded Excel file
        const workbook = xlsx.readFile(req.file.path);
        const failedInserts = [];
        const successfulInserts = [];
        const successfulUpdates = [];

        // Process all sheets
        for (const sheetName of workbook.SheetNames) {
            try {
                const worksheet = workbook.Sheets[sheetName];

                // Convert Excel data to JSON
                const excelData = xlsx.utils.sheet_to_json(worksheet);

                // Extract state name from sheet name (assuming sheet name is like 'CHATTISHGARH TRAINING DETAILS')
                const stateName = sheetName.split(' ')[0].toUpperCase();
                console.log('Extracted state name:', stateName); // Debug log

                // Query to get state_id from states table
                let stateResult;
                try {
                    const queryResult = await executeQuery('SELECT state_id FROM states WHERE state_name = ?', [stateName]);
                    console.log('State query result:', queryResult); // Debug log
                    stateResult = Array.isArray(queryResult) ? queryResult[0] : queryResult;
                } catch (queryError) {
                    throw new Error(`State query failed: ${queryError.message}`);
                }

                if (!stateResult || (Array.isArray(stateResult) && stateResult.length === 0)) {
                    failedInserts.push({ sheet: sheetName, error: `State ${stateName} not found in states table` });
                    continue; // Skip to next sheet if state not found
                }

                const stateId = Array.isArray(stateResult) ? stateResult[0]?.state_id : stateResult.state_id;
                if (!stateId) {
                    failedInserts.push({ sheet: sheetName, error: `State ID not found for ${stateName}` });
                    continue;
                }

                // Process each row
                for (const row of excelData) {
                    const data = {
                        district: row.Districts,
                        state_id: stateId,
                        anm: row.ANM || 0,
                        cho: row.CHO || 0,
                        mpw: row.MPW || 0,
                        mo: row.MO || 0,
                        sn: row.SN || 0,
                        deo: row.DEO || 0,
                        others: row.Others || 0,
                        Total: row.Total || 0
                    };

                    try {
                        // Check if record exists for the district and state
                        const existingRecordResult = await executeQuery(
                            'SELECT 1 FROM training_staff WHERE district = ? AND state_id = ?',
                            [data.district, data.state_id]
                        );
                        console.log(`Processing district: ${data.district}, Existing record result:`, existingRecordResult); // Debug log
                        const existingRecord = Array.isArray(existingRecordResult) ? existingRecordResult[0] : existingRecordResult;

                        if (existingRecord && existingRecord.length > 0) {
                            // Update existing record
                            await executeQuery(
                                `UPDATE training_staff 
                                 SET anm = ?, cho = ?, mpw = ?, mo = ?, sn = ?, deo = ?, others = ?, Total = ?
                                 WHERE district = ? AND state_id = ?`,
                                [
                                    data.anm,
                                    data.cho,
                                    data.mpw,
                                    data.mo,
                                    data.sn,
                                    data.deo,
                                    data.others,
                                    data.Total,
                                    data.district,
                                    data.state_id
                                ]
                            );
                            successfulUpdates.push(data.district);
                        } else {
                            // Insert new record
                            await executeQuery(
                                `INSERT INTO training_staff 
                                 (district, state_id, anm, cho, mpw, mo, sn, deo, others, Total) 
                                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                                [
                                    data.district,
                                    data.state_id,
                                    data.anm,
                                    data.cho,
                                    data.mpw,
                                    data.mo,
                                    data.sn,
                                    data.deo,
                                    data.others,
                                    data.Total
                                ]
                            );
                            successfulInserts.push(data.district);
                        }
                    } catch (error) {
                        failedInserts.push({
                            district: data.district,
                            error: error.message
                        });
                    }
                }
            } catch (sheetError) {
                failedInserts.push({ sheet: sheetName, error: sheetError.message });
            }
        }

        // Clean up the uploaded file
        fs.unlinkSync(req.file.path);

        return res.status(200).json({
            status: 'success',
            message: 'Training staff data processed successfully',
            successfulInserts: successfulInserts.length,
            successfulUpdates: successfulUpdates.length,
            failedInserts: failedInserts.length,
            failedDetails: failedInserts
        });

    } catch (error) {
        console.error('Error in Training_staff:', error);
        // Clean up the uploaded file in case of error
        if (req.file && req.file.path) {
            fs.unlinkSync(req.file.path);
        }
        return res.status(500).json({
            status: 'error',
            message: 'Failed to process Excel data',
            error: error.message
        });
    }
};

module.exports = Training_staff;