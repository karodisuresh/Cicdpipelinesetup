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

// Helper function to convert Excel serial date to MySQL DATETIME
   

const getQuarter = (dateInput) => {

  if (typeof dateInput === 'string' && dateInput.includes(' To ')) {
    const [startDateStr, endDateStr] = dateInput.split(' To ');
    const startDate = new Date(startDateStr);
    const endDate = new Date(endDateStr);

    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
      console.error('Invalid date range:', dateInput);
      return null;
    }

    const startMonth = startDate.getMonth() + 1;
    const endMonth = endDate.getMonth() + 1;

    const startQuarter = startMonth <= 3 ? 'Q1' : startMonth <= 6 ? 'Q2' : startMonth <= 9 ? 'Q3' : 'Q4';
    const endQuarter = endMonth <= 3 ? 'Q1' : endMonth <= 6 ? 'Q2' : endMonth <= 9 ? 'Q3' : 'Q4';

    if (startQuarter !== endQuarter) {
      console.error('Date range spans multiple quarters:', dateInput);
      return null; // Or handle multi-quarter ranges differently
    }

    return startQuarter;
  }

  // Fallback for single dates or serial numbers
  const date = typeof dateInput === 'number' ? new Date(excelSerialToDateTime(dateInput)) : new Date(dateInput);
  if (isNaN(date.getTime())) {
    console.error('Invalid date input:', dateInput);
    return null;
  }

  const month = date.getMonth() + 1;
  return month <= 3 ? 'Q1' : month <= 6 ? 'Q2' : month <= 9 ? 'Q3' : 'Q4';
};



