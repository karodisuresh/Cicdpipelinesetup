const xlsx = require('xlsx');
const executeQuery = require('../models/executeQuery');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const stringSimilarity = require('string-similarity');
const moment = require('moment');

const PopulationInsert = async (req, res) => {
  try {
    if (!req.file) {
      console.error('No file selected for population insert');
      return res.status(400).json({
        status: false,
        message: 'No file selected'
      });
    }

    const filePath = req.file.path;
    const fileName = req.file.originalname;
    let workbook;

    try {
      workbook = xlsx.readFile(filePath);
    } catch (fileError) {
      console.error(`Invalid file format: ${fileError.message}`);
      return res.status(400).json({
        status: false,
        message: `Invalid file format. Please upload a valid Excel file: ${fileError.message}`
      });
    }

    const TimestampStr = new Date();
    const Timestamp = moment(TimestampStr).format("YYYY-MM-DD HH:mm:ss");

    // Get state names from the states table
    let stateNames = [];
    try {
      const states = await executeQuery('SELECT state_id, state_name FROM states');
      stateNames = states.map(row => ({ id: row.state_id, name: row.state_name.toLowerCase().trim() }));
      // console.log(`State names from database: ${JSON.stringify(stateNames.map(s => s.name))}`);
    } catch (dbError) {
      console.error(`Failed to fetch state names: ${dbError.message}`);
      return res.status(500).json({
        status: false,
        message: 'Failed to fetch state names from database',
        error: dbError.message
      });
    }

    // Identify matching sheets
    const sheetNames = workbook.SheetNames;
    // console.log(`Available sheet names: ${JSON.stringify(sheetNames)}`);
    const matchedSheets = [];
    const skippedSheets = [];
    const similarityThreshold = 0.4; // Leniency for sheet name matching

    for (const sheet of sheetNames) {
      const sheetNameLower = sheet.toLowerCase().trim().replace(/\s*(202[0-5]|\d+|[^\w\s])/g, '');
      let isMatched = false;
      let bestSimilarity = 0;
      let bestState = null;

      for (const state of stateNames) {
        const similarity = stringSimilarity.compareTwoStrings(sheetNameLower, state.name);
        // console.log(`Comparing sheet "${sheet}" (normalized: "${sheetNameLower}") with state "${state.name}": similarity = ${similarity}`);
        if (similarity >= similarityThreshold && similarity > bestSimilarity) {
          bestSimilarity = similarity;
          bestState = state;
        }
      }

      if (bestState) {
        matchedSheets.push({ sheet, stateId: bestState.id, stateName: bestState.name, similarity: bestSimilarity });
        isMatched = true;
        // console.log(`Matched sheet "${sheet}" to state "${bestState.name}" with similarity ${bestSimilarity}`);
      } else {
        skippedSheets.push({ sheet, reason: 'No matching state found', bestSimilarity, closestState: bestState?.name });
        // console.log(`Skipping sheet "${sheet}" (no matching state found, best similarity: ${bestSimilarity} with "${bestState?.name}")`);
      }
    }


    if (matchedSheets.length === 0) {
      fs.unlinkSync(filePath);
      console.error('No sheets match any state name in the database');
      return res.status(400).json({
        status: false,
        message: 'No sheets match any state name in the database',
        availableSheets: sheetNames,
        availableStates: stateNames.map(s => s.name),
        skippedSheets
      });
    }

    const globalFailedInserts = [];
    const skippedRows = []; // Track skipped rows

    // Process each matched sheet
    for (const { sheet, stateId, stateName } of matchedSheets) {
      // console.log(`Processing sheet: ${sheet} (state_id: ${stateId}, state_name: ${stateName})`);
      const data = xlsx.utils.sheet_to_json(workbook.Sheets[sheet], { header: 1, blankrows: false });
      if (data.length === 0) {
        globalFailedInserts.push({
          sheet,
          error: 'Sheet is empty'
        });
        console.error(`Sheet ${sheet} is empty`);
        continue;
      }

      // console.log(`First 5 rows of sheet ${sheet}: ${JSON.stringify(data.slice(0, 5))}`);

      // Find the first valid header row
      let headers = [];
      let headerRowIndex = 0;
      for (let i = 0; i < data.length; i++) {
        const row = data[i].map(cell => (cell ? cell.toString().trim() : '')).filter(cell => cell !== '');
        // console.log(`Checking row ${i} for headers in sheet ${sheet}: ${JSON.stringify(row)}`);
        if (row.some(cell => cell.toLowerCase().includes('state') || cell.toLowerCase().includes('district') || cell.toLowerCase().includes('blocks') || cell.toLowerCase().includes('population'))) {
          const uniqueHeaders = [];
          const seen = new Set();
          row.forEach(header => {
            if (!seen.has(header.toLowerCase()) && header) {
              uniqueHeaders.push(header);
              seen.add(header.toLowerCase());
            }
          });
          headers = uniqueHeaders;
          headerRowIndex = i;
          break;
        }
      }

      if (headers.length === 0) {
        globalFailedInserts.push({
          sheet,
          error: 'No valid header row found',
          availableHeaders: data[0]
        });
        console.error(`No valid header row found in sheet ${sheet}`);
        continue;
      }

      // console.log(`Selected header row at index ${headerRowIndex} for sheet ${sheet}: ${JSON.stringify(headers)}`);

      // Validate headers with fuzzy matching
      const requiredHeaders = ['State/ Districts', 'Blocks', 'Total Population FY 2024-25'];
      const headerMap = {};
      const headerSimilarityThreshold = 0.8;

      requiredHeaders.forEach(requiredHeader => {
        let bestMatch = null;
        let bestScore = 0;
        headers.forEach(header => {
          const similarity = stringSimilarity.compareTwoStrings(
            header.toLowerCase().trim(),
            requiredHeader.toLowerCase().trim()
          );
          // console.log(`Comparing header "${header}" with required "${requiredHeader}" in sheet ${sheet}: similarity = ${similarity}`);
          if (similarity > bestScore && similarity >= headerSimilarityThreshold) {
            bestScore = similarity;
            bestMatch = header;
          }
        });
        headerMap[requiredHeader] = bestMatch;
      });

      const missingHeaders = requiredHeaders.filter(header => !headerMap[header]);
      if (missingHeaders.length > 0) {
        globalFailedInserts.push({
          sheet,
          error: `Missing required headers: ${missingHeaders.join(', ')}`,
          availableHeaders: headers
        });
        console.error(`Missing required headers in sheet ${sheet}: ${missingHeaders.join(', ')}`);
        continue;
      }

      const failedInserts = [];
      let currentState = { name: stateName, id: stateId };
      let stateTotal = 0;
      let districtTotals = {};
      let talukaCounts = {};
      const districtNameMap = new Map();

      // Begin transaction for this sheet
      try {
        await executeQuery('START TRANSACTION');

        // Fetch existing districts for the current state
        const existingDistricts = await executeQuery(
          `SELECT district_id, district_name, total_population FROM districts WHERE state_id = ?`,
          [currentState.id]
        );
        existingDistricts.forEach(d => {
          const normalizedName = d.district_name.toLowerCase()
            .replace(/\(total\)/i, '')
            .replace(/\s+/g, ' ')
            .replace(/hills?$/, 'hill')
            .replace(/(.)\1+/g, '$1') // Remove duplicate consecutive letters
            .trim();
          districtNameMap.set(normalizedName, { id: d.district_id, total_population: d.total_population || 0, name: d.district_name });
        });
        // console.log(`Existing districts for state ${stateName}: ${JSON.stringify([...districtNameMap.entries()])}`);

        for (const row of data.slice(headerRowIndex + 1)) {
          if (!row || row.every(val => val == null || val === '')) {
            // console.log(`Skipping empty row in sheet ${sheet}`);
            continue;
          }

          const stateDistrictName = row[headers.indexOf(headerMap['State/ Districts'])] ? row[headers.indexOf(headerMap['State/ Districts'])].toString().trim() : '';
          const blockName = row[headers.indexOf(headerMap['Blocks'])] ? row[headers.indexOf(headerMap['Blocks'])].toString().trim() : '';
          const populationRaw = row[headers.indexOf(headerMap['Total Population FY 2024-25'])] ? row[headers.indexOf(headerMap['Total Population FY 2024-25'])] : null;
          const population = populationRaw != null ? parseInt(populationRaw, 10) : null;

          if (!stateDistrictName) {
            skippedRows.push({
              sheet,
              row: JSON.stringify(row),
              reason: 'Missing State/ Districts'
            });
            // console.log(`Skipping row with missing State/ Districts in sheet ${sheet}: ${JSON.stringify(row)}`);
            continue;
          }

          // console.log(`Processing row in sheet ${sheet}: ${JSON.stringify({ stateDistrictName, blockName, population })}`);

          // Normalize district/state name for comparison
          const normalizedStateDistrictName = stateDistrictName.toLowerCase()
            .replace(/\(total\)/i, '')
            .replace(/\s+/g, ' ')
            .replace(/hills?$/, 'hill')
            .replace(/(.)\1+/g, '$1')
            .trim();

          // Handle state (total) row
          if (!blockName && stringSimilarity.compareTwoStrings(normalizedStateDistrictName, stateName.toLowerCase().trim()) >= 0.7) {
            try {
              const existingState = await executeQuery(
                'SELECT state_id FROM states WHERE LOWER(state_name) = ?',
                [normalizedStateDistrictName]
              );
              if (existingState.length > 0) {
                currentState = { name: stateDistrictName.replace(/\(total\)/i, '').trim().toUpperCase(), id: existingState[0].state_id };
              } else {
                currentState = { name: stateDistrictName.replace(/\(total\)/i, '').trim().toUpperCase(), id: stateId || uuidv4() };
              }
              await executeQuery(
                `INSERT INTO states (state_id, state_name, total_population, updated_at) 
                 VALUES (?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE 
                 state_name = VALUES(state_name), 
                 total_population = VALUES(total_population),
                 updated_at = VALUES(updated_at)`,
                [currentState.id, currentState.name, population, Timestamp]
              );
              // console.log(`Inserted/Updated state: ${currentState.name} (state_id: ${currentState.id}, total_population: ${population}) in sheet ${sheet}`);
            } catch (stateError) {
              failedInserts.push({
                name: stateDistrictName,
                error: `State insertion failed: ${stateError.message}, Row: ${JSON.stringify(row)}`
              });
              // console.log(`State insertion failed in sheet ${sheet}: ${stateError.message}`);
              continue;
            }
            stateTotal = population || 0;
            districtTotals = {};
            talukaCounts = {};
            continue;
          }

          // Handle district (total) row or taluka row
          const districtNameRaw = stateDistrictName.replace(/\(total\)/i, '').trim();
          const districtName = districtNameRaw.toUpperCase();
          const normalizedDistrictName = districtNameRaw.toLowerCase()
            .replace(/\s+/g, ' ')
            .replace(/hills?$/, 'hill')
            .replace(/(.)\1+/g, '$1')
            .trim();

          let districtId = null;
          let existingPopulation = 0;
          let bestMatch = null;
          let bestSimilarity = 0;
          const districtSimilarityThreshold = 0.9; // Fuzzy matching threshold for districts

          // Check for existing district with fuzzy matching
          for (const [existingNormalizedName, existing] of districtNameMap.entries()) {
            const similarity = stringSimilarity.compareTwoStrings(normalizedDistrictName, existingNormalizedName);
            // console.log(`Comparing district "${normalizedDistrictName}" with existing "${existingNormalizedName}": similarity = ${similarity}`);
            if (similarity >= districtSimilarityThreshold && similarity > bestSimilarity) {
              bestSimilarity = similarity;
              bestMatch = existing;
            }
          }

          if (bestMatch) {
            districtId = bestMatch.id;
            existingPopulation = bestMatch.total_population;
            // console.log(`Found existing district: ${districtName} (normalized: ${normalizedDistrictName}, district_id: ${districtId}, similarity: ${bestSimilarity}) in sheet ${sheet}`);
          } else {
            districtId = uuidv4();
            districtNameMap.set(normalizedDistrictName, { id: districtId, total_population: 0, name: districtName });
            // console.log(`New district: ${districtName} (normalized: ${normalizedDistrictName}, district_id: ${districtId}) in sheet ${sheet}`);
          }

          districtTotals[districtName] = districtTotals[districtName] || existingPopulation;
          talukaCounts[districtName] = talukaCounts[districtName] || [];

          if (!blockName) {
            // District (total) row
            districtTotals[districtName] = population || districtTotals[districtName];
            try {
              await executeQuery(
                `INSERT INTO districts (district_id, district_name, state_id, total_population, updated_at) 
                 VALUES (?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE 
                 district_name = VALUES(district_name), 
                 total_population = VALUES(total_population),
                 updated_at = VALUES(updated_at)`,
                [
                  districtId,
                  districtName,
                  currentState.id,
                  districtTotals[districtName],
                  Timestamp
                ]
              );
              districtNameMap.set(normalizedDistrictName, { id: districtId, total_population: districtTotals[districtName], name: districtName });
              // console.log(`Inserted/Updated district: ${districtName} (district_id: ${districtId}) in sheet ${sheet}`);
            } catch (districtError) {
              failedInserts.push({
                name: districtName,
                error: `District insertion failed: ${districtError.message}, Row: ${JSON.stringify(row)}`
              });
              // console.log(`District insertion failed in sheet ${sheet}: ${districtError.message}`);
              continue;
            }
            continue;
          }

          // Handle taluka (block) row
          const normalizedTalukaName = blockName.toLowerCase().trim();
          let talukaId = null;
          let talukaPopulation = population;

          try {
            const existingTaluka = await executeQuery(
              `SELECT taluka_id, population FROM talukas 
               WHERE LOWER(taluka_name) = ? AND district_id = ?`,
              [normalizedTalukaName, districtId]
            );
            if (existingTaluka.length > 0) {
              talukaId = existingTaluka[0].taluka_id;
              talukaPopulation = talukaPopulation != null ? talukaPopulation : existingTaluka[0].population;
              // console.log(`Found existing taluka: ${blockName} (taluka_id: ${talukaId}) in sheet ${sheet}`);
            }
          } catch (talukaCheckError) {
            // console.log(`Error checking existing taluka in sheet ${sheet}: ${talukaCheckError.message}`);
          }

          if (!talukaId) {
            talukaId = uuidv4();
            // console.log(`New taluka: ${blockName} (taluka_id: ${talukaId}) in sheet ${sheet}`);
          }

          const taluka = { name: blockName, population: talukaPopulation, id: talukaId };
          talukaCounts[districtName] = talukaCounts[districtName] || [];
          talukaCounts[districtName].push({ name: taluka.name, population: taluka.population });
          districtTotals[districtName] += talukaPopulation || 0;

          try {
           
            await executeQuery(
              `INSERT INTO districts (district_id, district_name, state_id, total_population, updated_at) 
               VALUES (?, ?, ?, ?, ?)
               ON DUPLICATE KEY UPDATE 
               district_name = VALUES(district_name), 
               total_population = VALUES(total_population),
               updated_at = VALUES(updated_at)`,
              [
                districtId,
                districtName,
                currentState.id,
                districtTotals[districtName],
                Timestamp
              ]
            );
            districtNameMap.set(normalizedDistrictName, { id: districtId, total_population: districtTotals[districtName], name: districtName });
            // console.log(`Inserted/Updated district: ${districtName} (district_id: ${districtId}) in sheet ${sheet}`);
          } catch (districtError) {
            failedInserts.push({
              name: districtName,
              error: `District insertion failed: ${districtError.message}, Row: ${JSON.stringify(row)}`
            });
            // console.log(`District insertion failed in sheet ${sheet}: ${districtError.message}`);
            continue;
          }

          try {
            // console.log(`Taluka insert parameters for sheet ${sheet}:`, {
            //   taluka_id: taluka.id,
            //   taluka_name: taluka.name,
            //   district_id: districtId,
            //   population: taluka.population,
            //   updated_at: Timestamp
            // });
            await executeQuery(
              `INSERT INTO talukas (taluka_id, taluka_name, district_id, population, updated_at) 
               VALUES (?, ?, ?, ?, ?)
               ON DUPLICATE KEY UPDATE 
               taluka_name = VALUES(taluka_name), 
               population = VALUES(population),
               updated_at = VALUES(updated_at)`,
              [
                taluka.id,
                taluka.name,
                districtId,
                taluka.population,
                Timestamp
              ]
            );
            // console.log(`Inserted/Updated taluka: ${taluka.name} (taluka_id: ${taluka.id}) in sheet ${sheet}`);
          } catch (talukaError) {
            failedInserts.push({
              name: taluka.name,
              error: `Taluka insertion failed: ${talukaError.message}, Row: ${JSON.stringify(row)}`
            });
            // console.log(`Taluka insertion failed in sheet ${sheet}: ${talukaError.message}`);
            continue;
          }
        }

        // Validate population totals (relaxed)
        if (currentState) {
          const districtSum = Object.values(districtTotals).reduce((sum, pop) => sum + (pop || 0), 0) || 0;
          if (districtSum !== stateTotal && districtSum !== 0 && stateTotal !== 0) {
            // console.log(`Warning: State ${currentState.name} total (${stateTotal}) != district sum (${districtSum}) in sheet ${sheet}`);
          }

          for (const districtName in talukaCounts) {
            const talukaSum = talukaCounts[districtName].reduce((sum, taluka) => sum + (taluka.population || 0), 0) || 0;
            if (talukaSum !== districtTotals[districtName] && talukaSum !== 0) {
              failedInserts.push({
                name: districtName,
                error: `District total population (${districtTotals[districtName]}) does not match sum of talukas (${talukaSum})`
              });
              // console.log(`Validation failed: District ${districtName} total (${districtTotals[districtName]}) != taluka sum (${talukaSum}) in sheet ${sheet}`);
            }
          }
        }

        // Check if any valid rows were processed
        const hasValidRows = data.slice(headerRowIndex + 1).some(row => 
          row && !row.every(val => val == null || val === '') && row[headers.indexOf(headerMap['State/ Districts'])]?.toString().trim()
        );

        if (failedInserts.length > 0 || !hasValidRows) {
          await executeQuery('ROLLBACK');
          console.error(`Insertion failed for sheet ${sheet} due to errors or no valid rows: ${JSON.stringify(failedInserts)}`);
          globalFailedInserts.push(...failedInserts.map(f => ({ ...f, sheet })));
          continue;
        }

        await executeQuery('COMMIT');
        // console.log(`Population data imported successfully for sheet ${sheet}`);
      } catch (err) {
        await executeQuery('ROLLBACK').catch(rollbackErr => {
          console.error(`Rollback error for sheet ${sheet}: ${rollbackErr.message}`);
        });
        console.error(`Database error for sheet ${sheet}: ${err.message}`);
        globalFailedInserts.push({
          sheet,
          error: `Database error: ${err.message}`
        });
      }
    }

    // Clean up file
    try {
      fs.unlinkSync(filePath);
    } catch (unlinkError) {
      console.error(`Error deleting file: ${unlinkError.message}`);
    }

    if (globalFailedInserts.length > 0) {
      console.error(`Insertion completed with issues: ${JSON.stringify(globalFailedInserts)}`);
      return res.status(400).json({
        status: false,
        message: 'Data insertion failed due to issues',
        failedInserts: globalFailedInserts,
        skippedSheets,
        skippedRows
      });
    }

    // console.log('All population data imported successfully');
    return res.status(200).json({
      status: true,
      message: 'All population data imported successfully',
      skippedSheets,
      skippedRows
    });
  } catch (err) {
    console.error(`Critical error in PopulationInsert: ${err.message}`);
    try {
      if (fs.existsSync(req.file?.path)) {
        fs.unlinkSync(req.file.path);
      }
    } catch (unlinkError) {
      console.error(`Error cleaning up file: ${unlinkError.message}`);
    }
    return res.status(500).json({
      status: false,
      message: 'Failed to process population data import',
      error: err.message
    });
  }
};

module.exports = { PopulationInsert };