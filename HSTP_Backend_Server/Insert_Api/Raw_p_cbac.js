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

  for (const [pattern, q] of Object.entries(quarterMap)) {
    if (lowerFileName.includes(pattern)) {
      quarter = q;
      if (pattern.startsWith('till-')) {
        isTillFormat = true;
      }
      break;
    }
  }

  const yearMatch = lowerFileName.match(/(\d{4})/);
  if (yearMatch) {
    year = yearMatch[0];
  }

  if (!quarter || !year) {
    return null;
  }

  return isTillFormat ? `Till-${quarter}-${year}` : `${quarter}-${year}`;
};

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

const Raw_p_cbac = async (req, res) => {
  let filePath;
  try {
    if (!req.file) {
      return res.status(400).json({
        status: false,
        message: 'No file selected'
      });
    }

    filePath = req.file.path;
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

    const sheetName = workbook.SheetNames[0];
    const data = xlsx.utils.sheet_to_json(workbook.Sheets[sheetName]);

    const failedInserts = [];
    const existingData = [];

    for (const row of data) {
      try {
        if (!row || Object.keys(row).length === 0 || Object.values(row).every(val => val == null || val === '')) {
          // console.log('Skipping empty row');
          continue;
        }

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
        let reportGeneratedAt = row['REPORT GENERATED AT'] ? row['REPORT GENERATED AT'].toString().trim() : '';
        if (!isNaN(reportGeneratedAt) && reportGeneratedAt.includes('.')) {
          reportGeneratedAt = convertExcelDate(parseFloat(reportGeneratedAt));
        }
        const cbacFilled = row['CBAC FILLED'] ? parseInt(row['CBAC FILLED'], 10) : null;
        const cbacFilledFemale = row['CBAC FILLED FEMALE'] ? parseInt(row['CBAC FILLED FEMALE'], 10) : null;
        const cbacFilledMale = row['CBAC FILLED MALE'] ? parseInt(row['CBAC FILLED MALE'], 10) : null;
        const cbacFilledOther = row['CBAC FILLED OTHER'] ? parseInt(row['CBAC FILLED OTHER'], 10) : null;
        const cbacScoreGt4Female = row['CBAC SCORE MORE THAN 4 FEMALE'] ? parseInt(row['CBAC SCORE MORE THAN 4 FEMALE'], 10) : null;
        const cbacScoreGt4Male = row['CBAC SCORE MORE THAN 4 MALE'] ? parseInt(row['CBAC SCORE MORE THAN 4 MALE'], 10) : null;
        const cbacScoreGt4Other = row['CBAC SCORE MORE THAN 4 OTHER'] ? parseInt(row['CBAC SCORE MORE THAN 4 OTHER'], 10) : null;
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
        const waistGt90cmFemale = row['WAIST MORETHAN 90CM FEMALE'] ? parseInt(row['WAIST MORETHAN 90CM FEMALE'], 10) : null;
        const waistGt100cmMale = row['WAIST MORETHAN 100CM MALE'] ? parseInt(row['WAIST MORETHAN 100CM MALE'], 10) : null;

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

        const datetimeRegex = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
        if (!datetimeRegex.test(reportGeneratedAt)) {
          failedInserts.push({
            subcenterName: subcenterName || 'Unknown',
            error: `Invalid datetime format for REPORT GENERATED AT: ${reportGeneratedAt}`
          });
          continue;
        }

        // Insert into states
        await executeQuery(
          `INSERT IGNORE INTO states (state_id, state_name) VALUES (?, ?)`,
          [stateId, stateName]
        );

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
          failedInserts.push({
            subcenterName: subcenterName || 'Unknown',
            error: `Taluka insertion failed: ${talukaError.message}`
          });
          continue;
        }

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
          failedInserts.push({
            subcenterName: subcenterName || 'Unknown',
            error: `PHC insertion failed: ${phcError.message}`
          });
          continue;
        }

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
            [subcenterId, subcenterName, phcId]
          );
        } catch (subcenterError) {
          failedInserts.push({
            subcenterName: subcenterName || 'Unknown',
            error: `Subcenter insertion failed: ${subcenterError.message}`
          });
          continue;
        }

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

        const existingReport = await executeQuery(
            `SELECT 1 FROM cbac_report
            WHERE report_for = ?
            AND report_generated_for = ?
            AND report_generated_at = ?
            AND subcenter_id = ?
            AND COALESCE(cbac_filled, 0) = COALESCE(?, 0)
            AND COALESCE(cbac_filled_female, 0) = COALESCE(?, 0)
            AND COALESCE(cbac_filled_male, 0) = COALESCE(?, 0)
            AND COALESCE(cbac_filled_other, 0) = COALESCE(?, 0)
            AND COALESCE(cbac_score_gt4_female, 0) = COALESCE(?, 0)
            AND COALESCE(cbac_score_gt4_male, 0) = COALESCE(?, 0)
            AND COALESCE(cbac_score_gt4_other, 0) = COALESCE(?, 0)
            AND COALESCE(alcohol_consumption_female, 0) = COALESCE(?, 0)
            AND COALESCE(alcohol_consumption_male, 0) = COALESCE(?, 0)
            AND COALESCE(alcohol_consumption_other, 0) = COALESCE(?, 0)
            AND COALESCE(tobacco_consumption_female, 0) = COALESCE(?, 0)
            AND COALESCE(tobacco_consumption_male, 0) = COALESCE(?, 0)
            AND COALESCE(tobacco_consumption_other, 0) = COALESCE(?, 0)
            AND COALESCE(physicalactivity_female, 0) = COALESCE(?, 0)
            AND COALESCE(physicalactivity_male, 0) = COALESCE(?, 0)
            AND COALESCE(physicalactivity_other, 0) = COALESCE(?, 0)
            AND COALESCE(waist_81_90cm_female, 0) = COALESCE(?, 0)
            AND COALESCE(waist_91_100cm_male, 0) = COALESCE(?, 0)
            AND COALESCE(waist_gt90cm_female, 0) = COALESCE(?, 0)
            AND COALESCE(waist_gt100cm_male, 0) = COALESCE(?, 0)
            AND quarter = ?`,
        [
          reportFor,
          reportGeneratedFor,
          reportGeneratedAt,
          subcenterId,
          cbacFilled,
          cbacFilledFemale,
          cbacFilledMale,
          cbacFilledOther,
          cbacScoreGt4Female,
          cbacScoreGt4Male,
          cbacScoreGt4Other,
          alcoholConsumptionFemale,
          alcoholConsumptionMale,
          alcoholConsumptionOther,
          tobaccoConsumptionFemale,
          tobaccoConsumptionMale,
          tobaccoConsumptionOther,
          physicalActivityFemale,
          physicalActivityMale,
          physicalActivityOther,
          waist81_90cmFemale,
          waist91_100cmMale,
          waistGt90cmFemale,
          waistGt100cmMale,
          quarter
        ]
);

