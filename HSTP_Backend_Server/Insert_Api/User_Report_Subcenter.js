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


const User_Report_Subcenter_InsertFacilityData = async (req, res) => {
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
    // Determine quarter from file name
    const quarter = getQuarterAndYearFromFileName(fileName);
          if (!quarter) {
            try {
              fs.unlinkSync(filePath);
            } catch (unlinkError) {
              console.error('Error deleting file:', unlinkError);
            }
            return res.status(400).json({
              status: false,
              message: 'Invalid or unrecognized quarter in file name'
            });
          }

    // Helper function to convert Excel serial date to MySQL DATETIME
    const convertExcelDate = (serial) => {
      if (!serial || isNaN(serial)) return '';
      const excelEpoch = new Date(1900, 0, 1);
      const days = Math.floor(serial) - 2;
      const milliseconds = Math.round((serial % 1) * 24 * 60 * 60 * 1000);
      const date = new Date(excelEpoch.getTime() + days * 24 * 60 * 60 * 1000 + milliseconds);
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
        if (!isNaN(reportGeneratedAt) && reportGeneratedAt.includes('.')) {
          reportGeneratedAt = convertExcelDate(parseFloat(reportGeneratedAt));
        }
        const stateName = row['STATE NAME'] ? row['STATE NAME'].toString().trim() : '';
        const stateId = row['STATE ID'] ? row['STATE ID'].toString().trim() : '';
        const districtName = row['DISTRICT NAME'] ? row['DISTRICT NAME'].toString().trim() : '';
        const districtId = row['DISTRICT ID'] ? row['DISTRICT ID'].toString().trim() : '';
        const talukaName = row['TALUKA NAME'] ? row['TALUKA NAME'].toString().trim() : '';
        const talukaId = row['TALUKA ID'] ? row['TALUKA ID'].toString().trim() : '';
        const phcName = row['PHC NAME'] ? row['PHC NAME'].toString().trim() : '';
        const phcId = row['PHC ID'] ? row['PHC ID'].toString().trim() : '';
        const subcenter_name=row['SUBCENTER NAME'] ?row['SUBCENTER NAME'].toString().trim() : '';
        const subcenterId = row['SUBCENTER ID'] ?row['SUBCENTER ID'].toString().trim() : '';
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
        if (!talukaId) missingFields.push('TALUKA ID');
        if (!talukaName) missingFields.push('TALUKA NAME');
        if (!phcId) missingFields.push('PHC ID');
        if (!phcName) missingFields.push('PHC NAME');
        if (!subcenterId) missingFields.push('SUBCENTER ID');
        if (!subcenter_name) missingFields.push('SUBCENTER NAME');
        if (!userRoleId) missingFields.push('USER ROLE ID');
        if (!userRole) missingFields.push('USER ROLE');

        if (missingFields.length > 0) {
          failedInserts.push({
            phcName: phcName || 'Unknown',
            error: `Missing or empty required fields: ${missingFields.join(', ')}`
          });
          continue;
        }

        // Validate datetime format for reportGeneratedAt
        const datetimeRegex = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
        if (!datetimeRegex.test(reportGeneratedAt)) {
          failedInserts.push({
            phcName: phcName || 'Unknown',
            error: `Invalid datetime format for REPORT GENERATED AT: ${reportGeneratedAt}`
          });
          continue;
        }

        // Debug: Log normalized row data
     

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
            subcenter_name: subcenter_name || 'Unknown',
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
            subcenter_name: subcenter_name || 'Unknown',
            error: `District ID ${districtId} could not be inserted into districts table`
          });
          continue;
        }

        // Insert into talukas
        await executeQuery(
          `INSERT IGNORE INTO talukas (taluka_id, taluka_name, district_id) VALUES (?, ?, ?)`,
          [talukaId, talukaName, districtId]
        );

        // Verify taluka_id exists
        const talukaExists = await executeQuery(
          `SELECT 1 FROM talukas WHERE taluka_id = ?`,
          [talukaId]
        );
        if (talukaExists.length === 0) {
          failedInserts.push({
            subcenter_name: subcenter_name || 'Unknown',
            error: `Taluka ID ${talukaId} could not be inserted into talukas table`
          });
          continue;
        }

        // Insert into phcs
        try {
          await executeQuery(
            `INSERT IGNORE INTO phcs (phc_id, phc_name, taluka_id) VALUES (?, ?, ?)`,
            [phcId, phcName, talukaId]
          );
        } catch (phcError) {
          if (phcError.code === 'ER_DUP_ENTRY') {
            failedInserts.push({
              subcenter_name: subcenter_name || 'Unknown',
              error: `Duplicate PHC ID: ${phcId}`
            });
            continue;
          }
          failedInserts.push({
            subcenter_name: subcenter_name || 'Unknown',
            error: `PHC insertion failed: ${phcError.message}`
          });
          continue;
        }

        // Verify phc_id exists
        const phcExists = await executeQuery(
          `SELECT 1 FROM phcs WHERE phc_id = ?`,
          [phcId]
        );
        if (phcExists.length === 0) {
          failedInserts.push({
            subcenter_name: subcenter_name || 'Unknown',
            error: `PHC ID ${phcId} could not be inserted into phcs table`
          });
          continue;
        }

        //Insert into Subcenter
         try {
          await executeQuery(
            `INSERT IGNORE INTO subcenters (subcenter_id, subcenter_name, phc_id) VALUES (?, ?, ?)`,
            [subcenterId, subcenter_name, phcId]
          );
        } catch (userRoleError) {
          if (userRoleError.code === 'ER_DUP_ENTRY') {
            failedInserts.push({
              subcenter_name: subcenter_name || 'Unknown',
              error: `Duplicate user role ID: ${subcenterId}`
            });
            continue;
          }
          failedInserts.push({
            subcenter_name: subcenter_name || 'Unknown',
            error: `User role insertion failed: ${userRoleError.message}`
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
              subcenter_name: subcenter_name || 'Unknown',
              error: `Duplicate user role ID: ${userRoleId}`
            });
            continue;
          }
          failedInserts.push({
            subcenter_name: subcenter_name || 'Unknown',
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
            subcenter_name: subcenter_name || 'Unknown',
            error: `User Role ID ${userRoleId} could not be inserted into user_roles table`
          });
          continue;
        }

        const existingReport = await executeQuery(
          `SELECT 1 FROM user_report_subcenter
           WHERE report_for = ?
           AND report_generated_for = ?
           AND report_generated_at = ?
           AND subcenter_id = ?
           AND user_role_id = ?
           AND (active_user_logged_in_once = ? OR (active_user_logged_in_once IS NULL AND ? IS NULL))
           AND (registered_user = ? OR (registered_user IS NULL AND ? IS NULL))`,
          [
            reportFor,
            reportGeneratedFor,
            reportGeneratedAt,
            subcenterId,
            userRoleId,
            activeUserLoggedInOnce,
            activeUserLoggedInOnce,
            registeredUser,
            registeredUser
          ]
        );
 
        if (existingReport.length > 0) {
          existingData.push({
            subcenter_name: subcenter_name || 'Unknown',
            message: `Duplicate data found for report_for: ${reportFor}, report_generated_for: ${reportGeneratedFor}, report_generated_at: ${reportGeneratedAt}, subcenter_id: ${subcenterId}, user_role_id: ${userRoleId}`
          });
          continue;
        }


        // Insert into user_report_phc
        try {
          await executeQuery(
            `INSERT INTO user_report_subcenter (
              report_for, report_generated_for, report_generated_at, subcenter_id,
              user_role_id, active_user_logged_in_once, registered_user, quarter 
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              reportFor,
              reportGeneratedFor,
              reportGeneratedAt,
              subcenterId,
              userRoleId,
              activeUserLoggedInOnce,
              registeredUser,
              quarter
            ]
          );
        } catch (reportError) {
          if (reportError.code === 'ER_DUP_ENTRY') {
            failedInserts.push({
              subcenter_name: subcenter_name || 'Unknown',
              error: `Duplicate report id in user_report_phc: ${reportId}`
            });
            continue;
          }
          failedInserts.push({
            subcenter_name: subcenter_name || 'Unknown',
            error: `user_report_phc insertion failed: ${reportError.message}`
          });
          continue;
        }

      } catch (rowError) {
        console.error(`Error processing row for ${row['SUBCENTER NAME'] || 'Unknown'}:`, rowError);
        failedInserts.push({
          subcenter_name: row['SUBCENTER NAME'] || 'Unknown',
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
        message: 'Data insertion failed  for  duplicate Entry  ',
        failedInserts: failedInserts.length > 0 ? failedInserts : undefined,
        existingData: existingData.length > 0 ? existingData : undefined
      });
    }

    res.status(200).json({
      status: true,
      message: 'Data imported successfully'
    });
  } catch (err) {
    console.error('Critical error in User_Report_Phc_InsertFacilityData:', err);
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

module.exports = User_Report_Subcenter_InsertFacilityData;