const InsertData = async (req, res) => {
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


     // Helper function to convert Excel serial date to MySQL DATETIME
    const convertExcelDate = (serial) => {
      if (!serial || isNaN(serial)) return '';
      // Excel dates start from Jan 1, 1900 (serial 1 is Jan 1, 1900)
      // Adjust for Excel's 1900 leap year bug (serial 60 is invalid)
      const excelEpoch = new Date(1900, 0, 1);
      const days = Math.floor(serial) - 2; // Adjust for Excel's offset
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
    const data = xlsx.utils.sheet_to_json(workbook.Sheets[sheetName]);
    // Convert rows to objects using headers

    const failedInserts = [];
    const existingData = [];

    for (const row of data) {
      try {
        // Normalize IDs to strings and trim
        const stateId = row['STATE ID'] ? row['STATE ID'].toString().trim() : '';
        const districtId = row['DISTRICT ID'] ? row['DISTRICT ID'].toString().trim() : '';
        const talukaId = row['TALUKA ID'] ? row['TALUKA ID'].toString().trim() : '';
        const phcId = row['PHC ID'] ? row['PHC ID'].toString().trim() : '';
        const subcenterId = row['SUBCENTER ID'] ? row['SUBCENTER ID'].toString().trim() : '';
        const stateName = row['STATE NAME'] ? row['STATE NAME'].toString().trim() : '';
        const districtName = row['DISTRICT NAME'] ? row['DISTRICT NAME'].toString().trim() : '';
        const talukaName = row['TALUKA NAME'] ? row['TALUKA NAME'].toString().trim() : '';
        const phcName = row['PHC NAME'] ? row['PHC NAME'].toString().trim() : '';
        const subcenterName = row['SUBCENTER NAME'] ? row['SUBCENTER NAME'].toString().trim() : '';
         
       const cbacId = row['#'] ? row['#'].toString().trim() : '';
        const reportFor = row['REPORT FOR'] ? row['REPORT FOR'].toString().trim() : '';
        const reportGeneratedFor = row['REPORT GENERATED FOR'] ? row['REPORT GENERATED FOR'].toString().trim() : '';
        // Convert REPORT GENERATED AT from Excel serial date or use as-is if valid
        let reportGeneratedAt = row['REPORT GENERATED AT'] ? row['REPORT GENERATED AT'].toString().trim() : '';
        // Check if it's a serial date (numeric value)
        if (!isNaN(reportGeneratedAt) && reportGeneratedAt.includes('.')) {
          reportGeneratedAt = convertExcelDate(parseFloat(reportGeneratedAt));
        }
        const cbacFilled = row['CBAC FILLED'] ? parseInt(row['CBAC FILLED'], 10) : null;
        const cbacFilledFemale = row['CBAC FILLED FEMALE'] ? parseInt(row['CBAC FILLED FEMALE'], 10) : null;
        const cbacFilledMale = row['CBAC FILLED MALE'] ? parseInt(row['CBAC FILLED MALE'], 10) : null;
        const cbacFilledOther = row['CBAC FILLED OTHER'] ? parseInt(row['CBAC FILLED OTHER'], 10) : null;
        const cbacScoreGt4Female = row['CBAC SCORE GT4 FEMALE'] ? parseInt(row['CBAC SCORE GT4 FEMALE'], 10) : null;
        const cbacScoreGt4Male = row['CBAC SCORE GT4 MALE'] ? parseInt(row['CBAC SCORE GT4 MALE'], 10) : null;
        const cbacScoreGt4Other = row['CBAC SCORE GT4 OTHER'] ? parseInt(row['CBAC SCORE GT4 OTHER'], 10) : null;
        const alcoholConsumptionFemale = row['ALCOHOL CONSUMPTION FEMALE'] ? parseInt(row['ALCOHOL CONSUMPTION FEMALE'], 10) : null;
        const alcoholConsumptionMale = row['ALCOHOL CONSUMPTION MALE'] ? parseInt(row['ALCOHOL CONSUMPTION MALE'], 10) : null;
        const alcoholConsumptionOther = row['ALCOHOL CONSUMPTION OTHER'] ? parseInt(row['ALCOHOL CONSUMPTION OTHER'], 10) : null;
        const tobaccoConsumptionFemale = row['TOBACCO CONSUMPTION FEMALE'] ? parseInt(row['TOBACCO CONSUMPTION FEMALE'], 10) : null;
        const tobaccoConsumptionMale = row['TOBACCO CONSUMPTION MALE'] ? parseInt(row['TOBACCO CONSUMPTION MALE'], 10) : null;
        const tobaccoConsumptionOther = row['TOBACCO CONSUMPTION OTHER'] ? parseInt(row['TOBACCO CONSUMPTION OTHER'], 10) : null;
        const physicalActivityFemale = row['PHYSICALACTIVITY FEMALE'] ? parseInt(row['PHYSICALACTIVITY FEMALE'], 10) : null;
        const physicalActivityMale = row['PHYSICALACTIVITY MALE'] ? parseInt(row['PHYSICALACTIVITY MALE'], 10) : null;
        const physicalActivityOther = row['PHYSICALACTIVITY OTHER'] ? parseInt(row['PHYSICALACTIVITY OTHER'], 10) : null;
        const waist81_90cmFemale = row['WAIST 81 90CM FEMALE'] ? parseInt(row['WAIST 81 90CM FEMALE'], 10) : null;
        const waist91_100cmMale = row['WAIST 91 100CM MALE'] ? parseInt(row['WAIST 91 100CM MALE'], 10) : null;
        const waistGt90cmFemale = row['WAIST GT90CM FEMALE'] ? parseInt(row['WAIST GT90CM FEMALE'], 10) : null;
        const waistGt100cmMale = row['WAIST GT100CM MALE'] ? parseInt(row['WAIST GT100CM MALE'], 10) : null;

        // Debug: Log raw CBAC ID data
        // console.log('Raw CBAC ID Data:', {
        //   ID: row['#'],
        //   'CBAC ID': row['CBAC ID'],
        //   'REPORT ID': row['REPORT ID'],
        //   'CBAC_ID': row['CBAC_ID'],
        //   cbacId
        // }); 


        // Validate required fields and collect specific missing fields
        const missingFields = [];
        if (!stateId) missingFields.push('STATE ID');
        if (!stateName) missingFields.push('STATE NAME');
        if (!districtId) missingFields.push('DISTRICT ID');
        if (!districtName) missingFields.push('DISTRICT NAME');
        if (!talukaId) missingFields.push('TALUKA ID');
        if (!talukaName) missingFields.push('TALUKA NAME');
        if (!phcId) missingFields.push('PHC ID');
        if (!phcName) missingFields.push('PHC NAME');
        if (!subcenterId) missingFields.push('SUBCENTER ID');
        if (!subcenterName) missingFields.push('SUBCENTER NAME');
        if (!cbacId) missingFields.push('CBAC ID');
        if (!reportFor) missingFields.push('REPORT FOR');
        if (!reportGeneratedFor) missingFields.push('REPORT GENERATED FOR');
        if (!reportGeneratedAt) missingFields.push('REPORT GENERATED AT');

        if (missingFields.length > 0) {
          failedInserts.push({
            subcenterName: subcenterName || 'Unknown',
            error: `Missing or empty required fields: ${missingFields.join(', ')}`
          });
          continue;
        }

        // Debug: Log row data
        // console.log('Row Data:', {
        //   stateId,
        //   stateName,
        //   districtId,
        //   districtName,
        //   talukaId,
        //   talukaName,
        //   phcId,
        //   phcName,
        //   subcenterId,
        //   subcenterName
        // });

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
            subcenterName: subcenterName || 'Unknown',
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
            subcenterName: subcenterName || 'Unknown',
            error: `District ID ${districtId} could not be inserted into districts table`
          });
          continue;
        }

        // Insert into talukas
        try {
          await executeQuery(
            `INSERT IGNORE INTO talukas (taluka_id, taluka_name, district_id) VALUES (?, ?, ?)`,
            [talukaId, talukaName, districtId]
          );
        } catch (talukaError) {
          if (talukaError.code === 'ER_DUP_ENTRY') {
            failedInserts.push({
              subcenterName: subcenterName || 'Unknown',
              error: `Duplicate taluka_id: ${talukaId}`
            });
            continue;
          }
          failedInserts.push({
            subcenterName: subcenterName || 'Unknown',
            error: `Taluka insertion failed: ${talukaError.message}`
          });
          continue;
        }

        // Verify taluka_id exists
        const talukaExists = await executeQuery(
          `SELECT 1 FROM talukas WHERE taluka_id = ?`,
          [talukaId]
        );
        if (talukaExists.length === 0) {
          failedInserts.push({
            subcenterName: subcenterName || 'Unknown',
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
              subcenterName: subcenterName || 'Unknown',
              error: `Duplicate phc_id: ${phcId}`
            });
            continue;
          }
          failedInserts.push({
            subcenterName: subcenterName || 'Unknown',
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
            subcenterName: subcenterName || 'Unknown',
            error: `PHC ID ${phcId} could not be inserted into phcs table`
          });
          continue;
        }

        // Insert into subcenters
        try {
          await executeQuery(
            `INSERT IGNORE INTO subcenters (subcenter_id, subcenter_name, phc_id) VALUES (?, ?, ?)`,
            [subcenterId,subcenterName,phcId]
          );
        } catch (subcenterError) {
          if (subcenterError.code === 'ER_DUP_ENTRY') {
            failedInserts.push({
              subcenterName: subcenterName || 'Unknown',
              error: `Duplicate SubcenterID: ${subcenterId}`
            });
            continue;
          }
          failedInserts.push({
            subcenterName: subcenterName || 'Unknown',
            error: `Subcenter insertion failed: ${subcenterError.message}`
          });
          continue;
        }
        // Verify subcenter_id exists
        const subcenterExists = await executeQuery(
          `SELECT 1 FROM subcenters WHERE subcenter_id = ?`,
          [subcenterId]
        );
        if (subcenterExists.length === 0) {
          failedInserts.push({
            subcenterName: subcenterName || 'Unknown',
            error: `Subcenter ID ${subcenterId} could not be inserted into subcenters table`
          });
          continue;
        }

        // Insert into cbac_report
        try {
          await executeQuery(
            `INSERT INTO cbac_report (
              id, report_for, report_generated_for, report_generated_at, subcenter_id,
              cbac_filled, cbac_filled_female, cbac_filled_male, cbac_filled_other,
              cbac_score_gt4_female, cbac_score_gt4_male, cbac_score_gt4_other,
              alcohol_consumption_female, alcohol_consumption_male, alcohol_consumption_other,
              tobacco_consumption_female, tobacco_consumption_male, tobacco_consumption_other,
              physicalactivity_female, physicalactivity_male, physicalactivity_other,
              waist_81_90cm_female, waist_91_100cm_male, waist_gt90cm_female, waist_gt100cm_male
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              cbacId, reportFor, reportGeneratedFor, reportGeneratedAt, subcenterId,
              cbacFilled, cbacFilledFemale, cbacFilledMale, cbacFilledOther,
              cbacScoreGt4Female, cbacScoreGt4Male, cbacScoreGt4Other,
              alcoholConsumptionFemale, alcoholConsumptionMale, alcoholConsumptionOther,
              tobaccoConsumptionFemale, tobaccoConsumptionMale, tobaccoConsumptionOther,
              physicalActivityFemale, physicalActivityMale, physicalActivityOther,
              waist81_90cmFemale, waist91_100cmMale, waistGt90cmFemale, waistGt100cmMale
            ]
          );
        } catch (cbacError) {
          if (cbacError.code === 'ER_DUP_ENTRY') {
            failedInserts.push({
              subcenterName: subcenterName || 'Unknown',
              error: `Duplicate cbac_report id: ${cbacId}`
            });
            continue;
          }
          failedInserts.push({
            subcenterName: subcenterName || 'Unknown',
            error: `CBAC report insertion failed: ${cbacError.message}`
          });
          continue;
        }

        

      } catch (rowError) {
        console.error(`Error processing row for ${row['SUBCENTER NAME'] || 'Unknown'}:`, rowError);
        failedInserts.push({
          subcenterName: row['SUBCENTER NAME'] || 'Unknown',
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
      console.log('Failed Inserts:', failedInserts); // Debug log
      return res.status(207).json({
        status: false,
        message: 'Data insertion completed with issues',
        failedInserts: failedInserts.length > 0 ? failedInserts : undefined,
        existingData: existingData.length > 0 ? existingData : undefined
      });
    }

    res.status(200).json({
      status: true,
      message: 'Data imported successfully'
    });
  } catch (err) {
    console.error('Critical error in InsertData:', err);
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

















const ApkInsertData = async (req, res) => {
  try {
    requestLogger.info('ApkInsertData API called', { user: req.user?.email });

    if (!req.file) {
      requestLogger.warn('No file selected', { user: req.user?.email });
      return res.status(400).json({
        status: false,
        message: 'No file selected.'
      });
    }

    const filePath = req.file.path;
    const fileName = req.file.originalname;
    let workbook;

    try {
      workbook = xlsx.readFile(filePath);
    } catch (fileError) {
      requestLogger.error('Invalid file format', { user: req.user?.email, error: fileError.message });
      return res.status(500).json({
        status: false,
        message: `Invalid file format. Please upload a valid Excel file: ${fileError.message}`
      });
    }

    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const data = xlsx.utils.sheet_to_json(sheet);

    if (data.length === 0) {
      requestLogger.warn('Excel file is empty', { user: req.user?.email });
      return res.status(400).json({
        status: false,
        message: 'Excel file is empty'
      });
    }

    // Define required columns
    const requiredColumns = [
      'State', 'State_ID', 'District', 'district_id', 'Taluka', 'taluka_id',
      'phc_name', 'phc_id', 'subcenter_name', 'subcenter_id', 'UserId',
      'last_sync_date_time', 'ver_code', 'apk_ver', 'mobile',
      'Users (ANM + MLHP/CHO + MPW + ASHA)', 'tabid'
    ];

    // Validate headers
    const headers = Object.keys(data[0]);
    const missingColumns = requiredColumns.filter(col => !headers.includes(col));
    if (missingColumns.length > 0) {
      requestLogger.warn('Invalid Excel file structure', { user: req.user?.email, missingColumns });
      return res.status(400).json({
        status: false,
        message: `Invalid Excel file. Missing required columns: ${missingColumns.join(', ')}`
      });
    }

    const totalRecords = data.length;
    const failedInserts = [];
    let successfulInserts = 0;

    const getQuarterFromFileName = (fileName) => {
      const quarterPattern = /(Q[1-4])/i;
      const match = fileName.match(quarterPattern);
      return match ? match[1].toUpperCase() : null;
    };

    const quarterFromFile = getQuarterFromFileName(fileName);
    const manualQuarter = req.body.quarter;
    const validQuarters = ['Q1', 'Q2', 'Q3', 'Q4'];

    for (const row of data) {
      try {
        databaseLogger.info('Processing data for', { userId: row['UserId'] });

        let quarter = quarterFromFile || row['reportGeneratedAt'] || manualQuarter;

        if (!quarter || !validQuarters.includes(quarter)) {
          requestLogger.warn('Invalid quarter provided', { quarter });
          return res.status(400).json({
            status: false,
            message: 'Please enter a valid quarter (Q1, Q2, Q3, Q4)'
          });
        }

        const existingData = await executeQuery(
          `SELECT 1 FROM apk_report WHERE UserId = ?`,
          [row['UserId']]
        );

        if (existingData.length > 0) {
          databaseLogger.warn('Data already exists for', { userId: row['UserId'] });
          failedInserts.push({
            subcenterName: row['subcenter_name'],
            error: 'Duplicate UserId'
          });
          continue;
        }

        await executeQuery(
          `INSERT INTO apk_report (
            State, State_ID, District, district_id, Taluka, taluka_id,
            phc_name, phc_id, subcenter_name, subcenter_id, UserId, 
            last_sync_date_time, ver_code, apk_ver, mobile, 
            "Users_ANM_MLHP_CHO_MPW_ASHA", tabid, quarter
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            row['State'], row['State_ID'], row['District'], row['district_id'],
            row['Taluka'], row['taluka_id'], row['phc_name'], row['phc_id'],
            row['subcenter_name'], row['subcenter_id'], row['UserId'],
            row['last_sync_date_time'], row['ver_code'], row['apk_ver'],
            row['mobile'], row['Users (ANM + MLHP/CHO + MPW + ASHA)'],
            row['tabid'], quarter
          ]
        );

        successfulInserts++;
      } catch (rowError) {
        databaseLogger.error(`Error processing row for ${row['subcenter_name'] || 'Unknown'}`, { error: rowError.message });
        failedInserts.push({
          subcenterName: row['subcenter_name'] || 'Unknown',
          error: rowError.message
        });
      }
    }

    try {
      fs.unlinkSync(filePath);
    } catch (unlinkError) {
      requestLogger.error('Error deleting file', { error: unlinkError.message });
    }

    if (successfulInserts === totalRecords) {
      responseLogger.info('All records imported successfully', { totalRecords });
      return res.status(200).json({
        status: true,
        message: `Data imported successfully. All ${totalRecords} records were processed successfully.`
      });
    } else if (successfulInserts === 0) {
      responseLogger.warn('No records imported', { totalRecords, failedInsertsCount: failedInserts.length });
      return res.status(400).json({
        status: false,
        message: `Data insertion failed due to duplicate records.Out of ${totalRecords} total records, ${successfulInserts} were inserted successfully.`,
        details: { 
          totalRecords, successfulInserts,
           failedInsertsCount: failedInserts.length, 
           failedInserts }
      });
    } else {
      responseLogger.warn('Partial data insertion', { successfulInserts, failedInsertsCount: failedInserts.length });
      return res.status(207).json({
        status: true,
        message: `Partial success. Out of ${totalRecords} records, ${successfulInserts} were inserted successfully, and ${failedInserts.length} failed.`,
        details: { totalRecords, successfulInserts, failedInsertsCount: failedInserts.length, failedInserts }
      });
    }

  } catch (err) {
    databaseLogger.error('Critical error in ApkInsertData', { error: err.message });
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (unlinkError) {
      requestLogger.error('Error cleaning up file', { error: unlinkError.message });
    }
    return res.status(500).json({
      status: false,
      message: 'Failed to process data import',
      error: err.message
    });
  }
};