if (existingReport.length > 0) {
  existingData.push({
    subcenterName: subcenterName || 'Unknown',
    message: `Duplicate data found for report_id: ${reportFor}, subcenter_id: ${subcenterId}, report_generated_at: ${reportGeneratedAt}`
  });
  continue;
}


        // Insert into cbac_report
        try {
          await executeQuery(
            `INSERT INTO cbac_report (
               report_for, report_generated_for, report_generated_at, subcenter_id,
              cbac_filled, cbac_filled_female, cbac_filled_male, cbac_filled_other,
              cbac_score_gt4_female, cbac_score_gt4_male, cbac_score_gt4_other,
              alcohol_consumption_female, alcohol_consumption_male, alcohol_consumption_other,
              tobacco_consumption_female, tobacco_consumption_male, tobacco_consumption_other,
              physicalactivity_female, physicalactivity_male, physicalactivity_other,
              waist_81_90cm_female, waist_91_100cm_male, waist_gt90cm_female, waist_gt100cm_male, quarter
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
               // Use cbacId if provided, else null (auto-increment will handle it)
              reportFor, reportGeneratedFor, reportGeneratedAt, subcenterId,
              cbacFilled, cbacFilledFemale, cbacFilledMale, cbacFilledOther,
              cbacScoreGt4Female, cbacScoreGt4Male, cbacScoreGt4Other,
              alcoholConsumptionFemale, alcoholConsumptionMale, alcoholConsumptionOther,
              tobaccoConsumptionFemale, tobaccoConsumptionMale, tobaccoConsumptionOther,
              physicalActivityFemale, physicalActivityMale, physicalActivityOther,
              waist81_90cmFemale, waist91_100cmMale, waistGt90cmFemale, waistGt100cmMale, quarter
            ]
          );
          // console.log(`Inserted record for subcenter: ${subcenterName}`);
        } catch (cbacError) {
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
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (unlinkError) {
      console.error('Error deleting file:', unlinkError);
    }

    if (failedInserts.length > 0 || existingData.length > 0) {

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
    console.error('Critical error in Raw_p_cbac:', err);
    try {
      if (filePath && fs.existsSync(filePath)) {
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

module.exports = Raw_p_cbac;