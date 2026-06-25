const xlsx = require('xlsx');
const fs = require('fs');
const executeQuery = require('../models/executeQuery');

const Infrastructure = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No Excel file uploaded' });
    }

    const workbook = xlsx.readFile(req.file.path);
    const failedInserts = [];
    const successfulInserts = [];
    const successfulUpdates = [];

    const stateMap = {
      'Chattishgarh': 'Chhattisgarh',
      'CGH': 'Chhattisgarh',
      'Jharkhand': 'Jharkhand',
      'JHA': 'Jharkhand',
      'Karnataka': 'Karnataka',
      'KAR': 'Karnataka',
      'Maharastra': 'Maharashtra',
      'MHA': 'Maharashtra',
      'Meghalya': 'Meghalaya',
      'Meghalaya': 'Meghalaya',
      'MEGHA': 'Meghalaya',
      'Odisha': 'Odisha',
      'ODI': 'Odisha',
      'Rajasthan': 'Rajasthan',
      'RAJ': 'Rajasthan'
    };

    for (const sheetName of workbook.SheetNames) {
      const stateName = stateMap[sheetName];

      if (!stateName) {
        failedInserts.push({
          stateName: sheetName,
          error: `No state mapping found for sheet ${sheetName}`
        });
        continue;
      }

      const stateExists = await executeQuery(
        `SELECT state_id FROM states WHERE state_name = ?`,
        [stateName]
      );

      if (stateExists.length === 0) {
        failedInserts.push({
          stateName: sheetName,
          error: `State name ${stateName} does not exist in states table`
        });
        continue;
      }

      const stateId = stateExists[0].state_id;
      const worksheet = workbook.Sheets[sheetName];
      const jsonData = xlsx.utils.sheet_to_json(worksheet, { defval: null, blankrows: false });

      console.log(`Parsed data from sheet ${sheetName}:`, JSON.stringify(jsonData.slice(0, 3), null, 2));

      for (const row of jsonData) {
        const stateDistrict =
          row['State/ Districts'] ||
          row['State/Districts'] ||
          row['State / Districts'] ||
          row['state_district'] ||
          row['State_Districts'] ||
          null;

        if (!stateDistrict || stateDistrict.trim() === '') {
          console.log(`Invalid row in sheet ${sheetName}:`, JSON.stringify(row, null, 2));
          failedInserts.push({
            stateName: 'Unknown',
            error: `Missing or empty State/District name in sheet ${sheetName}`
          });
          continue;
        }

        const districtName = stateDistrict.trim();

        if (districtName.toLowerCase().includes('total')) {
          continue;
        }

        const data = {
          sub_centers_rural: parseInt(row['sub_centers_rural'] || 0),
          sub_centers_urban: parseInt(row['sub_centers_urban'] || 0),
          phc_rural: parseInt(row['phc_rural'] || 0),
          phc_urban: parseInt(row['phc_urban'] || 0),
          chc_rural: parseInt(row['chc_rural'] || 0),
          chc_urban: parseInt(row['chc_urban'] || 0),
          sdh: parseInt(row['sdh'] || 0),
          dh: parseInt(row['dh'] || 0),
          mc: parseInt(row['mc'] || 0)
        };

        try {
          const existingRecord = await executeQuery(
            `SELECT 1 FROM health_infrastructure WHERE state_district = ? AND state_id = ?`,
            [districtName, stateId]
          );

          if (existingRecord.length > 0) {
            await executeQuery(
              `UPDATE health_infrastructure SET
                sub_centers_rural = ?,
                sub_centers_urban = ?,
                phc_rural = ?,
                phc_urban = ?,
                chc_rural = ?,
                chc_urban = ?,
                sdh = ?,
                dh = ?,
                mc = ?
              WHERE state_district = ? AND state_id = ?`,
              [
                data.sub_centers_rural,
                data.sub_centers_urban,
                data.phc_rural,
                data.phc_urban,
                data.chc_rural,
                data.chc_urban,
                data.sdh,
                data.dh,
                data.mc,
                districtName,
                stateId
              ]
            );

            successfulUpdates.push({
              districtName: districtName,
              stateId: stateId,
              message: 'Record updated'
            });
          } else {
            const result = await executeQuery(
              `INSERT INTO health_infrastructure (
                state_district, 
                state_id, 
                sub_centers_rural, 
                sub_centers_urban, 
                phc_rural, 
                phc_urban, 
                chc_rural, 
                chc_urban, 
                sdh, 
                dh, 
                mc
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                districtName,
                stateId,
                data.sub_centers_rural,
                data.sub_centers_urban,
                data.phc_rural,
                data.phc_urban,
                data.chc_rural,
                data.chc_urban,
                data.sdh,
                data.dh,
                data.mc
              ]
            );

            successfulInserts.push({
              districtName: districtName,
              infrastructureId: result.insertId,
              stateId: stateId
            });
          }

        } catch (err) {
          failedInserts.push({
            districtName: districtName,
            stateId: stateId,
            error: err.message
          });
        }
      }
    }

    if (fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }

    res.status(200).json({
      message: 'Data processing completed',
      successfulInserts: successfulInserts.length,
      successfulUpdates: successfulUpdates.length,
      failedInserts: failedInserts.length,
      failedDetails: failedInserts
    });

  } catch (error) {
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }

    res.status(500).json({
      error: 'Failed to process Excel file',
      details: error.message
    });
  }
};

module.exports = Infrastructure;