const fpr_chc_InsertData = async (req, res) => {
  try {
    requestLogger.info('fpr_chc_InsertData API called', { user: req.user?.email });

    if (!req.file) {
      requestLogger.warn('No file selected', { user: req.user?.email });
      return res.status(400).json({
        status: false,
        message: 'No file selected.'
      });
    }

    const filePath = req.file.path;
    const fileName = req.file.originalname;
    let workbook;

    try {
      workbook = xlsx.readFile(filePath);
    } catch (fileError) {
      requestLogger.error('Invalid file format', { user: req.user?.email, error: fileError.message });
      return res.status(500).json({
        status: false,
        message: `Invalid file format. Please upload a valid Excel file: ${fileError.message}`
      });
    }

    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const data = xlsx.utils.sheet_to_json(sheet);

    if (data.length === 0) {
      requestLogger.warn('Excel file is empty', { user: req.user?.email });
      return res.status(400).json({
        status: false,
        message: 'Excel file is empty'
      });
    }

    // Define required columns
    const requiredColumns = [
      'state_name', 'district_name', 'facility_name', 'facility_type', 'enrolled',
      'enrolled_over30', 'cbac_completed', 'chc_examined_ht', 'chc_diagnosed_ht',
      'chc_treatment_ht', 'dh_examined_ht', 'dh_diagnosed_ht', 'dh_treatment_ht',
      'followup_adherence_ht', 'chc_examined_dm', 'chc_diagnosed_dm', 'chc_treatment_dm',
      'dh_examined_dm', 'dh_diagnosed_dm', 'dh_treatment_dm', 'followup_adherence_dm',
      'chc_examined_oral', 'chc_diagnosed_oral', 'chc_treatment_oral', 'dh_examined_oral',
      'dh_diagnosed_oral', 'dh_treatment_oral', 'chc_examined_breast', 'chc_diagnosed_breast',
      'chc_treatment_breast', 'dh_examined_breast', 'dh_diagnosed_breast', 'dh_treatment_breast',
      'chc_examined_cervical', 'chc_diagnosed_cervical', 'chc_treatment_cervical',
      'dh_examined_cervical', 'dh_diagnosed_cervical', 'dh_treatment_cervical'
    ];

    // Validate headers
    const headers = Object.keys(data[0]);
    const missingColumns = requiredColumns.filter(col => !headers.includes(col));
    if (missingColumns.length > 0) {
      requestLogger.warn('Invalid Excel file structure', { user: req.user?.email, missingColumns });
      return res.status(400).json({
        status: false,
        message: `Invalid Excel file. Missing required columns: ${missingColumns.join(', ')}`
      });
    }

    const totalRecords = data.length;
    const failedInserts = [];
    let successfulInserts = 0;

    const getQuarterFromFileName = (fileName) => {
      const quarterPattern = /(Q[1-4])/i;
      const match = fileName.match(quarterPattern);
      return match ? match[1].toUpperCase() : null;
    };

    const quarterFromFile = getQuarterFromFileName(fileName);
    const manualQuarter = req.body.quarter;
    const validQuarters = ['Q1', 'Q2', 'Q3', 'Q4'];

    for (const row of data) {
      try {
        databaseLogger.info('Processing data for', { facilityName: row['facility_name'] });

        let quarter = quarterFromFile || row['reportGeneratedAt'] || manualQuarter;

        if (!quarter || !validQuarters.includes(quarter)) {
          requestLogger.warn('Invalid quarter provided', { quarter });
          return res.status(400).json({
            status: false,
            message: 'Please enter a valid quarter (Q1, Q2, Q3, Q4)'
          });
        }

        const existingData = await executeQuery(
          `SELECT 1 FROM fpr_chc WHERE facility_name = ? AND quarter = ?`,
          [row['facility_name'], quarter]
        );

        if (existingData.length > 0) {
          databaseLogger.warn('Data already exists for', { facilityName: row['facility_name'], quarter });
          failedInserts.push({
            facilityName: row['facility_name'],
            error: 'Duplicate entry for facility and quarter'
          });
          continue;
        }

        await executeQuery(
          `INSERT INTO fpr_chc (
            state_name, district_name, facility_name, facility_type, enrolled, enrolled_over30,
            cbac_completed, chc_examined_ht, chc_diagnosed_ht, chc_treatment_ht, dh_examined_ht,
            dh_diagnosed_ht, dh_treatment_ht, followup_adherence_ht, chc_examined_dm, chc_diagnosed_dm,
            chc_treatment_dm, dh_examined_dm, dh_diagnosed_dm, dh_treatment_dm, followup_adherence_dm,
            chc_examined_oral, chc_diagnosed_oral, chc_treatment_oral, dh_examined_oral, dh_diagnosed_oral,
            dh_treatment_oral, chc_examined_breast, chc_diagnosed_breast, chc_treatment_breast,
            dh_examined_breast, dh_diagnosed_breast, dh_treatment_breast, chc_examined_cervical,
            chc_diagnosed_cervical, chc_treatment_cervical, dh_examined_cervical, dh_diagnosed_cervical,
            dh_treatment_cervical, quarter
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            row['state_name'], row['district_name'], row['facility_name'], row['facility_type'],
            row['enrolled'], row['enrolled_over30'], row['cbac_completed'], row['chc_examined_ht'],
            row['chc_diagnosed_ht'], row['chc_treatment_ht'], row['dh_examined_ht'], row['dh_diagnosed_ht'],
            row['dh_treatment_ht'], row['followup_adherence_ht'], row['chc_examined_dm'], row['chc_diagnosed_dm'],
            row['chc_treatment_dm'], row['dh_examined_dm'], row['dh_diagnosed_dm'], row['dh_treatment_dm'],
            row['followup_adherence_dm'], row['chc_examined_oral'], row['chc_diagnosed_oral'],
            row['chc_treatment_oral'], row['dh_examined_oral'], row['dh_diagnosed_oral'], row['dh_treatment_oral'],
            row['chc_examined_breast'], row['chc_diagnosed_breast'], row['chc_treatment_breast'],
            row['dh_examined_breast'], row['dh_diagnosed_breast'], row['dh_treatment_breast'],
            row['chc_examined_cervical'], row['chc_diagnosed_cervical'], row['chc_treatment_cervical'],
            row['dh_examined_cervical'], row['dh_diagnosed_cervical'], row['dh_treatment_cervical'], quarter
          ]
        );

        successfulInserts++;
      } catch (rowError) {
        databaseLogger.error(`Error processing row for ${row['facility_name'] || 'Unknown'}`, { error: rowError.message });
        failedInserts.push({
          facilityName: row['facility_name'] || 'Unknown',
          error: rowError.message
        });
      }
    }

    responseLogger.info('Data processing complete', { successfulInserts, failedInsertsCount: failedInserts.length });

    if (successfulInserts === totalRecords) {
      return res.status(200).json({
        status: true,
        message: `Data imported successfully. All ${totalRecords} records were processed successfully.`,
        successfulInserts,
        failedInsertsCount: failedInserts.length,
        failedInserts
      });
    } else if (successfulInserts === 0) {
      return res.status(400).json({
        status: false,
        message: `Data insertion failed due to duplicate records.Out of ${totalRecords} total records , ${successfulInserts} were successfully inserted.`,
        successfulInserts,
        failedInsertsCount: failedInserts.length,
        failedInserts
      });
    } else {
      return res.status(207).json({
        status: true,
        message: `Partial success. Out of ${totalRecords} total records, ${successfulInserts} were inserted successfully, and ${failedInserts.length} failed.`,
        successfulInserts,
        failedInsertsCount: failedInserts.length,
        failedInserts
      });
    }

  } catch (err) {
    databaseLogger.error('Critical error in fpr_chc_InsertData', { error: err.message });
    return res.status(500).json({
      status: false,
      message: 'Failed to process data import',
      error: err.message
    });
  }
};




const fpr_phc_InsertData = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        status: false,
        message: 'No file selected'
      });
    }

    const filePath = req.file.path;
    const fileName = req.file.originalname; // Get the original filename
    let workbook;

    try {
      workbook = xlsx.readFile(filePath);
    } catch (fileError) {
      return res.status(500).json({
        status: false,
        message: `Invalid file format. Please upload a valid Excel file: ${fileError.message}`
      });
    }

    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const data = xlsx.utils.sheet_to_json(sheet);

    if (data.length === 0) {
      return res.status(400).json({
        status: false,
        message: 'Excel file is empty'
      });
    }

    // Define required columns
    const requiredColumns = [
      'state_name', 'district_name', 'taluka_name', 'facility_name',
      'facility_type', 'enrolled', 'enrolled_over30', 'cbac_completed',
      'phc_examined_ht', 'phc_diagnosed_ht', 'phc_treatment_ht', 'followup_adherence_ht',
      'phc_examined_dm', 'phc_diagnosed_dm', 'phc_treatment_dm', 'followup_adherence_dm',
      'phc_examined_oral', 'phc_diagnosed_oral', 'phc_treatment_oral',
      'phc_examined_breast', 'phc_diagnosed_breast', 'phc_treatment_breast',
      'phc_examined_cervical', 'phc_diagnosed_cervical', 'phc_treatment_cervical'
    ];

    // Validate headers
    const headers = Object.keys(data[0]);
    const missingColumns = requiredColumns.filter(col => !headers.includes(col));
    if (missingColumns.length > 0) {
      return res.status(400).json({
        status: false,
        message: `Invalid Excel file. Missing required columns: ${missingColumns.join(', ')}`
      });
    }

    const totalRecords = data.length;
    const failedInserts = [];
    let successfulInserts = 0;

    // Function to extract quarter from filename
    const getQuarterFromFileName = (fileName) => {
      const quarterPattern = /(Q[1-4])/i; // Matches Q1, Q2, Q3, Q4 (case-insensitive)
      const match = fileName.match(quarterPattern);
      return match ? match[1].toUpperCase() : null; // Returns Q1, Q2, Q3, Q4 or null
    };

    const quarterFromFile = getQuarterFromFileName(fileName); // Check quarter in filename
    const manualQuarter = req.body.quarter;
    const validQuarters = ['Q1', 'Q2', 'Q3', 'Q4'];

    for (const row of data) {
      try {
        // Determine quarter: prioritize filename, then reportGeneratedAt, then manual input
        let quarter;
        if (quarterFromFile) {
          quarter = quarterFromFile; // Use quarter from filename if available
        } else {
          const reportGeneratedAt = row['reportGeneratedAt']; // Assuming this field exists in the Excel
          quarter = reportGeneratedAt ? getQuarter(reportGeneratedAt) : null; // Fallback to reportGeneratedAt
        }

        // If quarter is still not determined, use manual quarter from req.body
        if (!quarter) {
          quarter = manualQuarter;
          if (!quarter || !validQuarters.includes(quarter)) {
            return res.status(400).json({
              status: false,
              message: 'Please enter the quarter manually. Must be one of these values: Q1, Q2, Q3, Q4'
            });
          }
        }

        if (!quarter) {
          return res.status(400).json({
            status: false,
            message: `Could not determine quarter for: ${row['subcenter_name'] || 'Unknown'}`
          });
        }

        // Check for duplicate data (using facility_name and quarter as a unique key)
        const existingData = await executeQuery(
          `SELECT 1 FROM fpr_phc WHERE facility_name = ? AND quarter = ?`,
          [row['facility_name'], quarter]
        );

        if (existingData.length > 0) {
          failedInserts.push({
            facilityName: row['facility_name'],
            error: 'Duplicate entry for facility and quarter'
          });
          continue;
        }

        // Insert the data into the fpr_phc table
        await executeQuery(
          `INSERT INTO fpr_phc (
            state_name, district_name, taluka_name, facility_name, 
            facility_type, enrolled, enrolled_over30, cbac_completed, 
            phc_examined_ht, phc_diagnosed_ht, phc_treatment_ht, 
            followup_adherence_ht, phc_examined_dm, phc_diagnosed_dm, 
            phc_treatment_dm, followup_adherence_dm, phc_examined_oral, 
            phc_diagnosed_oral, phc_treatment_oral, phc_examined_breast, 
            phc_diagnosed_breast, phc_treatment_breast, phc_examined_cervical, 
            phc_diagnosed_cervical, phc_treatment_cervical, quarter
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            row['state_name'],
            row['district_name'],
            row['taluka_name'],
            row['facility_name'],
            row['facility_type'],
            row['enrolled'],
            row['enrolled_over30'],
            row['cbac_completed'],
            row['phc_examined_ht'],
            row['phc_diagnosed_ht'],
            row['phc_treatment_ht'],
            row['followup_adherence_ht'],
            row['phc_examined_dm'],
            row['phc_diagnosed_dm'],
            row['phc_treatment_dm'],
            row['followup_adherence_dm'],
            row['phc_examined_oral'],
            row['phc_diagnosed_oral'],
            row['phc_treatment_oral'],
            row['phc_examined_breast'],
            row['phc_diagnosed_breast'],
            row['phc_treatment_breast'],
            row['phc_examined_cervical'],
            row['phc_diagnosed_cervical'],
            row['phc_treatment_cervical'],
            quarter
          ]
        );
        successfulInserts++;

      } catch (rowError) {
        console.error(`Error processing row for ${row['facility_name'] || 'Unknown'}:`, rowError);
        failedInserts.push({
          facilityName: row['facility_name'] || 'Unknown',
          error: rowError.message
        });
      }
    }

    try {
      fs.unlinkSync(filePath);
    } catch (unlinkError) {
      console.error('Error deleting file:', unlinkError);
    }

    if (successfulInserts === totalRecords) {
      return res.status(200).json({
        status: true,
        message: `Data imported successfully. All ${totalRecords} records were processed successfully.`
      });
    } else if (successfulInserts === 0) {
      return res.status(400).json({
        status: true,
        message: `Data insertion failed due to duplicate records. Out of ${totalRecords} total records, ${successfulInserts} were successfully inserted `,
        details: {
          totalRecords,
          successfulInserts,
          failedInsertsCount: failedInserts.length,
          failedInserts
        }
      });
    } else {
      return res.status(207).json({
        status: true,
        message: `Partial success. Out of ${totalRecords} total records, ${successfulInserts} were inserted successfully, and ${failedInserts.length} failed.`,
        details: {
          totalRecords,
          successfulInserts,
          failedInsertsCount: failedInserts.length,
          failedInserts
        }
      });
    }

  } catch (err) {
    console.error('Critical error in fpr_phc_InsertData:', err);
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (unlinkError) {
      console.error('Error cleaning up file:', unlinkError);
    }
    return res.status(500).json({
      status: false,
      message: 'Failed to process data import',
      error: err.message
    });
  }
};

