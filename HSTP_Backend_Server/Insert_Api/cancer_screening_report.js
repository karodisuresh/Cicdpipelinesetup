const xlsx = require('xlsx');
const executeQuery = require('../models/executeQuery');
const fs = require('fs');
 
const cancer_screen = async (req, res) => {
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
 
        // Get the third worksheet
        if (workbook.SheetNames.length < 3) {
            return res.status(400).json({
                status: false,
                message: 'Invalid Excel file: Expected at least three worksheets'
            });
        }
        const sheetName = workbook.SheetNames[2];
        const worksheet = workbook.Sheets[sheetName];
 
        // Log sheet names for debugging
        console.log('Available sheet names:', workbook.SheetNames);
        console.log('Selected sheet:', sheetName);
 
        // Convert sheet to JSON with header row
        const data = xlsx.utils.sheet_to_json(worksheet, { header: 1, blankrows: false, defval: '' });
 
        // Validate header row
        if (!data[0] || !Array.isArray(data[0]) || data[0].length === 0) {
            return res.status(400).json({
                status: false,
                message: 'Invalid Excel file: Header row is missing or empty'
            });
        }
 
        // Extract headers and map to expected column names (case-insensitive)
        const headers = data[0].map(h => (h !== null && h !== undefined) ? h.toString().toLowerCase().trim() : '');
        console.log('Raw header row:', data[0]);
        console.log('Processed headers:', headers);
 
        // Flexible header matching
        const stateDistrictCol = headers.findIndex(h => h.includes('state') && h.includes('district'));
        const ocCol = headers.findIndex(h => h.includes('oc'));
        const breastCol = headers.findIndex(h => h.includes('breast'));
        const cervixCol = headers.findIndex(h => h.includes('cervix'));
 
        // Log column indices for debugging
        console.log('Column indices:', {
            stateDistrictCol,
            ocCol,
            breastCol,
            cervixCol
        });
 
        // Check for missing columns
        const missingColumns = [];
        if (stateDistrictCol === -1) missingColumns.push('State/ District');
        if (ocCol === -1) missingColumns.push('OC');
        if (breastCol === -1) missingColumns.push('Breast');
        if (cervixCol === -1) missingColumns.push('Cervix');
 
        if (missingColumns.length > 0) {
            return res.status(400).json({
                status: false,
                message: `Required columns missing in Excel file: ${missingColumns.join(', ')}`
            });
        }
 
        // Array to track failed inserts
        const failedInserts = [];
 
        // Get all states from the database
        const states = await executeQuery(`SELECT state_id, state_name FROM states`);
        const stateMap = new Map(states.map(s => [s.state_name.toLowerCase(), s.state_id]));
 
        // Get the maximum district_id to generate new numeric IDs
        const maxDistrictIdResult = await executeQuery(`SELECT MAX(district_id) AS max_id FROM districts`);
        let nextDistrictId = maxDistrictIdResult[0].max_id ? parseInt(maxDistrictIdResult[0].max_id) + 1 : 1;
 
        let currentState = null; // Track the current state context
 
        // Process each row, skipping the first row (headers)
        for (let i = 1; i < data.length; i++) {
            const row = data[i];
            if (!row || !Array.isArray(row)) {
                console.log(`Skipping row ${i}: Row is empty or invalid`);
                continue;
            }
 
            const stateDistrict = row[stateDistrictCol]?.toString().trim();
            const oc = parseFloat(row[ocCol]);
            const breast = parseFloat(row[breastCol]);
            const cervix = parseFloat(row[cervixCol]);
 
            console.log(`Processing row ${i}:`, {
                stateDistrict,
                oc,
                breast,
                cervix
            });
 
            if (!stateDistrict || isNaN(oc) || isNaN(breast) || isNaN(cervix)) {
                failedInserts.push({
                    state_district: stateDistrict || 'Unknown',
                    error: 'Invalid row data: Missing state/district or invalid OC/Breast/Cervix values'
                });
                continue;
            }
 
            try {
                // Check if the row is a state (case-insensitive)
                const stateDistrictLower = stateDistrict.toLowerCase();
                if (stateMap.has(stateDistrictLower)) {
                    currentState = { name: stateDistrict, id: stateMap.get(stateDistrictLower) };
                    console.log(`State row detected: ${stateDistrict}, state_id: ${currentState.id}`);
 
                    // Check for duplicate state-level entry
                    const existingStateRecord = await executeQuery(
                        `SELECT 1 FROM nfhs_cancer_screening WHERE state_id = ? AND district_id IS NULL`,
                        [currentState.id]
                    );
 
                    if (existingStateRecord.length > 0) {
                        failedInserts.push({
                            state_district: stateDistrict,
                            error: `Duplicate entry: State-level record for ${stateDistrict} already exists`
                        });
                        continue;
                    }
 
                    // Insert state-level data into nfhs_cancer_screening
                    await executeQuery(
                        `INSERT INTO nfhs_cancer_screening (state_id, district_id, district_name, oc, Breast, Cervix)
                         VALUES (?, NULL, NULL, ?, ?, ?)`,
                        [currentState.id, oc, breast, cervix]
                    );
                    console.log(`Inserted state-level data: ${stateDistrict}, oc: ${oc}, Breast: ${breast}, Cervix: ${cervix}`);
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
                    `SELECT district_id FROM districts WHERE LOWER(district_name) = LOWER(?) AND state_id = ?`,
                    [districtName, stateId]
                );
 
                let districtId;
                if (districtResult.length > 0) {
                    districtId = districtResult[0].district_id; // Use existing district_id
                    console.log(`Existing district found: ${districtName}, district_id: ${districtId}`);
                } else {
                    districtId = nextDistrictId++;
                    await executeQuery(
                        `INSERT INTO districts (district_id, district_name, state_id) VALUES (?, ?, ?)`,
                        [districtId, districtName, stateId]
                    );
 
                    // Verify district_id exists
                    const districtExists = await executeQuery(
                        `SELECT 1 FROM districts WHERE district_id = ?`,
                        [districtId]
                    );
                    if (districtExists.length === 0) {
                        failedInserts.push({
                            state_district: `${currentState.name}/${districtName}`,
                            error: `District ID ${districtId} could not be inserted into districts table`
                        });
                        continue;
                    }
                    console.log(`New district inserted: ${districtName}, district_id: ${districtId}`);
                }
 
                // Check for duplicate district-level entry
                const existingRecord = await executeQuery(
                    `SELECT 1 FROM nfhs_cancer_screening WHERE state_id = ? AND district_id = ?`,
                    [stateId, districtId]
                );
 
                if (existingRecord.length > 0) {
                    failedInserts.push({
                        state_district: `${currentState.name}/${districtName}`,
                        error: `Duplicate entry: Record for state_id ${stateId} and district_id ${districtId} already exists`
                    });
                    console.log(`Skipping row ${i}: Duplicate entry for ${currentState.name}/${districtName}`);
                    continue;
                }
 
                // Insert district-level data into nfhs_cancer_screening
                await executeQuery(
                    `INSERT INTO nfhs_cancer_screening (state_id, district_id, district_name, oc, Breast, Cervix)
                     VALUES (?, ?, ?, ?, ?, ?)`,
                    [stateId, districtId, districtName, oc, breast, cervix]
                );
                console.log(`Inserted district-level data: ${districtName}, oc: ${oc}, Breast: ${breast}, Cervix: ${cervix}`);
 
            } catch (dbError) {
                failedInserts.push({
                    state_district: `${currentState ? currentState.name : 'Unknown'}/${stateDistrict}`,
                    error: `Database error: ${dbError.message}`
                });
                console.error(`Error processing ${currentState ? currentState.name : 'Unknown'}/${stateDistrict}: ${dbError.message}`);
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
 
module.exports = cancer_screen;