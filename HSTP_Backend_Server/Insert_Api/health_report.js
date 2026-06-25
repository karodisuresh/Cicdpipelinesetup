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
const Health_Report = async (req, res) => {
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
          console.log('Skipping empty row');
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
        const subcenterName = row['SUBCENTER NAME'] ? row['SUBCENTER NAME'].toString().trim() : '';
        const subcenterId = row['SUBCENTER ID'] ? row['SUBCENTER ID'].toString().trim() : '';
        const totalEnrolled = row['TOTAL ENROLLED'] ? parseInt(row['TOTAL ENROLLED'], 10) : null;
        const totalEnrolled30 = row['TOTAL ENROLLED 30'] ? parseInt(row['TOTAL ENROLLED 30'], 10) : null;
        const abhaNumberCount = row['ABHA NUMBER COUNT'] ? parseInt(row['ABHA NUMBER COUNT'], 10) : null;
        const cbacFilled = row['CBAC FILLED'] ? parseInt(row['CBAC FILLED'], 10) : null;
        const totalScreenedFirstTime = row['TOTAL SCREENED FIRST TIME'] ? parseInt(row['TOTAL SCREENED FIRST TIME'], 10) : null;
        const totalFullyScreened = row['TOTAL FULLY SCREENED'] ? parseInt(row['TOTAL FULLY SCREENED'], 10) : null;
        const totalPartiallyScreened = row['TOTAL PARTIALLY SCREENED'] ? parseInt(row['TOTAL PARTIALLY SCREENED'], 10) : null;
        const totalReScreened = row['TOTAL RE SCREENED'] ? parseInt(row['TOTAL RE SCREENED'], 10) : null;
        const totalReferredScreening = row['TOTAL REFERRED SCREENING'] ? parseInt(row['TOTAL REFERRED SCREENING'], 10) : null;
        const totalReferredCervicalScreening = row['TOTAL REFERRED CERVICAL SCREENING'] ? parseInt(row['TOTAL REFERRED CERVICAL SCREENING'], 10) : null;
        const totalReferredSecondary = row['TOTAL REFERRED SECONDARY'] ? parseInt(row['TOTAL REFERRED SECONDARY'], 10) : null;
        const totalExamined = row['TOTAL EXAMINED'] ? parseInt(row['TOTAL EXAMINED'], 10) : null;
        const totalDiagnosed = row['TOTAL DIAGNOSED'] ? parseInt(row['TOTAL DIAGNOSED'], 10) : null;
        const totalUnderTreatment = row['TOTAL UNDER TREATMENT'] ? parseInt(row['TOTAL UNDER TREATMENT'], 10) : null;
        const totalFollowUpAdherence = row['TOTAL FOLLOW UP ADHERENCE'] ? parseInt(row['TOTAL FOLLOW UP ADHERENCE'], 10) : null;
        const screenedBc = row['SCREENED BC'] ? parseInt(row['SCREENED BC'], 10) : null;
        const reScreenedBc = row['RE SCREENED BC'] ? parseInt(row['RE SCREENED BC'], 10) : null;
        const referredByScreeningBc = row['REFERRED BY SCREENING BC'] ? parseInt(row['REFERRED BY SCREENING BC'], 10) : null;
        const examinedBc = row['EXAMINED BC'] ? parseInt(row['EXAMINED BC'], 10) : null;
        const diagnosedBc = row['DIAGNOSED BC'] ? parseInt(row['DIAGNOSED BC'], 10) : null;
        const underTreatmentBc = row['UNDER TREATMENT BC'] ? parseInt(row['UNDER TREATMENT BC'], 10) : null;
        const screenedCc = row['SCREENED CC'] ? parseInt(row['SCREENED CC'], 10) : null;
        const reScreenedCc = row['RE SCREENED CC'] ? parseInt(row['RE SCREENED CC'], 10) : null;
        const referredByScreeningCc = row['REFERRED BY SCREENING CC'] ? parseInt(row['REFERRED BY SCREENING CC'], 10) : null;
        const referredForCcScreening = row['REFERRED FOR CC SCREENING'] ? parseInt(row['REFERRED FOR CC SCREENING'], 10) : null;
        const examinedCc = row['EXAMINED CC'] ? parseInt(row['EXAMINED CC'], 10) : null;
        const viaExaminedCc = row['VIA EXAMINED CC'] ? parseInt(row['VIA EXAMINED CC'], 10) : null;
        const diagnosedCc = row['DIAGNOSED CC'] ? parseInt(row['DIAGNOSED CC'], 10) : null;
        const underTreatmentCc = row['UNDER TREATMENT CC'] ? parseInt(row['UNDER TREATMENT CC'], 10) : null;
        const screenedOc = row['SCREENED OC'] ? parseInt(row['SCREENED OC'], 10) : null;
        const reScreenedOc = row['RE SCREENED OC'] ? parseInt(row['RE SCREENED OC'], 10) : null;
        const referredByScreeningOc = row['REFERRED BY SCREENING OC'] ? parseInt(row['REFERRED BY SCREENING OC'], 10) : null;
        const examinedOc = row['EXAMINED OC'] ? parseInt(row['EXAMINED OC'], 10) : null;
        const diagnosedOc = row['DIAGNOSED OC'] ? parseInt(row['DIAGNOSED OC'], 10) : null;
        const underTreatmentOc = row['UNDER TREATMENT OC'] ? parseInt(row['UNDER TREATMENT OC'], 10) : null;
        const screenedDm = row['SCREENED DM'] ? parseInt(row['SCREENED DM'], 10) : null;
        const reScreenedDm = row['RE SCREENED DM'] ? parseInt(row['RE SCREENED DM'], 10) : null;
        const referredByScreeningDm = row['REFERRED BY SCREENING DM'] ? parseInt(row['REFERRED BY SCREENING DM'], 10) : null;
        const examinedDm = row['EXAMINED DM'] ? parseInt(row['EXAMINED DM'], 10) : null;
        const diagnosedDm = row['DIAGNOSED DM'] ? parseInt(row['DIAGNOSED DM'], 10) : null;
        const underTreatmentDm = row['UNDER TREATMENT DM'] ? parseInt(row['UNDER TREATMENT DM'], 10) : null;
        const followUpAdherenceDm = row['FOLLOW UP ADHERENCE DM'] ? parseInt(row['FOLLOW UP ADHERENCE DM'], 10) : null;
        const controlDm = row['CONTROL DM'] ? parseInt(row['CONTROL DM'], 10) : null;
        const comorbidityDm = row['COMORBIDITY DM'] ? parseInt(row['COMORBIDITY DM'], 10) : null;
        const screenedHt = row['SCREENED HT'] ? parseInt(row['SCREENED HT'], 10) : null;
        const reScreenedHt = row['RE SCREENED HT'] ? parseInt(row['RE SCREENED HT'], 10) : null;
        const referredByScreeningHt = row['REFERRED BY SCREENING HT'] ? parseInt(row['REFERRED BY SCREENING HT'], 10) : null;
        const examinedHt = row['EXAMINED HT'] ? parseInt(row['EXAMINED HT'], 10) : null;
        const diagnosedHt = row['DIAGNOSED HT'] ? parseInt(row['DIAGNOSED HT'], 10) : null;
        const underTreatmentHt = row['UNDER TREATMENT HT'] ? parseInt(row['UNDER TREATMENT HT'], 10) : null;
        const followUpAdherenceHt = row['FOLLOW UP ADHERENCE HT'] ? parseInt(row['FOLLOW UP ADHERENCE HT'], 10) : null;
        const controlHt = row['CONTROL HT'] ? parseInt(row['CONTROL HT'], 10) : null;
        const comorbidityHt = row['COMORBIDITY HT'] ? parseInt(row['COMORBIDITY HT'], 10) : null;
        const cbacFilledFemale = row['CBAC FILLED FEMALE'] ? parseInt(row['CBAC FILLED FEMALE'], 10) : null;
        const cbacFilledMale = row['CBAC FILLED MALE'] ? parseInt(row['CBAC FILLED MALE'], 10) : null;
        const cbacFilledOther = row['CBAC FILLED OTHER'] ? parseInt(row['CBAC FILLED OTHER'], 10) : null;
        const cbacScoreMoreThan4Female = row['CBAC SCORE MORE THAN 4 FEMALE'] ? parseInt(row['CBAC SCORE MORE THAN 4 FEMALE'], 10) : null;
        const cbacScoreMoreThan4Male = row['CBAC SCORE MORE THAN 4 MALE'] ? parseInt(row['CBAC SCORE MORE THAN 4 MALE'], 10) : null;
        const cbacScoreMoreThan4Other = row['CBAC SCORE MORE THAN 4 OTHER'] ? parseInt(row['CBAC SCORE MORE THAN 4 OTHER'], 10) : null;
        const alcoholConsumptionFemale = row['ALCOHOL CONSUMPTION FEMALE'] ? parseInt(row['ALCOHOL CONSUMPTION FEMALE'], 10) : null;
        const alcoholConsumptionMale = row['ALCOHOL CONSUMPTION MALE'] ? parseInt(row['ALCOHOL CONSUMPTION MALE'], 10) : null;
        const alcoholConsumptionOther = row['ALCOHOL CONSUMPTION OTHER'] ? parseInt(row['ALCOHOL CONSUMPTION OTHER'], 10) : null;
        const tobaccoConsumptionFemale = row['TOBACCO CONSUMPTION FEMALE'] ? parseInt(row['TOBACCO CONSUMPTION FEMALE'], 10) : null;
        const tobaccoConsumptionMale = row['TOBACCO CONSUMPTION MALE'] ? parseInt(row['TOBACCO CONSUMPTION MALE'], 10) : null;
        const tobaccoConsumptionOther = row['TOBACCO CONSUMPTION OTHER'] ? parseInt(row['TOBACCO CONSUMPTION OTHER'], 10) : null;
        const physicalActivityFemale = row['PHYSICALACTIVITY FEMALE'] ? parseInt(row['PHYSICALACTIVITY FEMALE'], 10) : null;
        const physicalActivityMale = row['PHYSICALACTIVITY MALE'] ? parseInt(row['PHYSICALACTIVITY MALE'], 10) : null;
        const physicalActivityOther = row['PHYSICALACTIVITY OTHER'] ? parseInt(row['PHYSICALACTIVITY OTHER'], 10) : null;
        const waist81to90cmFemale = row['WAIST 81 90CM FEMALE'] ? parseInt(row['WAIST 81 90CM FEMALE'], 10) : null;
        const waist91to100cmMale = row['WAIST 91 100CM MALE'] ? parseInt(row['WAIST 91 100CM MALE'], 10) : null;
        const waistMoreThan90cmFemale = row['WAIST MORETHAN 90CM FEMALE'] ? parseInt(row['WAIST MORETHAN 90CM FEMALE'], 10) : null;
        const waistMoreThan100cmMale = row['WAIST MORETHAN 100CM MALE'] ? parseInt(row['WAIST MORETHAN 100CM MALE'], 10) : null;
        const reportRank = row['REPORT RANK'] ? parseInt(row['REPORT RANK'], 10) : null;
        const stateTotalPopulation = row['STATE TOTAL POPULATION'] ? parseInt(row['STATE TOTAL POPULATION'], 10) : null;
        const stateTotalTargetPopulation = row['STATE TOTAL TARGET POPULATION'] ? parseInt(row['STATE TOTAL TARGET POPULATION'], 10) : null;
        const districtTotalPopulation = row['DISTRICT TOTAL POPULATION'] ? parseInt(row['DISTRICT TOTAL POPULATION'], 10) : null;
        const districtTotalTargetPopulation = row['DISTRICT TOTAL TARGET POPULATION'] ? parseInt(row['DISTRICT TOTAL TARGET POPULATION'], 10) : null;
        const talukaTotalPopulation = row['TALUKA TOTAL POPULATION'] ? parseInt(row['TALUKA TOTAL POPULATION'], 10) : null;
        const talukaTotalTargetPopulation = row['TALUKA TOTAL TARGET POPULATION'] ? parseInt(row['TALUKA TOTAL TARGET POPULATION'], 10) : null;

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
        if (!subcenterName) missingFields.push('SUBCENTER NAME');

        if (missingFields.length > 0) {
          failedInserts.push({
            subcenterName: subcenterName || 'Unknown',
            error: `Missing or empty required fields: ${missingFields.join(', ')}`
          });
          continue;
        }

        // Validate datetime format for reportGeneratedAt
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
        await executeQuery(
          `INSERT IGNORE INTO talukas (taluka_id, taluka_name, district_id) VALUES (?, ?, ?)`,
          [talukaId, talukaName, districtId ]
        );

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
        await executeQuery(
          `INSERT IGNORE INTO phcs (phc_id, phc_name, taluka_id) VALUES (?, ?, ?)`,
          [phcId, phcName, talukaId]
        );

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
        await executeQuery(
          `INSERT IGNORE INTO subcenters (subcenter_id, subcenter_name, phc_id) VALUES (?, ?, ?)`,
          [subcenterId, subcenterName, phcId]
        );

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

       const existingReport = await executeQuery(
  `SELECT 1 FROM health_report
   WHERE report_for = ?
   AND report_generated_at = ?
   AND report_generated_for = ?
   AND subcenter_id = ?
   AND COALESCE(total_enrolled_30, 0) = COALESCE(?, 0)
   AND COALESCE(abha_number_count, 0) = COALESCE(?, 0)
   AND COALESCE(cbac_filled, 0) = COALESCE(?, 0)
   AND COALESCE(total_screened_first_time, 0) = COALESCE(?, 0)
   AND COALESCE(total_fully_screened, 0) = COALESCE(?, 0)`,
  [
    reportFor,
    reportGeneratedAt,
    reportGeneratedFor,
    subcenterId,
    totalEnrolled30,
    abhaNumberCount,
    cbacFilled,
    totalScreenedFirstTime,
    totalFullyScreened
  ]
);

if (existingReport.length > 0) {
  existingData.push({
    subcenterName: subcenterName || 'Unknown',
    message: `Duplicate data found for report_id: ${reportFor}, subcenter_id: ${subcenterId}, report_generated_at: ${reportGeneratedAt}`
  });
  continue;
}


        // Insert into health_report
        try {
          await executeQuery(
            `INSERT INTO health_report (
              report_for, report_generated_for, report_generated_at, subcenter_id,
              total_enrolled, total_enrolled_30, abha_number_count, cbac_filled,
              total_screened_first_time, total_fully_screened, total_partially_screened,
              total_re_screened, total_referred_screening, total_referred_cervical_screening,
              total_referred_secondary, total_examined, total_diagnosed, total_under_treatment,
              total_follow_up_adherence, screened_bc, re_screened_bc, referred_by_screening_bc,
              examined_bc, diagnosed_bc, under_treatment_bc, screened_cc, re_screened_cc,
              referred_by_screening_cc, referred_for_cc_screening, examined_cc, via_examined_cc,
              diagnosed_cc, under_treatment_cc, screened_oc, re_screened_oc, referred_by_screening_oc,
              examined_oc, diagnosed_oc, under_treatment_oc, screened_dm, re_screened_dm,
              referred_by_screening_dm, examined_dm, diagnosed_dm, under_treatment_dm,
              follow_up_adherence_dm, control_dm, comorbidity_dm, screened_ht, re_screened_ht,
              referred_by_screening_ht, examined_ht, diagnosed_ht, under_treatment_ht,
              follow_up_adherence_ht, control_ht, comorbidity_ht, cbac_filled_female,
              cbac_filled_male, cbac_filled_other, cbac_score_gt4_female,
              cbac_score_gt4_male, cbac_score_gt4_other,
              alcohol_consumption_female, alcohol_consumption_male, alcohol_consumption_other,
              tobacco_consumption_female, tobacco_consumption_male, tobacco_consumption_other,
              physicalactivity_female, physicalactivity_male, physicalactivity_other, waist_81_90cm_female, waist_91_100cm_male,
			  waist_gt90cm_female, waist_gt100cm_male, report_rank, state_total_population, state_total_target_population, district_total_population, 
              district_total_target_population, taluka_total_population, taluka_total_target_population, quarter
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              reportFor,
              reportGeneratedFor, reportGeneratedAt, subcenterId, totalEnrolled, 
              totalEnrolled30,  abhaNumberCount, cbacFilled,
              totalScreenedFirstTime, totalFullyScreened, totalPartiallyScreened,
              totalReScreened, totalReferredScreening, totalReferredCervicalScreening, totalReferredSecondary, 
              totalExamined, totalDiagnosed, totalUnderTreatment, totalFollowUpAdherence, screenedBc, 
              reScreenedBc, referredByScreeningBc, examinedBc, diagnosedBc, 
              underTreatmentBc, screenedCc, reScreenedCc, referredByScreeningCc, 
              referredForCcScreening, examinedCc, viaExaminedCc, diagnosedCc, underTreatmentCc, 
              screenedOc, reScreenedOc, referredByScreeningOc, examinedOc, 
              diagnosedOc, underTreatmentOc, screenedDm, 
              reScreenedDm, referredByScreeningDm, examinedDm, 
              diagnosedDm, underTreatmentDm, followUpAdherenceDm, 
              controlDm, comorbidityDm, screenedHt, reScreenedHt,
              referredByScreeningHt, examinedHt, diagnosedHt, 
              underTreatmentHt, followUpAdherenceHt, controlHt, comorbidityHt, cbacFilledFemale,
              cbacFilledMale, cbacFilledOther, cbacScoreMoreThan4Female,cbacScoreMoreThan4Male,
              cbacScoreMoreThan4Other,alcoholConsumptionFemale, alcoholConsumptionMale, alcoholConsumptionOther,
              tobaccoConsumptionFemale, tobaccoConsumptionMale, tobaccoConsumptionOther,
              physicalActivityFemale, physicalActivityMale, physicalActivityOther,
              waist81to90cmFemale, waist91to100cmMale, waistMoreThan90cmFemale,
              waistMoreThan100cmMale, reportRank, stateTotalPopulation,
              stateTotalTargetPopulation, districtTotalPopulation, districtTotalTargetPopulation, 
              talukaTotalPopulation, talukaTotalTargetPopulation, quarter
            ]
          );
        } catch (reportError) {
          if (reportError.code === 'ER_DUP_ENTRY') {
            failedInserts.push({
              subcenterName: subcenterName || 'Unknown',
              error: `Duplicate report id in health_report: ${reportId}`
            });
            continue;
          }
          failedInserts.push({
            subcenterName: subcenterName || 'Unknown',
            error: `health_report insertion failed: ${reportError.message}`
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
    console.error('Critical error in Health_Report:', err);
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

module.exports = Health_Report;