const fpr_shc_InsertData = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        status: false,
        message: 'No file selected'
      });
    }

    const filePath = req.file.path;
    const fileName = req.file.originalname; // Get the original filename
    let workbook;

    try {
      workbook = xlsx.readFile(filePath);
    } catch (fileError) {
      return res.status(500).json({
        status: false,
        message: `Invalid file format. Please upload a valid Excel file: ${fileError.message}`
      });
    }

    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const data = xlsx.utils.sheet_to_json(sheet);

    if (data.length === 0) {
      return res.status(400).json({
        status: false,
        message: 'Excel file is empty'
      });
    }

    // Define required columns
    const requiredColumns = [
      'state_name', 'district_name', 'taluka_name', 'phc_name', 'subcenter_name',
      'enrolled', 'enrolled_over30', 'cbac_completed', 'screened', 'screened_ht',
      'screened_dm', 'screened_oral', 'screened_breast', 'screened_cervical',
      'referred_cervical', 'rescreened', 'rescreened_ht', 'rescreened_dm',
      'shc_examined_ht', 'shc_examined_dm', 'shc_examined_oral', 'shc_examined_breast',
      'shc_examined_cervical', 'shc_diagnosed_ht', 'shc_diagnosed_dm', 'shc_diagnosed_oral',
      'shc_diagnosed_breast', 'shc_diagnosed_cervical', 'shc_treatment_ht', 'shc_treatment_dm',
      'shc_treatment_oral', 'shc_treatment_breast', 'shc_treatment_cervical', 'followup_completed',
      'followup_completed_ht', 'followup_completed_dm', 'followup_adherence', 'followup_adherence_ht',
      'followup_adherence_dm'
    ];

    // Validate headers
    const headers = Object.keys(data[0]);
    const missingColumns = requiredColumns.filter(col => !headers.includes(col));
    if (missingColumns.length > 0) {
      return res.status(400).json({
        status: true,
        message: `Invalid Excel file. Missing required columns: ${missingColumns.join(', ')}`
      });
    }

    const totalRecords = data.length;
    const failedInserts = [];
    let successfulInserts = 0;

    // Function to extract quarter from filename
    const getQuarterFromFileName = (fileName) => {
      const quarterPattern = /(Q[1-4])/i; // Matches Q1, Q2, Q3, Q4 (case-insensitive)
      const match = fileName.match(quarterPattern);
      return match ? match[1].toUpperCase() : null; // Returns Q1, Q2, Q3, Q4 or null
    };

    const quarterFromFile = getQuarterFromFileName(fileName); // Check quarter in filename
    const manualQuarter = req.body.quarter;
    const validQuarters = ['Q1', 'Q2', 'Q3', 'Q4'];

    for (const row of data) {
      try {
        // Determine quarter: prioritize filename, then reportGeneratedAt, then manual input
        let quarter;
        if (quarterFromFile) {
          quarter = quarterFromFile; // Use quarter from filename if available
        } else {
          const reportGeneratedAt = row['reportGeneratedAt']; // Assuming this field exists in the Excel
          quarter = reportGeneratedAt ? getQuarter(reportGeneratedAt) : null; // Fallback to reportGeneratedAt
        }

        // If quarter is still not determined, use manual quarter from req.body
        if (!quarter) {
          quarter = manualQuarter;
          if (!quarter || !validQuarters.includes(quarter)) {
            return res.status(400).json({
              status: false,
              message: 'Please enter the quarter manually. Must be one of these values: Q1, Q2, Q3, Q4'
            });
          }
        }

        if (!quarter) {
          return res.status(400).json({
            status: false,
            message: `Could not determine quarter for: ${row['subcenter_name'] || 'Unknown'}`
          });
        }

        // Check for duplicate data (using subcenter_name, phc_name, and quarter as a unique key)
        const existingData = await executeQuery(
          `SELECT 1 FROM fpr_shc WHERE subcenter_name = ? AND phc_name = ? AND quarter = ?`,
          [row['subcenter_name'], row['phc_name'], quarter]
        );

        if (existingData.length > 0) {
          failedInserts.push({
            subcenterName: row['subcenter_name'],
            error: 'Duplicate entry for subcenter, PHC, and quarter'
          });
          continue;
        }

        // Insert the data into the fpr_shc table
        await executeQuery(
          `INSERT INTO fpr_shc (
            state_name, district_name, taluka_name, phc_name, subcenter_name, enrolled, enrolled_over30,
            cbac_completed, screened, screened_ht, screened_dm, screened_oral, screened_breast,
            screened_cervical, referred_cervical, rescreened, rescreened_ht, rescreened_dm,
            shc_examined_ht, shc_examined_dm, shc_examined_oral, shc_examined_breast, shc_examined_cervical,
            shc_diagnosed_ht, shc_diagnosed_dm, shc_diagnosed_oral, shc_diagnosed_breast, shc_diagnosed_cervical,
            shc_treatment_ht, shc_treatment_dm, shc_treatment_oral, shc_treatment_breast, shc_treatment_cervical,
            followup_completed, followup_completed_ht, followup_completed_dm, followup_adherence,
            followup_adherence_ht, followup_adherence_dm, quarter
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            row['state_name'] || 0, row['district_name'] || 0, row['taluka_name'] || 0, row['phc_name'] || 0,
            row['subcenter_name'] || 0,
            row['enrolled'] || 0, row['enrolled_over30'] || 0, row['cbac_completed'] || 0,
            row['screened'] || 0, row['screened_ht'] || 0, row['screened_dm'] || 0, row['screened_oral'] || 0,
            row['screened_breast'] || 0, row['screened_cervical'] || 0,
            row['referred_cervical'] || 0, row['rescreened'] || 0, row['rescreened_ht'] || 0, row['rescreened_dm'] || 0,
            row['shc_examined_ht'] || 0, row['shc_examined_dm'] || 0, row['shc_examined_oral'] || 0,
            row['shc_examined_breast'] || 0, row['shc_examined_cervical'] || 0,
            row['shc_diagnosed_ht'] || 0, row['shc_diagnosed_dm'] || 0, row['shc_diagnosed_oral'] || 0,
            row['shc_diagnosed_breast'] || 0, row['shc_diagnosed_cervical'] || 0,
            row['shc_treatment_ht'] || 0, row['shc_treatment_dm'] || 0, row['shc_treatment_oral'] || 0,
            row['shc_treatment_breast'] || 0, row['shc_treatment_cervical'] || 0, row['followup_completed'] || 0,
            row['followup_completed_ht'] || 0, row['followup_completed_dm'] || 0, row['followup_adherence'] || 0,
            row['followup_adherence_ht'] || 0, row['followup_adherence_dm'] || 0, quarter
          ]
        );
        successfulInserts++;

      } catch (rowError) {
        console.error(`Error processing row for ${row['subcenter_name'] || 'Unknown'}:`, rowError);
        failedInserts.push({
          subcenterName: row['subcenter_name'] || 'Unknown',
          error: rowError.message
        });
      }
    }

    try {
      fs.unlinkSync(filePath);
    } catch (unlinkError) {
      console.error('Error deleting file:', unlinkError);
    }

    if (successfulInserts === totalRecords) {
      return res.status(200).json({
        status: true,
        message: `Data imported successfully. All ${totalRecords} records were processed successfully.`
      });
    } else if (successfulInserts === 0) {
      return res.status(400).json({
        status: true,
        message: `Data insertion failed due to duplicate records.Out of ${totalRecords} total records, , none were inserted successfully.`,
        details: {
          totalRecords,
          successfulInserts,
          failedInsertsCount: failedInserts.length,
          failedInserts
        }
      });
    } else {
      return res.status(207).json({
        status: true,
        message: `Partial success. Out of ${totalRecords} total records, ${successfulInserts} were inserted successfully, and ${failedInserts.length} failed.`,
        details: {
          totalRecords,
          successfulInserts,
          failedInsertsCount: failedInserts.length,
          failedInserts
        }
      });
    }

  } catch (err) {
    console.error('Critical error in fpr_shc_InsertData:', err);
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (unlinkError) {
      console.error('Error cleaning up file:', unlinkError);
    }
    return res.status(500).json({
      status: false,
      message: 'Failed to process data import',
      error: err.message
    });
  }
};

const User_chc_InsertData = async (req, res) => {
  try {
    // Check if a file was uploaded
    if (!req.file) {
      return res.status(400).json({
        status: false,
        message: 'No file selected'
      });
    }

    const filePath = req.file.path;
    const fileName = req.file.originalname; // Get the original filename
    let workbook;

    // Read the Excel file
    try {
      workbook = xlsx.readFile(filePath);
    } catch (fileError) {
      return res.status(500).json({
        status: false,
        message: `Invalid file format. Please upload a valid Excel file: ${fileError.message}`
      });
    }

    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const data = xlsx.utils.sheet_to_json(sheet);

    if (data.length === 0) {
      return res.status(400).json({
        status: false,
        message: 'Excel file is empty'
      });
    }

    // Define required columns
    const requiredColumns = [
      'state', 'State_ID', 'district', 'district_id', 'facility_name',
      'facility_ID', 'facility_type', 'id', 'name', 'Active_user_Logged_in_once',
      'Cummulative_Registered_User_tilldate'
    ];

    // Validate headers
    const headers = Object.keys(data[0]);
    const missingColumns = requiredColumns.filter(col => !headers.includes(col));
    if (missingColumns.length > 0) {
      return res.status(400).json({
        status: false,
        message: `Invalid Excel file. Missing required columns: ${missingColumns.join(', ')}`
      });
    }

    const totalRecords = data.length;
    const failedInserts = [];
    let successfulInserts = 0;

    // Function to extract quarter from filename
    const getQuarterFromFileName = (fileName) => {
      const quarterPattern = /(Q[1-4])/i; // Matches Q1, Q2, Q3, Q4 (case-insensitive)
      const match = fileName.match(quarterPattern);
      return match ? match[1].toUpperCase() : null; // Returns Q1, Q2, Q3, Q4 or null
    };

    const quarterFromFile = getQuarterFromFileName(fileName); // Check quarter in filename
    const manualQuarter = req.body.quarter;
    const validQuarters = ['Q1', 'Q2', 'Q3', 'Q4'];

    // Process each row in the Excel file
    for (const row of data) {
      try {
        // Determine quarter: prioritize filename, then manual input
        let quarter = quarterFromFile;

        // If quarter is not determined from filename, use manual quarter from req.body
        if (!quarter) {
          quarter = manualQuarter;
          if (!quarter || !validQuarters.includes(quarter)) {
            return res.status(400).json({
              status: false,
              message: 'Please enter the quarter manually. Must be one of these values: Q1, Q2, Q3, Q4'
            });
          }
        }

        if (!quarter) {
          return res.status(400).json({
            status: false,
            message: `Could not determine quarter for: ${row['facility_name'] || 'Unknown'}`
          });
        }

        // Check for duplicate data (using facility_name, name, and quarter as a unique key)
        const existingData = await executeQuery(
          `SELECT 1 FROM users_chc WHERE facility_name = ? AND name = ? AND quarter = ?`,
          [row['facility_name'], row['name'], quarter]
        );

        if (existingData.length > 0) {
          failedInserts.push({
            facilityName: row['facility_name'],
            error: 'Duplicate entry for facility, name, and quarter'
          });
          continue;
        }

        // Insert the data into the users_chc table
        await executeQuery(
          `INSERT INTO users_chc (
            state, State_ID, district, district_id, facility_name, facility_ID, facility_type, id,
            name, Active_user_Logged_in_once, Cummulative_Registered_User_tilldate, quarter
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            row['state'],
            row['State_ID'],
            row['district'],
            row['district_id'],
            row['facility_name'],
            row['facility_ID'],
            row['facility_type'],
            row['id'],
            row['name'],
            row['Active_user_Logged_in_once'] || 0,
            row['Cummulative_Registered_User_tilldate'] || 0,
            quarter
          ]
        );
        successfulInserts++;
      } catch (error) {
        console.error(`Error processing row for facility ${row['facility_name'] || 'Unknown'}: ${error.message}`);
        failedInserts.push({
          facilityName: row['facility_name'] || 'Unknown',
          error: error.message
        });
      }
    }

    // Clean up: Delete the uploaded file after processing
    const fs = require('fs');
    try {
      fs.unlinkSync(filePath);
    } catch (unlinkError) {
      console.error('Error deleting file:', unlinkError.message);
    }

    // Return response
    if (successfulInserts === totalRecords) {
      return res.status(200).json({
        status: true,
        message: `Data imported successfully. All ${totalRecords} records were processed successfully.`
      });
    } else if (successfulInserts === 0) {
      return res.status(400).json({
        status: false,
        message: `Data insertion failed due to duplicate records.Out of ${totalRecords} total records, ${successfulInserts} were inserted successfully.`,
        details: {
          totalRecords,
          successfulInserts,
          failedInsertsCount: failedInserts.length,
          failedInserts
        }
      });
    } else {
      return res.status(207).json({
        status: true,
        message: `Partial success. Out of ${totalRecords} total records, ${successfulInserts} were inserted successfully, and ${failedInserts.length} failed.`,
        details: {
          totalRecords,
          successfulInserts,
          failedInsertsCount: failedInserts.length,
          failedInserts
        }
      });
    }

  } catch (error) {
    console.error(`Error in User_chc_InsertData: ${error.message}`);
    try {
      const fs = require('fs');
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (unlinkError) {
      console.error('Error cleaning up file:', unlinkError.message);
    }
    return res.status(500).json({
      status: false,
      message: 'Internal server error',
      error: error.message
    });
  }
};

