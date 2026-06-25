const xlsx = require('xlsx');
const executeQuery = require('../models/executeQuery');
const fs = require('fs');
 
exports.nfhs_tobacco_alcohol = async (req, res) => {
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
 
        // Get the second worksheet
        const sheetIndex = workbook.SheetNames.length > 1 ? 1 : 0;
        const sheetName = workbook.SheetNames[sheetIndex];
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
        const stateCol = headers.findIndex(h => h.includes('state'));
        const districtCol = headers.findIndex(h => h.includes('district') && !h.includes('priority'));
        const menAlcoholCol = headers.findIndex(h => h.includes('men') && h.includes('alcohol') && h.includes('30'));
        const womenAlcoholCol = headers.findIndex(h => h.includes('women') && h.includes('alcohol') && h.includes('30'));
        const menTobaccoCol = headers.findIndex(h => h.includes('men') && h.includes('tobacco') && h.includes('30'));
        const womenTobaccoCol = headers.findIndex(h => h.includes('women') && h.includes('tobacco') && h.includes('30'));
        const priorityCol = headers.findIndex(h => h.includes('priority') && h.includes('district'));
 
        // Log column indices for debugging
        console.log('Column indices:', {
            stateCol,
            districtCol,
            menAlcoholCol,
            womenAlcoholCol,
            menTobaccoCol,
            womenTobaccoCol,
            priorityCol
        });
 
        // Check for missing columns
        const missingColumns = [];
        if (stateCol === -1) missingColumns.push('State');
        if (districtCol === -1) missingColumns.push('District');
        if (menAlcoholCol === -1) missingColumns.push('Men_age_30_alcohol');
        if (womenAlcoholCol === -1) missingColumns.push('Women_age_30_alcohol');
        if (menTobaccoCol === -1) missingColumns.push('Men_age_30_tobacco');
        if (womenTobaccoCol === -1) missingColumns.push('Women_age_30_tobacco');
        if (priorityCol === -1) missingColumns.push('Priority_districts');
 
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
 
        let currentState = null; // Track the current state context for districts
 
        // Process each row, skipping the first row (headers)
        for (let i = 1; i < data.length; i++) {
            const row = data[i];
            if (!row || !Array.isArray(row)) {
                console.log(`Skipping row ${i}: Row is empty or invalid`);
                continue;
            }
 
            const state = row[stateCol]?.toString().trim();
            const districtName = row[districtCol]?.toString().trim();
            const menAlcohol = parseFloat(row[menAlcoholCol]);
            const womenAlcohol = parseFloat(row[womenAlcoholCol]);
            const menTobacco = parseFloat(row[menTobaccoCol]);
            const womenTobacco = parseFloat(row[womenTobaccoCol]);
            const priority = parseInt(row[priorityCol]);
 
            console.log(`Processing row ${i}:`, {
                state,
                districtName,
                menAlcohol,
                womenAlcohol,
                menTobacco,
                womenTobacco,
                priority
            });
 
            if (!state || isNaN(menAlcohol) || isNaN(womenAlcohol) || isNaN(menTobacco) || isNaN(womenTobacco)) {
                failedInserts.push({
                    state_district: `${state || 'Unknown'}/${districtName || 'Unknown'}`,
                    error: 'Invalid row data: Missing state or invalid alcohol/tobacco values'
                });
                continue;
            }
 
            try {
                // Check if this is a state-level row (state exists and district is empty)
                const stateLower = state.toLowerCase();
                if (stateMap.has(stateLower) && (!districtName || districtName === '')) {
                    const stateId = stateMap.get(stateLower);
                    currentState = { name: state, id: stateId };
 
                    // Check for duplicate state-level entry
                    const existingStateRecord = await executeQuery(
                        `SELECT 1 FROM alcohol_tobacco WHERE state_id = ? AND district_id IS NULL`,
                        [stateId]
                    );
 
                    if (existingStateRecord.length > 0) {
                        failedInserts.push({
                            state_district: state,
                            error: `Duplicate entry: State-level record for ${state} already exists`
                        });
                        continue;
                    }
 
                    // Insert state-level data into alcohol_tobacco
                    await executeQuery(
                        `INSERT INTO alcohol_tobacco (state_id, district_id, district_name, Men_age_30_alcohol, Women_age_30_alcohol, Men_age_30_tobacco, Women_age_30_tobacco)
                         VALUES (?, NULL, NULL, ?, ?, ?, ?)`,
                        [stateId, menAlcohol, womenAlcohol, menTobacco, womenTobacco]
                    );
                    console.log(`Inserted state-level data: ${state}, Men_age_30_alcohol: ${menAlcohol}, Women_age_30_alcohol: ${womenAlcohol}, Men_age_30_tobacco: ${menTobacco}, Women_age_30_tobacco: ${womenTobacco}`);
                    continue; // Move to the next row
                }
 
                // Handle district-level data
                if (!districtName) {
                    failedInserts.push({
                        state_district: `${state}/Unknown`,
                        error: 'Missing district name for district-level row'
                    });
                    continue;
                }
 
                // Only insert district rows where Priority districts is 1
                if (priority !== 1) {
                    console.log(`Skipping row ${i}: Priority districts is ${priority}, not 1`);
                    continue;
                }
 
                // Get state_id (case-insensitive)
                const stateId = stateMap.get(stateLower);
                if (!stateId) {
                    failedInserts.push({
                        state_district: `${state}/${districtName}`,
                        error: `State ${state} not found in states table`
                    });
                    continue;
                }
                currentState = { name: state, id: stateId };
 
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
                            state_district: `${state}/${districtName}`,
                            error: `District ID ${districtId} could not be inserted into districts table`
                        });
                        continue;
                    }
                    console.log(`New district inserted: ${districtName}, district_id: ${districtId}`);
                }
 
                // Check for duplicate district-level entry
                const existingRecord = await executeQuery(
                    `SELECT 1 FROM alcohol_tobacco WHERE state_id = ? AND district_id = ?`,
                    [stateId, districtId]
                );
 
                if (existingRecord.length > 0) {
                    failedInserts.push({
                        state_district: `${state}/${districtName}`,
                        error: `Duplicate entry: Record for state_id ${stateId} and district_id ${districtId} already exists`
                    });
                    console.log(`Skipping row ${i}: Duplicate entry for ${state}/${districtName}`);
                    continue;
                }
 
                // Insert district-level data into alcohol_tobacco
                await executeQuery(
                    `INSERT INTO alcohol_tobacco (state_id, district_id, district_name, Men_age_30_alcohol, Women_age_30_alcohol, Men_age_30_tobacco, Women_age_30_tobacco)
                     VALUES (?, ?, ?, ?, ?, ?, ?)`,
                    [stateId, districtId, districtName, menAlcohol, womenAlcohol, menTobacco, womenTobacco]
                );
                console.log(`Inserted district-level data: ${districtName}, Men_age_30_alcohol: ${menAlcohol}, Women_age_30_alcohol: ${womenAlcohol}, Men_age_30_tobacco: ${menTobacco}, Women_age_30_tobacco: ${womenTobacco}`);
 
            } catch (dbError) {
                failedInserts.push({
                    state_district: `${state}/${districtName || 'Unknown'}`,
                    error: `Database error: ${dbError.message}`
                });
                console.error(`Error processing ${state}/${districtName || 'Unknown'}: ${dbError.message}`);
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