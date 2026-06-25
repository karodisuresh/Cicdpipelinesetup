const xlsx = require('xlsx');
const executeQuery = require('../models/executeQuery');
const fs = require('fs');
const { databaseLogger, requestLogger, responseLogger } = require('../Controller/logger');
const excelSerialToDateTime = (serial) => {
  if (!serial) return null;
  const milliseconds = (serial - 25569) * 86400 * 1000;
  const date = new Date(milliseconds);
  return date.toISOString().slice(0, 19).replace('T', ' ');
};
// Helper function to determine quarter and year from file name
const getQuarterAndYearFromFileName = (fileName) => {
  const lowerFileName = fileName.toLowerCase();
  let quarter = null;
  let year = null;
  let isTillFormat = false;

  // Define quarter mappings
  const quarterMap = {
    'jan to mar': 'Q1',
    'apr to jun': 'Q2',
    'jul to sep': 'Q3',
    'oct to dec': 'Q4',
    'till-mar': 'Q1',
    'till-jun': 'Q2',
    'till-sep': 'Q3',
    'till-dec': 'Q4'
  };

  // Check for quarter and detect if "Till" format
  for (const [pattern, q] of Object.entries(quarterMap)) {
    if (lowerFileName.includes(pattern)) {
      quarter = q;
      if (pattern.startsWith('till-')) {
        isTillFormat = true;
      }
      break;
    }
  }

  // Extract year using regex
  const yearMatch = lowerFileName.match(/(\d{4})/);
  if (yearMatch) {
    year = yearMatch[0];
  }

  if (!quarter || !year) {
    return null;
  }

  // Return format based on whether "Till" is present
  return isTillFormat ? `Till-${quarter}-${year}` : `${quarter}-${year}`;
};
const User_Report_CHC_InsertFacilityData = async (req, res) => {
  try {
    if (!req.file) {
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
      return res.status(500).json({
        status: false,
        message: `Invalid file format. Please upload a valid Excel file: ${fileError.message}`
      });
    }
    // Determine quarter and year from file name
    const quarter = getQuarterAndYearFromFileName(fileName);
    if (!quarter) {
      try {
        fs.unlinkSync(filePath);
      } catch (unlinkError) {
        console.error('Error deleting file:', unlinkError);
      }
      return res.status(400).json({
        status: false,
        message: 'Invalid or unrecognized quarter/year in file name'
      });
    }

    // Helper function to convert Excel serial date to MySQL DATETIME
    const convertExcelDate = (serial) => {
      if (!serial || isNaN(serial)) return '';
      const excelEpoch = new Date(1900, 0, 1);
      const days = Math.floor(serial) - 2;
      const milliseconds = Math.round((serial % 1) * 24 * 60 * 60 * 1000);
      const date = new Date(excelEpoch.getTime() + days * 24 * 60 * 60 * 1000 + milliseconds);
      // Format as YYYY-MM-DD HH:MM:SS
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      const hours = String(date.getHours()).padStart(2, '0');
      const minutes = String(date.getMinutes()).padStart(2, '0');
      const seconds = String(date.getSeconds()).padStart(2, '0');
      return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
    };

    const sheetName = workbook.SheetNames[0];
    const data = xlsx.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1 });

    // Log all headers from the first row
    const headers = data[0];
    // console.log('Excel Headers:', headers);

    // Convert rows to objects using headers
    const rows = xlsx.utils.sheet_to_json(workbook.Sheets[sheetName]);

    const failedInserts = [];
    const existingData = [];

    for (const row of rows) {
      try {
        // Skip empty rows
        if (!row || Object.keys(row).length === 0 || Object.values(row).every(val => val == null || val === '')) {
          // console.log('Skipping empty row');
          continue;
        }


        // Normalize IDs and strings
        const reportId = row['#'] ? row['#'].toString().trim() : '';
        const reportFor = row['REPORT FOR'] ? row['REPORT FOR'].toString().trim() : '';
        const reportGeneratedFor = row['REPORT GENERATED FOR'] ? row['REPORT GENERATED FOR'].toString().trim() : '';
        let reportGeneratedAt = row['REPORT GENERATED AT'] ? row['REPORT GENERATED AT'].toString().trim() : '';
        // Convert REPORT GENERATED AT if it's a serial date
        if (!isNaN(reportGeneratedAt) && reportGeneratedAt.includes('.')) {
          reportGeneratedAt = convertExcelDate(parseFloat(reportGeneratedAt));
        }
        const stateName = row['STATE NAME'] ? row['STATE NAME'].toString().trim() : '';
        const stateId = row['STATE ID'] ? row['STATE ID'].toString().trim() : '';
        const districtName = row['DISTRICT NAME'] ? row['DISTRICT NAME'].toString().trim() : '';
        const districtId = row['DISTRICT ID'] ? row['DISTRICT ID'].toString().trim() : '';
        const facilityName = row['FACILITY NAME'] ? row['FACILITY NAME'].toString().trim() : '';
        const facilityId = row['FACILITY ID'] ? row['FACILITY ID'].toString().trim() : '';
        const facilityType = row['FACILITY TYPE'] ? row['FACILITY TYPE'].toString().trim() : '';
        const userRoleId = row['USER ROLE ID'] ? row['USER ROLE ID'].toString().trim() : '';
        const userRole = row['USER ROLE'] ? row['USER ROLE'].toString().trim() : '';
        const activeUserLoggedInOnce = row['ACTIVE USER LOGGED IN ONCE'] ? parseInt(row['ACTIVE USER LOGGED IN ONCE'], 10) : null;
        const registeredUser = row['REGISTERED USER'] ? parseInt(row['REGISTERED USER'], 10) : null;

  

        // Validate required fields
        const missingFields = [];
        if (!reportId) missingFields.push('REPORT ID (#)');
        if (!reportFor) missingFields.push('REPORT FOR');
        if (!reportGeneratedFor) missingFields.push('REPORT GENERATED FOR');
        if (!reportGeneratedAt) missingFields.push('REPORT GENERATED AT');
        if (!stateId) missingFields.push('STATE ID');
        if (!stateName) missingFields.push('STATE NAME');
        if (!districtId) missingFields.push('DISTRICT ID');
        if (!districtName) missingFields.push('DISTRICT NAME');
        if (!facilityId) missingFields.push('FACILITY ID');
        if (!facilityName) missingFields.push('FACILITY NAME');
        if (!facilityType) missingFields.push('FACILITY TYPE');
        if (!userRoleId) missingFields.push('USER ROLE ID');
        if (!userRole) missingFields.push('USER ROLE');

        if (missingFields.length > 0) {
          failedInserts.push({
            facilityName: facilityName || 'Unknown',
            error: `Missing or empty required fields: ${missingFields.join(', ')}`
          });
          continue;
        }

        // Validate datetime format for reportGeneratedAt
        const datetimeRegex = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
        if (!datetimeRegex.test(reportGeneratedAt)) {
          failedInserts.push({
            facilityName: facilityName || 'Unknown',
            error: `Invalid datetime format for REPORT GENERATED AT: ${reportGeneratedAt}`
          });
          continue;
        }

     

        // Insert into states
        await executeQuery(
          `INSERT IGNORE INTO states (state_id, state_name) VALUES (?, ?)`,
          [stateId, stateName]
        );

        // Verify state_id exists
        const stateExists = await executeQuery(
          `SELECT 1 FROM states WHERE state_id = ?`,
          [stateId]
        );
        if (stateExists.length === 0) {
          failedInserts.push({
            facilityName: facilityName || 'Unknown',
            error: `State ID ${stateId} does not exist in states table`
          });
          continue;
        }

        // Insert into districts
        await executeQuery(
          `INSERT IGNORE INTO districts (district_id, district_name, state_id) VALUES (?, ?, ?)`,
          [districtId, districtName, stateId]
        );

        // Verify district_id exists
        const districtExists = await executeQuery(
          `SELECT 1 FROM districts WHERE district_id = ?`,
          [districtId]
        );
        if (districtExists.length === 0) {
          failedInserts.push({
            facilityName: facilityName || 'Unknown',
            error: `District ID ${districtId} could not be inserted into districts table`
          });
          continue;
        }

        // Insert into facilities
        try {
          await executeQuery(
            `INSERT IGNORE INTO facilities (
              facility_id, facility_name, facility_type, district_id
            ) VALUES (?, ?, ?, ?)`,
            [
              facilityId, facilityName, facilityType, districtId,
              
            ]
          );
        } catch (facilityError) {
          if (facilityError.code === 'ER_DUP_ENTRY') {
            failedInserts.push({
              facilityName: facilityName || 'Unknown',
              error: `Duplicate report id: ${reportId}`
            });
            continue;
          }
          failedInserts.push({
            facilityName: facilityName || 'Unknown',
            error: `Facility insertion failed: ${facilityError.message}`
          });
          continue;
        }

        
        // Insert into user_roles
        try {
          await executeQuery(
            `INSERT IGNORE INTO user_roles (user_role_id, user_role) VALUES (?, ?)`,
            [userRoleId, userRole]
          );
        } catch (userRoleError) {
          if (userRoleError.code === 'ER_DUP_ENTRY') {
            failedInserts.push({
              facilityName: facilityName || 'Unknown',
              error: `Duplicate user role ID: ${userRoleId}`
            });
            continue;
          }
          failedInserts.push({
            facilityName: facilityName || 'Unknown',
            error: `User role insertion failed: ${userRoleError.message}`
          });
          continue;
        }

        // Verify user_role_id exists
        const userRoleExists = await executeQuery(
          `SELECT 1 FROM user_roles WHERE user_role_id = ?`,
          [userRoleId]
        );
        if (userRoleExists.length === 0) {
          failedInserts.push({
            facilityName: facilityName || 'Unknown',
            error: `User Role ID ${userRoleId} could not be inserted into user_roles table`
          });
          continue;
        }

         // Check for existing record
       const existingReport = await executeQuery(
          `SELECT 1 FROM user_report_chc_dh
           WHERE report_for = ?
           AND report_generated_for = ?
           AND report_generated_at = ?
           AND facility_id = ?
           AND user_role_id = ?
           AND (active_user_logged_in_once = ? OR (active_user_logged_in_once IS NULL AND ? IS NULL))
           AND (registered_user = ? OR (registered_user IS NULL AND ? IS NULL))`,
          [
            reportFor,
            reportGeneratedFor,
            reportGeneratedAt,
            facilityId,
            userRoleId,
            activeUserLoggedInOnce,
            activeUserLoggedInOnce,
            registeredUser,
            registeredUser
          ]
        );
 
        if (existingReport.length > 0) {
          existingData.push({
            facilityName: facilityName || 'Unknown',
            message: `Duplicate data found for report_for: ${reportFor}, report_generated_for: ${reportGeneratedFor}, report_generated_at: ${reportGeneratedAt}, subcenter_id: ${facilityId}, user_role_id: ${userRoleId}`
          });
          continue;
        }


        // Insert into user_report_chc_dh
        try {
          await executeQuery(
            `INSERT INTO user_report_chc_dh (
              report_for, report_generated_for, report_generated_at, facility_id, 
              user_role_id, active_user_logged_in_once, registered_user, quarter
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              reportFor,
              reportGeneratedFor,
              reportGeneratedAt,
              facilityId,
              userRoleId,
              activeUserLoggedInOnce,
              registeredUser,
              quarter 
            ]
          );
        } catch (reportError) {
          if (reportError.code === 'ER_DUP_ENTRY') {
            failedInserts.push({
              facilityName: facilityName || 'Unknown',
              error: `Duplicate report id in user_report_chc_dh: ${reportId}`
            });
            continue;
          }
          failedInserts.push({
            facilityName: facilityName || 'Unknown',
            error: `user_report_chc_dh insertion failed: ${reportError.message}`
          });
          continue;
        }

      } catch (rowError) {
        console.error(`Error processing row for ${row['FACILITY NAME'] || 'Unknown'}:`, rowError);
        failedInserts.push({
          facilityName: row['FACILITY NAME'] || 'Unknown',
          error: `Row processing failed: ${rowError.message}`
        });
      }
    }

    try {
      fs.unlinkSync(filePath);
    } catch (unlinkError) {
      console.error('Error deleting file:', unlinkError);
    }

    if (failedInserts.length > 0 || existingData.length > 0) {
      console.log('Failed Inserts:', failedInserts);
      return res.status(200).json({
        status: false,
        message: 'Data insertion failed for duplicate Entry',
        failedInserts: failedInserts.length > 0 ? failedInserts : undefined,
        existingData: existingData.length > 0 ? existingData : undefined
      });
    }

    res.status(200).json({
      status: true,
      message: 'Data imported successfully'
    });
  } catch (err) {
    console.error('Critical error in InsertFacilityData:', err);
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (unlinkError) {
      console.error('Error cleaning up file:', unlinkError);
    }
    res.status(500).json({
      status: false,
      message: 'Failed to process data import',
      error: err.message
    });
  }
};

module.exports=User_Report_CHC_InsertFacilityData;