const Users_phc_InsertData = async (req, res) => {
  try {
    // Check if a file was uploaded
    if (!req.file) {
      return res.status(400).json({
        status: false,
        message: 'No file selected'
      });
    }

    const filePath = req.file.path;
    const fileName = req.file.originalname; // Get the original filename
    let workbook;

    // Read the Excel file
    try {
      workbook = xlsx.readFile(filePath);
    } catch (fileError) {
      return res.status(500).json({
        status: false,
        message: `Invalid file format. Please upload a valid Excel file: ${fileError.message}`
      });
    }

    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const data = xlsx.utils.sheet_to_json(sheet);

    if (data.length === 0) {
      return res.status(400).json({
        status: false,
        message: 'Excel file is empty'
      });
    }

    // Define required columns
    const requiredColumns = [
      'state', 'State_ID', 'district', 'district_id', 'Taluka', 'taluka_id',
      'PHC', 'phc_id', 'User_Role_ID', 'user_role', 'Active_user_Logged_in_once',
      'Registered_user'
    ];

    // Validate headers
    const headers = Object.keys(data[0]);
    const missingColumns = requiredColumns.filter(col => !headers.includes(col));
    if (missingColumns.length > 0) {
      return res.status(400).json({
        status: false,
        message: `Invalid Excel file. Missing required columns: ${missingColumns.join(', ')}`
      });
    }

    const totalRecords = data.length;
    const failedInserts = [];
    let successfulInserts = 0;

    // Function to extract quarter from filename
    const getQuarterFromFileName = (fileName) => {
      const quarterPattern = /(Q[1-4])/i; // Matches Q1, Q2, Q3, Q4 (case-insensitive)
      const match = fileName.match(quarterPattern);
      return match ? match[1].toUpperCase() : null; // Returns Q1, Q2, Q3, Q4 or null
    };

    const quarterFromFile = getQuarterFromFileName(fileName); // Check quarter in filename
    const manualQuarter = req.body.quarter;
    const validQuarters = ['Q1', 'Q2', 'Q3', 'Q4'];

    // Process each row in the Excel file
    for (const row of data) {
      try {
        // Determine quarter: prioritize filename, then manual input
        let quarter = quarterFromFile;

        // If quarter is not determined from filename, use manual quarter from req.body
        if (!quarter) {
          quarter = manualQuarter;
          if (!quarter || !validQuarters.includes(quarter)) {
            return res.status(400).json({
              status: false,
              message: 'Please enter the quarter manually. Must be one of these values: Q1, Q2, Q3, Q4'
            });
          }
        }

        if (!quarter) {
          return res.status(400).json({
            status: false,
            message: `Could not determine quarter for: ${row['PHC'] || 'Unknown'}`
          });
        }

        // Check for duplicate data (using PHC, user_role, phc_id, and quarter as a unique key)
        const existingData = await executeQuery(
          `SELECT 1 FROM users_phc WHERE PHC = ? AND user_role = ? AND phc_id = ? AND quarter = ?`,
          [row['PHC'], row['user_role'], row['phc_id'], quarter]
        );

        if (existingData.length > 0) {
          failedInserts.push({
            facilityName: row['PHC'],
            error: 'Duplicate entry for PHC, user role, phc_id, and quarter'
          });
          continue;
        }

        // Insert the data into the users_phc table
        await executeQuery(
          `INSERT INTO users_phc (
            state, State_ID, district, district_id, Taluka, taluka_id, PHC, phc_id,
            User_Role_ID, user_role, Active_user_Logged_in_once, Registered_user, quarter
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            row['state'],
            row['State_ID'],
            row['district'],
            row['district_id'],
            row['Taluka'],
            row['taluka_id'],
            row['PHC'],
            row['phc_id'],
            row['User_Role_ID'],
            row['user_role'],
            row['Active_user_Logged_in_once'] || 0,
            row['Registered_user'] || 0,
            quarter
          ]
        );
        successfulInserts++;
      } catch (error) {
        console.error(`Error processing row for PHC ${row['PHC'] || 'Unknown'}: ${error.message}`);
        failedInserts.push({
          facilityName: row['PHC'] || 'Unknown',
          error: error.message
        });
      }
    }

    // Clean up: Delete the uploaded file after processing
    const fs = require('fs');
    try {
      fs.unlinkSync(filePath);
    } catch (unlinkError) {
      console.error('Error deleting file:', unlinkError.message);
    }

    // Return response
    if (successfulInserts === totalRecords) {
      return res.status(200).json({
        status: true,
        message: `Data imported successfully. All ${totalRecords} records were processed successfully.`
      });
    } else if (successfulInserts === 0) {
      return res.status(400).json({
        status: false,
        message: `Data insertion failed due to duplicate records.Out of ${totalRecords} total records, ${successfulInserts} were inserted successfully.`,
        details: {
          totalRecords,
          successfulInserts,
          failedInsertsCount: failedInserts.length,
          failedInserts
        }
      });
    } else {
      return res.status(207).json({
        status: true,
        message: `Partial success. Out of ${totalRecords} total records, ${successfulInserts} were inserted successfully, and ${failedInserts.length} failed.`,
        details: {
          totalRecords,
          successfulInserts,
          failedInsertsCount: failedInserts.length,
          failedInserts
        }
      });
    }

  } catch (error) {
    console.error(`Error in Users_phc_InsertData: ${error.message}`);
    try {
      const fs = require('fs');
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (unlinkError) {
      console.error('Error cleaning up file:', unlinkError.message);
    }
    return res.status(500).json({
      status: false,
      message: 'Internal server error',
      error: error.message
    });
  }
};

const Users_shc_InsertData = async (req, res) => {
  try {
    // Check if a file was uploaded
    if (!req.file) {
      return res.status(400).json({
        status: false,
        message: 'No file selected'
      });
    }

    const filePath = req.file.path;
    const fileName = req.file.originalname; // Get the original filename
    let workbook;

    // Read the Excel file
    try {
      workbook = xlsx.readFile(filePath);
    } catch (fileError) {
      return res.status(500).json({
        status: false,
        message: `Invalid file format. Please upload a valid Excel file: ${fileError.message}`
      });
    }

    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const data = xlsx.utils.sheet_to_json(sheet);

    if (data.length === 0) {
      return res.status(400).json({
        status: false,
        message: 'Excel file is empty'
      });
    }

    // Define required columns
    const requiredColumns = [
      'state', 'State_ID', 'district', 'district_id', 'Taluka', 'taluka_id',
      'PHC', 'phc_id', 'Subcenter_ID', 'Subcenter_Name', 'User_Role_ID',
      'user_role', 'Active_user_Logged_in_once', 'Registered_user'
    ];

    // Validate headers
    const headers = Object.keys(data[0]);
    const missingColumns = requiredColumns.filter(col => !headers.includes(col));
    if (missingColumns.length > 0) {
      return res.status(400).json({
        status: false,
        message: `Invalid Excel file. Missing required columns: ${missingColumns.join(', ')}`
      });
    }

    const totalRecords = data.length;
    const failedInserts = [];
    let successfulInserts = 0;

    // Function to extract quarter from filename
    const getQuarterFromFileName = (fileName) => {
      const quarterPattern = /(Q[1-4])/i; // Matches Q1, Q2, Q3, Q4 (case-insensitive)
      const match = fileName.match(quarterPattern);
      return match ? match[1].toUpperCase() : null; // Returns Q1, Q2, Q3, Q4 or null
    };

    const quarterFromFile = getQuarterFromFileName(fileName); // Check quarter in filename
    const manualQuarter = req.body.quarter;
    const validQuarters = ['Q1', 'Q2', 'Q3', 'Q4'];

    // Process each row in the Excel file
    for (const row of data) {
      try {
        // Determine quarter: prioritize filename, then manual input
        let quarter = quarterFromFile;

        // If quarter is not determined from filename, use manual quarter from req.body
        if (!quarter) {
          quarter = manualQuarter;
          if (!quarter || !validQuarters.includes(quarter)) {
            return res.status(400).json({
              status: false,
              message: 'Please enter the quarter manually. Must be one of these values: Q1, Q2, Q3, Q4'
            });
          }
        }

        if (!quarter) {
          return res.status(400).json({
            status: false,
            message: `Could not determine quarter for: ${row['Subcenter_Name'] || 'Unknown'}`
          });
        }

        // Check for duplicate data (using PHC, phc_id, user_role, Subcenter_ID, Subcenter_Name, User_Role_ID, and quarter as a unique key)
        const existingData = await executeQuery(
          `SELECT 1 FROM users_shc WHERE PHC = ? AND phc_id = ? AND user_role = ? AND Subcenter_ID = ? AND Subcenter_Name = ? AND User_Role_ID = ? AND quarter = ?`,
          [row['PHC'], row['phc_id'], row['user_role'], row['Subcenter_ID'], row['Subcenter_Name'], row['User_Role_ID'], quarter]
        );

        if (existingData.length > 0) {
          failedInserts.push({
            subcenterName: row['Subcenter_Name'],
            error: 'Duplicate entry for PHC, phc_id, user_role, subcenter, and quarter'
          });
          continue;
        }

        // Insert the data into the users_shc table
        await executeQuery(
          `INSERT INTO users_shc (
            state, State_ID, district, district_id, Taluka, taluka_id, PHC, phc_id,
            Subcenter_ID, Subcenter_Name, User_Role_ID, user_role, Active_user_Logged_in_once,
            Registered_user, quarter
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            row['state'],
            row['State_ID'],
            row['district'],
            row['district_id'],
            row['Taluka'],
            row['taluka_id'],
            row['PHC'],
            row['phc_id'],
            row['Subcenter_ID'],
            row['Subcenter_Name'],
            row['User_Role_ID'],
            row['user_role'],
            row['Active_user_Logged_in_once'] || 0,
            row['Registered_user'] || 0,
            quarter
          ]
        );
        successfulInserts++;
      } catch (error) {
        console.error(`Error processing row for subcenter ${row['Subcenter_Name'] || 'Unknown'}: ${error.message}`);
        failedInserts.push({
          subcenterName: row['Subcenter_Name'] || 'Unknown',
          error: error.message
        });
      }
    }

    // Clean up: Delete the uploaded file after processing
    const fs = require('fs');
    try {
      fs.unlinkSync(filePath);
    } catch (unlinkError) {
      console.error('Error deleting file:', unlinkError.message);
    }

    // Return response
    if (successfulInserts === totalRecords) {
      return res.status(200).json({
        status: true,
        message: `Data imported successfully. All ${totalRecords} records were processed successfully.`
      });
    } else if (successfulInserts === 0) {
      return res.status(400).json({
        status: false,
        message: `Data insertion failed due to duplicate records. Out of ${totalRecords} total records  , ${successfulInserts} were inserted successfully.`,
        details: {
          totalRecords,
          successfulInserts,
          failedInsertsCount: failedInserts.length,
          failedInserts
        }
      });
    } else {
      return res.status(207).json({
        status: true,
        message: `Partial success. Out of ${totalRecords} total records, ${successfulInserts} were inserted successfully, and ${failedInserts.length} failed.`,
        details: {
          totalRecords,
          successfulInserts,
          failedInsertsCount: failedInserts.length,
          failedInserts
        }
      });
    }

  } catch (error) {
    console.error(`Error in Users_shc_InsertData: ${error.message}`);
    try {
      const fs = require('fs');
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (unlinkError) {
      console.error('Error cleaning up file:', unlinkError.message);
    }
    return res.status(500).json({
      status: false,
      message: 'Internal server error',
      error: error.message
    });
  }
};

const upr_chc_InsertData = async (req, res) => {
  try {
    // Check if a file was uploaded
    if (!req.file) {
      return res.status(400).json({
        status: false,
        message: 'No file selected'
      });
    }

    const filePath = req.file.path;
    const fileName = req.file.originalname; // Get the original filename
    let workbook;

    // Read the Excel file
    try {
      workbook = xlsx.readFile(filePath);
    } catch (fileError) {
      return res.status(500).json({
        status: false,
        message: `Invalid file format. Please upload a valid Excel file: ${fileError.message}`
      });
    }

    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const data = xlsx.utils.sheet_to_json(sheet);

    if (data.length === 0) {
      return res.status(400).json({
        status: false,
        message: 'Excel file is empty'
      });
    }

    // Define required columns
    const requiredColumns = [
      'state_name', 'district_name', 'facility_name', 'facility_type', 'created_user',
      'user_role', 'enrolled', 'enrolled_over30', 'cbac_completed', 'chc_examined_ht',
      'chc_diagnosed_ht', 'chc_treatment_ht', 'dh_examined_ht', 'dh_diagnosed_ht',
      'dh_treatment_ht', 'followup_adherence_ht', 'chc_examined_dm', 'chc_diagnosed_dm',
      'chc_treatment_dm', 'dh_examined_dm', 'dh_diagnosed_dm', 'dh_treatment_dm',
      'followup_adherence_dm', 'chc_examined_oral', 'chc_diagnosed_oral', 'chc_treatment_oral',
      'dh_examined_oral', 'dh_diagnosed_oral', 'dh_treatment_oral', 'chc_examined_breast',
      'chc_diagnosed_breast', 'chc_treatment_breast', 'dh_examined_breast', 'dh_diagnosed_breast',
      'dh_treatment_breast', 'chc_examined_cervical', 'chc_diagnosed_cervical', 'chc_treatment_cervical',
      'dh_examined_cervical', 'dh_diagnosed_cervical', 'dh_treatment_cervical'
    ];

    // Validate headers
    const headers = Object.keys(data[0]);
    const missingColumns = requiredColumns.filter(col => !headers.includes(col));
    if (missingColumns.length > 0) {
      return res.status(400).json({
        status: false,
        message: `Invalid Excel file. Missing required columns: ${missingColumns.join(', ')}`
      });
    }

    const totalRecords = data.length;
    const failedInserts = [];
    let successfulInserts = 0;

    // Function to extract quarter from filename
    const getQuarterFromFileName = (fileName) => {
      const quarterPattern = /(Q[1-4])/i; // Matches Q1, Q2, Q3, Q4 (case-insensitive)
      const match = fileName.match(quarterPattern);
      return match ? match[1].toUpperCase() : null; // Returns Q1, Q2, Q3, Q4 or null
    };

    const quarterFromFile = getQuarterFromFileName(fileName); // Check quarter in filename
    const manualQuarter = req.body.quarter;
    const validQuarters = ['Q1', 'Q2', 'Q3', 'Q4'];

    // Process each row in the Excel file
    for (const row of data) {
      try {
        // Determine quarter: prioritize filename, then manual input
        let quarter = quarterFromFile;

        // If quarter is not determined from filename, use manual quarter from req.body
        if (!quarter) {
          quarter = manualQuarter;
          if (!quarter || !validQuarters.includes(quarter)) {
            return res.status(400).json({
              status: false,
              message: 'Please enter the quarter manually. Must be one of these values: Q1, Q2, Q3, Q4'
            });
          }
        }

        if (!quarter) {
          return res.status(400).json({
            status: false,
            message: `Could not determine quarter for: ${row['facility_name'] || 'Unknown'}`
          });
        }

        // Check for duplicate data (using facility_name, user_role, created_user, and quarter as a unique key)
        const existingData = await executeQuery(
          `SELECT 1 FROM upr_chc WHERE facility_name = ? AND user_role = ? AND created_user = ? AND quarter = ?`,
          [row['facility_name'], row['user_role'], row['created_user'], quarter]
        );

        if (existingData.length > 0) {
          failedInserts.push({
            facilityName: row['facility_name'],
            error: 'Duplicate entry for facility, user role, created user, and quarter'
          });
          continue;
        }

        // Insert the data into the upr_chc table
        await executeQuery(
          `INSERT INTO upr_chc (
            state_name, district_name, facility_name, facility_type, created_user, user_role,
            enrolled, enrolled_over30, cbac_completed, chc_examined_ht, chc_diagnosed_ht,
            chc_treatment_ht, dh_examined_ht, dh_diagnosed_ht, dh_treatment_ht, followup_adherence_ht,
            chc_examined_dm, chc_diagnosed_dm, chc_treatment_dm, dh_examined_dm, dh_diagnosed_dm,
            dh_treatment_dm, followup_adherence_dm, chc_examined_oral, chc_diagnosed_oral,
            chc_treatment_oral, dh_examined_oral, dh_diagnosed_oral, dh_treatment_oral,
            chc_examined_breast, chc_diagnosed_breast, chc_treatment_breast, dh_examined_breast,
            dh_diagnosed_breast, dh_treatment_breast, chc_examined_cervical, chc_diagnosed_cervical,
            chc_treatment_cervical, dh_examined_cervical, dh_diagnosed_cervical, dh_treatment_cervical,
            quarter
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            row['state_name'],
            row['district_name'],
            row['facility_name'],
            row['facility_type'],
            row['created_user'],
            row['user_role'],
            row['enrolled'] || 0,
            row['enrolled_over30'] || 0,
            row['cbac_completed'] || 0,
            row['chc_examined_ht'] || 0,
            row['chc_diagnosed_ht'] || 0,
            row['chc_treatment_ht'] || 0,
            row['dh_examined_ht'] || 0,
            row['dh_diagnosed_ht'] || 0,
            row['dh_treatment_ht'] || 0,
            row['followup_adherence_ht'] || 0,
            row['chc_examined_dm'] || 0,
            row['chc_diagnosed_dm'] || 0,
            row['chc_treatment_dm'] || 0,
            row['dh_examined_dm'] || 0,
            row['dh_diagnosed_dm'] || 0,
            row['dh_treatment_dm'] || 0,
            row['followup_adherence_dm'] || 0,
            row['chc_examined_oral'] || 0,
            row['chc_diagnosed_oral'] || 0,
            row['chc_treatment_oral'] || 0,
            row['dh_examined_oral'] || 0,
            row['dh_diagnosed_oral'] || 0,
            row['dh_treatment_oral'] || 0,
            row['chc_examined_breast'] || 0,
            row['chc_diagnosed_breast'] || 0,
            row['chc_treatment_breast'] || 0,
            row['dh_examined_breast'] || 0,
            row['dh_diagnosed_breast'] || 0,
            row['dh_treatment_breast'] || 0,
            row['chc_examined_cervical'] || 0,
            row['chc_diagnosed_cervical'] || 0,
            row['chc_treatment_cervical'] || 0,
            row['dh_examined_cervical'] || 0,
            row['dh_diagnosed_cervical'] || 0,
            row['dh_treatment_cervical'] || 0,
            quarter
          ]
        );
        successfulInserts++;
      } catch (error) {
        console.error(`Error processing row for facility ${row['facility_name'] || 'Unknown'}: ${error.message}`);
        failedInserts.push({
          facilityName: row['facility_name'] || 'Unknown',
          error: error.message
        });
      }
    }

    // Clean up: Delete the uploaded file after processing
    const fs = require('fs');
    try {
      fs.unlinkSync(filePath);
    } catch (unlinkError) {
      console.error('Error deleting file:', unlinkError.message);
    }

    // Return response
    if (successfulInserts === totalRecords) {
      return res.status(200).json({
        status: true,
        message: `Data imported successfully. All ${totalRecords} records were processed successfully.`
      });
    } else if (successfulInserts === 0) {
      return res.status(400).json({
        status: false,
        message: `Data insertion failed due to duplicate records.Out of ${totalRecords} total records, ${successfulInserts} insert successfully.`,
        details: {
          totalRecords,
          successfulInserts,
          failedInsertsCount: failedInserts.length,
          failedInserts
        }
      });
    } else {
      return res.status(207).json({
        status: true,
        message: `Partial success. Out of ${totalRecords} total records, ${successfulInserts} were inserted successfully, and ${failedInserts.length} failed.`,
        details: {
          totalRecords,
          successfulInserts,
          failedInsertsCount: failedInserts.length,
          failedInserts
        }
      });
    }

  } catch (error) {
    console.error(`Error in upr_chc_InsertData: ${error.message}`);
    try {
      const fs = require('fs');
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (unlinkError) {
      console.error('Error cleaning up file:', unlinkError.message);
    }
    return res.status(500).json({
      status: false,
      message: 'Internal server error',
      error: error.message
    });
  }
};


const upr_phc_InsertData = async (req, res) => {
  try {
    // Check if a file was uploaded
    if (!req.file) {
      return res.status(400).json({
        status: false,
        message: 'No file selected'
      });
    }

    const filePath = req.file.path;
    const fileName = req.file.originalname; // Get the original filename
    let workbook;

    // Read the Excel file
    try {
      workbook = xlsx.readFile(filePath);
    } catch (fileError) {
      return res.status(500).json({
        status: false,
        message: `Invalid file format. Please upload a valid Excel file: ${fileError.message}`
      });
    }

    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const data = xlsx.utils.sheet_to_json(sheet);

    if (data.length === 0) {
      return res.status(400).json({
        status: false,
        message: 'Excel file is empty'
      });
    }

    // Define required columns
    const requiredColumns = [
      'state_name', 'district_name', 'taluka_name', 'facility_name', 'facility_type',
      'created_user', 'user_role', 'enrolled', 'enrolled_over30', 'cbac_completed',
      'phc_examined_ht', 'phc_diagnosed_ht', 'phc_treatment_ht', 'followup_adherence_ht',
      'phc_examined_dm', 'phc_diagnosed_dm', 'phc_treatment_dm', 'followup_adherence_dm',
      'phc_examined_oral', 'phc_diagnosed_oral', 'phc_treatment_oral', 'phc_examined_breast',
      'phc_diagnosed_breast', 'phc_treatment_breast', 'phc_examined_cervical',
      'phc_diagnosed_cervical', 'phc_treatment_cervical'
    ];

    // Validate headers
    const headers = Object.keys(data[0]);
    const missingColumns = requiredColumns.filter(col => !headers.includes(col));
    if (missingColumns.length > 0) {
      return res.status(400).json({
        status: false,
        message: `Invalid Excel file. Missing required columns: ${missingColumns.join(', ')}`
      });
    }

    const totalRecords = data.length;
    const failedInserts = [];
    let successfulInserts = 0;

    // Function to extract quarter from filename
    const getQuarterFromFileName = (fileName) => {
      const quarterPattern = /(Q[1-4])/i; // Matches Q1, Q2, Q3, Q4 (case-insensitive)
      const match = fileName.match(quarterPattern);
      return match ? match[1].toUpperCase() : null; // Returns Q1, Q2, Q3, Q4 or null
    };

    const quarterFromFile = getQuarterFromFileName(fileName); // Check quarter in filename
    const manualQuarter = req.body.quarter;
    const validQuarters = ['Q1', 'Q2', 'Q3', 'Q4'];

    // Process each row in the Excel file
    for (const row of data) {
      try {
        // Determine quarter: prioritize filename, then manual input
        let quarter = quarterFromFile;

        // If quarter is not determined from filename, use manual quarter from req.body
        if (!quarter) {
          quarter = manualQuarter;
          if (!quarter || !validQuarters.includes(quarter)) {
            return res.status(400).json({
              status: false,
              message: 'Please enter the quarter manually. Must be one of these values: Q1, Q2, Q3, Q4'
            });
          }
        }

        if (!quarter) {
          return res.status(400).json({
            status: false,
            message: `Could not determine quarter for: ${row['facility_name'] || 'Unknown'}`
          });
        }

        // Check for duplicate data (using taluka_name, created_user, facility_name, and quarter as a unique key)
        const existingData = await executeQuery(
          `SELECT 1 FROM upr_phc WHERE taluka_name = ? AND created_user = ? AND facility_name = ? AND quarter = ?`,
          [row['taluka_name'], row['created_user'], row['facility_name'], quarter]
        );

        if (existingData.length > 0) {
          failedInserts.push({
            facilityName: row['facility_name'],
            error: 'Duplicate entry for taluka, created user, facility, and quarter'
          });
          continue;
        }

        // Insert the data into the upr_phc table
        await executeQuery(
          `INSERT INTO upr_phc (
            state_name, district_name, taluka_name, facility_name, facility_type,
            created_user, user_role, enrolled, enrolled_over30, cbac_completed,
            phc_examined_ht, phc_diagnosed_ht, phc_treatment_ht, followup_adherence_ht,
            phc_examined_dm, phc_diagnosed_dm, phc_treatment_dm, followup_adherence_dm,
            phc_examined_oral, phc_diagnosed_oral, phc_treatment_oral, phc_examined_breast,
            phc_diagnosed_breast, phc_treatment_breast, phc_examined_cervical,
            phc_diagnosed_cervical, phc_treatment_cervical, quarter
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            row['state_name'],
            row['district_name'],
            row['taluka_name'],
            row['facility_name'],
            row['facility_type'],
            row['created_user'],
            row['user_role'],
            row['enrolled'] || 0,
            row['enrolled_over30'] || 0,
            row['cbac_completed'] || 0,
            row['phc_examined_ht'] || 0,
            row['phc_diagnosed_ht'] || 0,
            row['phc_treatment_ht'] || 0,
            row['followup_adherence_ht'] || 0,
            row['phc_examined_dm'] || 0,
            row['phc_diagnosed_dm'] || 0,
            row['phc_treatment_dm'] || 0,
            row['followup_adherence_dm'] || 0,
            row['phc_examined_oral'] || 0,
            row['phc_diagnosed_oral'] || 0,
            row['phc_treatment_oral'] || 0,
            row['phc_examined_breast'] || 0,
            row['phc_diagnosed_breast'] || 0,
            row['phc_treatment_breast'] || 0,
            row['phc_examined_cervical'] || 0,
            row['phc_diagnosed_cervical'] || 0,
            row['phc_treatment_cervical'] || 0,
            quarter
          ]
        );
        successfulInserts++;
      } catch (error) {
        console.error(`Error processing row for facility ${row['facility_name'] || 'Unknown'}: ${error.message}`);
        failedInserts.push({
          facilityName: row['facility_name'] || 'Unknown',
          error: error.message
        });
      }
    }

    // Clean up: Delete the uploaded file after processing
    const fs = require('fs');
    try {
      fs.unlinkSync(filePath);
    } catch (unlinkError) {
      console.error('Error deleting file:', unlinkError.message);
    }

    // Return response
    if (successfulInserts === totalRecords) {
      return res.status(200).json({
        status: true,
        message: `Data imported successfully. All ${totalRecords} records were processed successfully.`
      });
    } else if (successfulInserts === 0) {
      return res.status(400).json({
        status: false,
        message: `Data insertion failed due to duplicate records. Out of ${totalRecords} total records, ${successfulInserts} were inserted successfully.`,
        details: {
          totalRecords,
          successfulInserts,
          failedInsertsCount: failedInserts.length,
          failedInserts
        }
      });
    } else {
      return res.status(207).json({
        status: true,
        message: `Partial success. Out of ${totalRecords} total records, ${successfulInserts} were inserted successfully, and ${failedInserts.length} failed.`,
        details: {
          totalRecords,
          successfulInserts,
          failedInsertsCount: failedInserts.length,
          failedInserts
        }
      });
    }

  } catch (error) {
    console.error(`Error in upr_phc_InsertData: ${error.message}`);
    try {
      const fs = require('fs');
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (unlinkError) {
      console.error('Error cleaning up file:', unlinkError.message);
    }
    return res.status(500).json({
      status: false,
      message: 'Internal server error',
      error: error.message
    });
  }
};


const upr_shc_InsertData = async (req, res) => {
  try {
    // Check if a file was uploaded
    if (!req.file) {
      return res.status(400).json({
        status: false,
        message: 'No file selected'
      });
    }

    const filePath = req.file.path;
    const fileName = req.file.originalname; // Get the original filename
    let workbook;

    // Read the Excel file
    try {
      workbook = xlsx.readFile(filePath);
    } catch (fileError) {
      return res.status(500).json({
        status: false,
        message: `Invalid file format. Please upload a valid Excel file: ${fileError.message}`
      });
    }

    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const data = xlsx.utils.sheet_to_json(sheet);

    if (data.length === 0) {
      return res.status(400).json({
        status: false,
        message: 'Excel file is empty'
      });
    }

    // Define required columns
    const requiredColumns = [
      'state_name', 'district_name', 'taluka_name', 'phc_name', 'subcenter_name',
      'created_user', 'user_role', 'enrolled', 'enrolled_over30', 'cbac_completed',
      'screened_ht', 'screened_dm', 'screened_oral', 'screened_breast', 'screened_cervical',
      'rescreened_ht', 'rescreened_dm', 'shc_examined_ht', 'shc_examined_dm',
      'shc_examined_oral', 'shc_examined_breast', 'shc_examined_cervical',
      'shc_diagnosed_ht', 'shc_diagnosed_dm', 'shc_diagnosed_oral', 'shc_diagnosed_breast',
      'shc_diagnosed_cervical', 'shc_treatment_ht', 'shc_treatment_dm', 'shc_treatment_oral',
      'shc_treatment_breast', 'shc_treatment_cervical', 'followup_completed_ht',
      'followup_completed_dm', 'followup_adherence_ht', 'followup_adherence_dm'
    ];

    // Validate headers
    const headers = Object.keys(data[0]);
    const missingColumns = requiredColumns.filter(col => !headers.includes(col));
    if (missingColumns.length > 0) {
      return res.status(400).json({
        status: false,
        message: `Invalid Excel file. Missing required columns: ${missingColumns.join(', ')}`
      });
    }

    const totalRecords = data.length;
    const failedInserts = [];
    let successfulInserts = 0;

    // Function to extract quarter from filename
    const getQuarterFromFileName = (fileName) => {
      const quarterPattern = /(Q[1-4])/i; // Matches Q1, Q2, Q3, Q4 (case-insensitive)
      const match = fileName.match(quarterPattern);
      return match ? match[1].toUpperCase() : null; // Returns Q1, Q2, Q3, Q4 or null
    };

    const quarterFromFile = getQuarterFromFileName(fileName); // Check quarter in filename
    const manualQuarter = req.body.quarter;
    const validQuarters = ['Q1', 'Q2', 'Q3', 'Q4'];

    // Process each row in the Excel file
    for (const row of data) {
      try {
        // Determine quarter: prioritize filename, then manual input
        let quarter = quarterFromFile;

        // If quarter is not determined from filename, use manual quarter from req.body
        if (!quarter) {
          quarter = manualQuarter;
          if (!quarter || !validQuarters.includes(quarter)) {
            return res.status(400).json({
              status: false,
              message: 'Please enter the quarter manually. Must be one of these values: Q1, Q2, Q3, Q4'
            });
          }
        }

        if (!quarter) {
          return res.status(400).json({
            status: false,
            message: `Could not determine quarter for: ${row['subcenter_name'] || 'Unknown'}`
          });
        }

        // Check for duplicate data (using subcenter_name, created_user, user_role, and quarter as a unique key)
        const existingData = await executeQuery(
          `SELECT 1 FROM upr_shc WHERE subcenter_name = ? AND created_user = ? AND user_role = ? AND quarter = ?`,
          [row['subcenter_name'], row['created_user'], row['user_role'], quarter]
        );

        if (existingData.length > 0) {
          failedInserts.push({
            subcenterName: row['subcenter_name'],
            error: 'Duplicate entry for subcenter, created user, user role, and quarter'
          });
          continue;
        }

        // Insert the data into the upr_shc table
        await executeQuery(
          `INSERT INTO upr_shc (
            state_name, district_name, taluka_name, phc_name, subcenter_name,
            created_user, user_role, enrolled, enrolled_over30, cbac_completed,
            screened_ht, screened_dm, screened_oral, screened_breast, screened_cervical,
            rescreened_ht, rescreened_dm, shc_examined_ht, shc_examined_dm,
            shc_examined_oral, shc_examined_breast, shc_examined_cervical,
            shc_diagnosed_ht, shc_diagnosed_dm, shc_diagnosed_oral, shc_diagnosed_breast,
            shc_diagnosed_cervical, shc_treatment_ht, shc_treatment_dm, shc_treatment_oral,
            shc_treatment_breast, shc_treatment_cervical, followup_completed_ht,
            followup_completed_dm, followup_adherence_ht, followup_adherence_dm, quarter
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            row['state_name'],
            row['district_name'],
            row['taluka_name'],
            row['phc_name'],
            row['subcenter_name'],
            row['created_user'],
            row['user_role'],
            row['enrolled'] || 0,
            row['enrolled_over30'] || 0,
            row['cbac_completed'] || 0,
            row['screened_ht'] || 0,
            row['screened_dm'] || 0,
            row['screened_oral'] || 0,
            row['screened_breast'] || 0,
            row['screened_cervical'] || 0,
            row['rescreened_ht'] || 0,
            row['rescreened_dm'] || 0,
            row['shc_examined_ht'] || 0,
            row['shc_examined_dm'] || 0,
            row['shc_examined_oral'] || 0,
            row['shc_examined_breast'] || 0,
            row['shc_examined_cervical'] || 0,
            row['shc_diagnosed_ht'] || 0,
            row['shc_diagnosed_dm'] || 0,
            row['shc_diagnosed_oral'] || 0,
            row['shc_diagnosed_breast'] || 0,
            row['shc_diagnosed_cervical'] || 0,
            row['shc_treatment_ht'] || 0,
            row['shc_treatment_dm'] || 0,
            row['shc_treatment_oral'] || 0,
            row['shc_treatment_breast'] || 0,
            row['shc_treatment_cervical'] || 0,
            row['followup_completed_ht'] || 0,
            row['followup_completed_dm'] || 0,
            row['followup_adherence_ht'] || 0,
            row['followup_adherence_dm'] || 0,
            quarter
          ]
        );
        successfulInserts++;
      } catch (error) {
        console.error(`Error processing row for subcenter ${row['subcenter_name'] || 'Unknown'}: ${error.message}`);
        failedInserts.push({
          subcenterName: row['subcenter_name'] || 'Unknown',
          error: error.message
        });
      }
    }

    // Clean up: Delete the uploaded file after processing
    const fs = require('fs');
    try {
      fs.unlinkSync(filePath);
    } catch (unlinkError) {
      console.error('Error deleting file:', unlinkError.message);
    }

    // Return response
    if (successfulInserts === totalRecords) {
      return res.status(200).json({
        status: true,
        message: `Data imported successfully. All ${totalRecords} records were processed successfully.`
      });
    } else if (successfulInserts === 0) {
      return res.status(400).json({
        status: false,
        message: `Data insertion failed due to duplicate records. Out of ${totalRecords} total records, ${successfulInserts} were inserted successfully.`,
        details: {
          totalRecords,
          successfulInserts,
          failedInsertsCount: failedInserts.length,
          failedInserts
        }
      });
    } else {
      return res.status(207).json({
        status: true,
        message: `Partial success. Out of ${totalRecords} total records, ${successfulInserts} were inserted successfully, and ${failedInserts.length} failed.`,
        details: {
          totalRecords,
          successfulInserts,
          failedInsertsCount: failedInserts.length,
          failedInserts
        }
      });
    }

  } catch (error) {
    console.error(`Error in upr_shc_InsertData: ${error.message}`);
    try {
      const fs = require('fs');
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (unlinkError) {
      console.error('Error cleaning up file:', unlinkError.message);
    }
    return res.status(500).json({
      status: false,
      message: 'Internal server error',
      error: error.message
    });
  }
};


module.exports = {
  InsertData, ApkInsertData,
  fpr_chc_InsertData, fpr_phc_InsertData, fpr_shc_InsertData,
  User_chc_InsertData, Users_phc_InsertData, Users_shc_InsertData,
  upr_chc_InsertData, upr_phc_InsertData, upr_shc_InsertData

};