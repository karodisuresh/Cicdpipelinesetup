const xlsx = require('xlsx');
const fs = require('fs');
const executeQuery = require('../models/executeQuery');

const Available_staff = async (req, res) => {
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
                        state_district: row['State/District'],
                        state_id: stateId,
                        Total_anms: row['Total ANMs'] || 0,
                        Total_ashas: row['Total ASHAs'] || 0,
                        Total_chos: row['Total CHOs'] || 0,
                        Total_mpws: row['Total MPWs'] || 0,
                        Total_mos: row['Total MOs'] || 0,
                        Total_staff_nurse:row['Total Staff Nurse'] || 0,
                        Total_Deos:row['Total DEOs']||0
                    };

                    try {
                        // Check if record exists for the district and state
                        const existingRecordResult = await executeQuery(
                            'SELECT 1 FROM available_staff WHERE state_district = ? AND state_id = ?',
                            [data.state_district, data.state_id]
                        );
                        console.log(`Processing district: ${data.state_district}, Existing record result:`, existingRecordResult); // Debug log
                        const existingRecord = Array.isArray(existingRecordResult) ? existingRecordResult[0] : existingRecordResult;

                        if (existingRecord && existingRecord.length > 0) {
                            // Update existing record
                            await executeQuery(
                                `UPDATE available_staff 
                                 SET Total_anms = ?, Total_ashas = ?, Total_chos = ?, Total_mpws = ?, Total_mos = ?, Total_staff_nurse = ?, Total_Deos = ? 
                                 WHERE state_district = ? AND state_id = ?`,
                                [
                                    data.Total_anms,
                                    data.Total_ashas,
                                    data.Total_chos,
                                    data.Total_mpws,
                                    data.Total_mos,
                                    data.Total_staff_nurse,
                                    data.Total_Deos,
                                    data.state_district,
                                    data.state_id
                                ]
                            );
                            successfulUpdates.push(data.state_district);
                        } else {
                            // Insert new record
                            await executeQuery(
                                `INSERT INTO available_staff 
                                 (state_district, state_id, Total_anms, Total_ashas, Total_chos, Total_mpws, Total_mos, Total_staff_nurse, Total_Deos) 
                                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                                [
                                    data.state_district,
                                    data.state_id,
                                    data.Total_anms,
                                    data.Total_ashas,
                                    data.Total_chos,
                                    data.Total_mpws,
                                    data.Total_mos,
                                    data.Total_staff_nurse,
                                    data.Total_Deos
                                ]
                            );
                            successfulInserts.push(data.state_district);
                        }
                    } catch (error) {
                        failedInserts.push({
                            district: data.state_district,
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
            message: 'Available staff data processed successfully',
            successfulInserts: successfulInserts.length,
            successfulUpdates: successfulUpdates.length,
            failedInserts: failedInserts.length,
            failedDetails: failedInserts
        });

    } catch (error) {
        console.error('Error in Available_staff:', error);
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

module.exports = Available_staff;