const xlsx = require('xlsx');
const executeQuery = require('../models/executeQuery');
const fs = require('fs');
 
const nfhs = async (req, res) => {
    try {
        // Check if file is uploaded
        if (!req.file) {
            return res.status(400).json({
                status: false,
                message: 'No file selected'
            });
        }
 
        const filePath = req.file.path;
        const fileName = req.file.originalname;
        let workbook;
 
        // Read Excel file
        try {
            workbook = xlsx.readFile(filePath);
        } catch (fileError) {
            return res.status(500).json({
                status: false,
                message: `Invalid file format. Please upload a valid Excel file: ${fileError.message}`
            });
        }
 
        // Get the first worksheet
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
 
        // Convert sheet to JSON
        const data = xlsx.utils.sheet_to_json(worksheet);
 
        // Array to track failed inserts
        const failedInserts = [];
 
        // Get all states from the database
        const states = await executeQuery(`SELECT state_id, state_name FROM states`);
        const stateMap = new Map(states.map(s => [s.state_name.toLowerCase(), s.state_id]));
 
        // Get the maximum district_id to generate new numeric IDs
        const maxDistrictIdResult = await executeQuery(`SELECT MAX(district_id) AS max_id FROM districts`);
        let nextDistrictId = maxDistrictIdResult[0].max_id ? parseInt(maxDistrictIdResult[0].max_id) + 1 : 1;
 
        let currentState = null; // Track the current state context
 
        // Process each row
        for (const row of data) {
            const stateDistrict = row['State/ District']?.trim();
            const ht = parseFloat(row['HT']);
            const diabetes = parseFloat(row['Diabetes']);
 
            if (!stateDistrict || isNaN(ht) || isNaN(diabetes)) {
                failedInserts.push({
                    state_district: stateDistrict || 'Unknown',
                    error: 'Invalid row data: Missing state/district or invalid HT/Diabetes values'
                });
                continue;
            }
 
            try {
                // Check if the row is a state (case-insensitive)
                const stateDistrictLower = stateDistrict.toLowerCase();
                if (stateMap.has(stateDistrictLower)) {
                    currentState = { name: stateDistrict, id: stateMap.get(stateDistrictLower) };
 
                    // Check for duplicate state-level entry
                    const existingStateRecord = await executeQuery(
                        `SELECT 1 FROM nfhs_ht_diabetes
                         WHERE state_id = ? AND district_id IS NULL`,
                        [currentState.id]
                    );
 
                    if (existingStateRecord.length > 0) {
                        failedInserts.push({
                            state_district: stateDistrict,
                            error: `Duplicate entry: State-level record for ${stateDistrict} already exists`
                        });
                        continue;
                    }
 
                    // Insert state-level data into nfhs_ht_diabetes
                    await executeQuery(
                        `INSERT INTO nfhs_ht_diabetes
                         (state_id, district_id, district_name, ht, diabetes)
                         VALUES (?, NULL, NULL, ?, ?)`,
                        [currentState.id, ht, diabetes]
                    );
                    continue; // Move to the next row
                }
 
                // Handle district data
                const districtName = stateDistrict;
 
                // Ensure we have a current state context
                if (!currentState) {
                    failedInserts.push({
                        state_district: districtName,
                        error: `No state context found for district ${districtName}. Ensure a state row precedes district rows.`
                    });
                    continue;
                }
 
                const stateId = currentState.id;
 
                // Check if district already exists (case-insensitive)
                const districtResult = await executeQuery(
                    `SELECT district_id FROM districts
                     WHERE LOWER(district_name) = LOWER(?) AND state_id = ?`,
                    [districtName, stateId]
                );
 
                let districtId;
                if (districtResult.length > 0) {
                    districtId = districtResult[0].district_id; // Use existing district_id
                } else {
                    districtId = nextDistrictId++;
                    await executeQuery(
                        `INSERT INTO districts
                         (district_id, district_name, state_id)
                         VALUES (?, ?, ?)`,
                        [districtId, districtName, stateId]
                    );
 
                    // Verify district_id exists
                    const [districtExists] = await executeQuery(
                        `SELECT 1 FROM districts
                         WHERE district_id = ?`,
                        [districtId]
                    );
                    if (districtExists.length === 0) {
                        failedInserts.push({
                            state_district: districtName,
                            error: `District ID ${districtId} could not be inserted into districts table`
                        });
                        continue;
                    }
                }
 
                // Check for duplicate district-level entry
                const existingRecord = await executeQuery(
                    `SELECT 1 FROM nfhs_ht_diabetes
                     WHERE state_id = ? AND district_id = ?`,
                    [stateId, districtId]
                );
 
                if (existingRecord.length > 0) {
                    failedInserts.push({
                        state_district: `${currentState.name}/${districtName}`,
                        error: `Duplicate entry: Record for state_id ${stateId} and district_id ${districtId} already exists`
                    });
                    continue;
                }
 
                // Insert district-level data into nfhs_ht_diabetes
                await executeQuery(
                    `INSERT INTO nfhs_ht_diabetes
                     (state_id, district_id, district_name, ht, diabetes)
                     VALUES (?, ?, ?, ?, ?)`,
                    [stateId, districtId, districtName, ht, diabetes]
                );
 
            } catch (dbError) {
                failedInserts.push({
                    state_district: stateDistrict,
                    error: `Database error: ${dbError.message}`
                });
                continue;
            }
        }
 
        // Clean up uploaded file
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
        }
 
        // Return response
        if (failedInserts.length > 0) {
            return res.status(207).json({
                status: true,
                message: 'Data processed with some errors',
                failedInserts
            });
        }
 
        return res.status(200).json({
            status: true,
            message: 'Data processed and inserted successfully'
        });
 
    } catch (error) {
        // Clean up file in case of error
        if (req.file && fs.existsSync(req.file.path)) {
            fs.unlinkSync(req.file.path);
        }
 
        return res.status(500).json({
            status: false,
            message: `Error processing file: ${error.message}`
        });
    }
};
 
module.exports = nfhs;