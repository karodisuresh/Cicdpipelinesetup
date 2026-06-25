// const fs = require('fs');
// const path = require('path');
// const XLSX = require('xlsx');
// const axios = require('axios').create({
//   httpsAgent: new (require('https').Agent)({
//     rejectUnauthorized: false, // Bypass SSL verification for development
//   }),
// });
// const FormData = require('form-data');
// const { promisify } = require('util');
// const chokidar = require('chokidar');
// const dotenv = require('dotenv');
// dotenv.config();

// // Promisify fs functions
// const readdir = promisify(fs.readdir);
// const access = promisify(fs.access);

// // Directory to monitor
// const uploadFolder = 'D:\\SABADO\\Hstp_Excels\\Uploads';
// const completedFolder = 'D:\\SABADO\\Hstp_Excels\\Completed';
// const failedFolder = 'D:\\SABADO\\Hstp_Excels\\Failed';

// // API base URL
// const API_BASE_URL = 'https://localhost:9000/api/upload';

// // API endpoint mapping
// const apiMapping = {
//   HEALTH: '/health_report',
//   SUBCENTER: '/subcenter',
//   PHC: '/phc_data',
//   CHC_DH: '/facility_data',
//   CBAC: '/Raw_p_cbac',
// };

// // Processing lock
// let isProcessing = false;

// // Parse Excel file
// function parseExcelFile(filePath) {
//   try {
//     const workbook = XLSX.readFile(filePath);
//     const sheetName = workbook.SheetNames[0];
//     if (!sheetName) {
//       throw new Error('No sheets found in Excel file');
//     }
//     const worksheet = workbook.Sheets[sheetName];
//     const jsonData = XLSX.utils.sheet_to_json(worksheet);
//     if (!jsonData || jsonData.length === 0) {
//       throw new Error('Empty or invalid data in Excel file');
//     }
//     console.log(`Parsed data from ${filePath}:`, JSON.stringify(jsonData.slice(0, 2), null, 2)); // Log first 2 rows for debugging
//     return jsonData;
//   } catch (error) {
//     console.error(`Error parsing Excel file ${filePath}:`, error.message);
//     throw error;
//   }
// }

// // Determine API endpoint
// function getApiEndpoint(fileName) {
//   const upperFileName = fileName.toUpperCase();
//   if (upperFileName.includes('HEALTH')) return apiMapping.HEALTH;
//   if (upperFileName.includes('SUBCENTER')) return apiMapping.SUBCENTER;
//   if (upperFileName.includes('PHC')) return apiMapping.PHC;
//   if (upperFileName.includes('CHC_DH')) return apiMapping.CHC_DH;
//   if (upperFileName.includes('CBAC')) return apiMapping.CBAC;
//   return null;
// }

// // Upload data to API
// async function uploadToApi(filePath, apiEndpoint, token) {
//   try {
//     // Verify file exists and is readable
//     await access(filePath, fs.constants.R_OK);

//     // Parse file to ensure it's valid before uploading
//     const jsonData = await parseExcelFile(filePath);

//     const form = new FormData();
//     form.append('file', fs.createReadStream(filePath));
//     const response = await axios.post(`${API_BASE_URL}${apiEndpoint}`, form, {
//       headers: {
//         ...form.getHeaders(),
//         Authorization: `Bearer ${token}`,
//       },
//       timeout: 30000, // 30-second timeout for API request
//     });
//     console.log(`Successfully uploaded ${filePath} to ${apiEndpoint}:`, response.status, response.data);

//     // Ensure completed folder exists
//     if (!fs.existsSync(completedFolder)) {
//       fs.mkdirSync(completedFolder, { recursive: true });
//     }
//     // Move file to completed folder
//     const newPath = path.join(completedFolder, path.basename(filePath));
//     fs.renameSync(filePath, newPath);
//     console.log(`Moved ${filePath} to ${newPath}`);
//     return true;
//   } catch (error) {
//     console.error(`Error uploading ${filePath} to ${apiEndpoint}:`, {
//       status: error.response?.status,
//       data: error.response?.data,
//       message: error.message,
//       stack: error.stack,
//     });
//     // Move to failed folder
//     if (!fs.existsSync(failedFolder)) {
//       fs.mkdirSync(failedFolder, { recursive: true });
//     }
//     const failedPath = path.join(failedFolder, path.basename(filePath));
//     try {
//       fs.renameSync(filePath, failedPath);
//       console.log(`Moved ${filePath} to ${failedPath} due to upload failure`);
//     } catch (moveError) {
//       console.error(`Failed to move ${filePath} to failed folder:`, moveError.message);
//     }
//     throw error;
//   }
// }

// // Process Excel files
// async function processExcelFiles() {
//   if (isProcessing) {
//     console.log('Processing already in progress, skipping...');
//     return;
//   }
//   isProcessing = true;
//   try {
//     console.log('Starting Excel file processing...');
//     const token = process.env.BEARER_TOKEN;
//     if (!token) {
//       throw new Error('BEARER_TOKEN is not set in .env');
//     }
//     // console.log('Using Bearer token:', token.substring(0, 10) + '...');
//     const files = await readdir(uploadFolder);
//     const excelFiles = files.filter(file => file.endsWith('.xlsx') || file.endsWith('.xls'));
//     console.log('Found Excel files:', excelFiles);
//     if (excelFiles.length === 0) {
//       console.log('No Excel files found in uploads folder.');
//       return;
//     }

//     // Group files by API endpoint
//     const filesByEndpoint = {};
//     for (const file of excelFiles) {
//       const apiEndpoint = getApiEndpoint(file);
//       if (!apiEndpoint) {
//         console.warn(`No matching API for file: ${file}, skipping...`);
//         continue;
//       }
//       if (!filesByEndpoint[apiEndpoint]) {
//         filesByEndpoint[apiEndpoint] = [];
//       }
//       filesByEndpoint[apiEndpoint].push(file);
//     }
//     console.log('Files grouped by endpoint:', filesByEndpoint);

//     // Process up to 6 files per endpoint
//     for (const [apiEndpoint, files] of Object.entries(filesByEndpoint)) {
//       const filesToProcess = files.slice(0, 6); // Limit to 6 files
//       console.log(`Processing ${filesToProcess.length} files for ${apiEndpoint}:`, filesToProcess);

//       for (const file of filesToProcess) {
//         const filePath = path.join(uploadFolder, file);
//         console.log(`Processing file: ${file} for API: ${apiEndpoint}`);
//         try {
//           await uploadToApi(filePath, apiEndpoint, token);
//           console.log(`Completed processing of ${file}`);
//         } catch (error) {
//           console.error(`Failed to process ${file}, continuing to next file...`);
//           continue; // Continue to next file on error
//         }
//       }
//     }
//     console.log('Finished processing all Excel files.');
//   } catch (error) {
//     console.error('Error processing Excel files:', {
//       message: error.message,
//       stack: error.stack,
//     });
//   } finally {
//     isProcessing = false;
//   }
// }

// // Watch folder
// function watchFolder() {
//   console.log(`Watching folder: ${uploadFolder}`);
//   chokidar.watch(uploadFolder, {
//     ignoreInitial: false,
//     awaitWriteFinish: {
//       stabilityThreshold: 3000, // Wait 3 seconds to ensure file is fully written
//       pollInterval: 100,
//     },
//   }).on('add', (filePath) => {
//     if (filePath.endsWith('.xlsx') || filePath.endsWith('.xls')) {
//       console.log(`New file detected: ${path.basename(filePath)}`);
//       setTimeout(() => processExcelFiles(), 3000); // Increased delay to 3 seconds
//     }
//   });
// }

// // Start processor
// function startExcelProcessor() {
//   if (!fs.existsSync(uploadFolder)) {
//     fs.mkdirSync(uploadFolder, { recursive: true });
//   }
//   if (!fs.existsSync(completedFolder)) {
//     fs.mkdirSync(completedFolder, { recursive: true });
//   }
//   if (!fs.existsSync(failedFolder)) {
//     fs.mkdirSync(failedFolder, { recursive: true });
//   }
//   processExcelFiles();
//   watchFolder();
// }

// module.exports = { startExcelProcessor };







const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');
const axios = require('axios').create({
  httpsAgent: new (require('https').Agent)({
    rejectUnauthorized: false, // Bypass SSL verification for development
  }),
});
const FormData = require('form-data');
const { promisify } = require('util');
const chokidar = require('chokidar');
const dotenv = require('dotenv');
dotenv.config();

// Promisify fs functions
const readdir = promisify(fs.readdir);
const access = promisify(fs.access);
const stat = promisify(fs.stat);

// Directory to monitor
const uploadFolder = process.env.UPLOADFOLDER;
const completedFolder = process.env.COMPLETEDFOLDER;
const failedFolder = process.env.FAILEDFOLDER;

// API base URL
const API_BASE_URL = process.env.API_BASE_URL;

// API endpoint mapping
const apiMapping = {
  HEALTH: '/health_report',
  SUBCENTER: '/subcenter',
  PHC: '/phc_data',
  CHC_DH: '/facility_data',
  CBAC: '/Raw_p_cbac',
};

// Processing lock
let isProcessing = false;

// Parse Excel file
function parseExcelFile(filePath) {
  try {
    const workbook = XLSX.readFile(filePath);
    const sheetName = workbook.SheetNames[0];
    if (!sheetName) {
      throw new Error('No sheets found in Excel file');
    }
    const worksheet = workbook.Sheets[sheetName];
    const jsonData = XLSX.utils.sheet_to_json(worksheet);
    if (!jsonData || jsonData.length === 0) {
      throw new Error('Empty or invalid data in Excel file');
    }
    console.log(`Parsed data from ${filePath}:`, JSON.stringify(jsonData.slice(0, 2), null, 2)); // Log first 2 rows for debugging
    return jsonData;
  } catch (error) {
    console.error(`Error parsing Excel file ${filePath}:`, error.message);
    throw error;
  }
}

// Determine API endpoint based on folder name
function getApiEndpoint(folderName) {
  const upperFolderName = folderName.toUpperCase();
  if (upperFolderName.includes('HEALTH')) return apiMapping.HEALTH;
  if (upperFolderName.includes('SUBCENTER')) return apiMapping.SUBCENTER;
  if (upperFolderName.includes('PHC')) return apiMapping.PHC;
  if (upperFolderName.includes('CHC_DH')) return apiMapping.CHC_DH;
  if (upperFolderName.includes('CBAC')) return apiMapping.CBAC;
  return null;
}

// Upload data to API
async function uploadToApi(filePath, apiEndpoint, token) {
  try {
    // Verify file exists and is readable
    await access(filePath, fs.constants.R_OK);

    // Parse file to ensure it's valid before uploading
    const jsonData = await parseExcelFile(filePath);

    const form = new FormData();
    form.append('file', fs.createReadStream(filePath));
    const response = await axios.post(`${API_BASE_URL}${apiEndpoint}`, form, {
      headers: {
        ...form.getHeaders(),
        Authorization: `Bearer ${token}`,
      },
      timeout: 30000, // 30-second timeout for API request
    });
    console.log(`Successfully uploaded ${filePath} to ${apiEndpoint}:`, response.status, response.data);

    // Ensure completed folder exists
    if (!fs.existsSync(completedFolder)) {
      fs.mkdirSync(completedFolder, { recursive: true });
    }
    // Move file to completed folder with timestamp to avoid conflicts
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const newPath = path.join(completedFolder, `${path.basename(filePath, path.extname(filePath))}_${timestamp}${path.extname(filePath)}`);
    fs.renameSync(filePath, newPath);
    console.log(`Moved ${filePath} to ${newPath}`);
    return true;
  } catch (error) {
    console.error(`Error uploading ${filePath} to ${apiEndpoint}:`, {
      status: error.response?.status,
      data: error.response?.data,
      message: error.message,
      stack: error.stack,
    });
    // Move to failed folder with timestamp
    if (!fs.existsSync(failedFolder)) {
      fs.mkdirSync(failedFolder, { recursive: true });
    }
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const failedPath = path.join(failedFolder, `${path.basename(filePath, path.extname(filePath))}_${timestamp}${path.extname(filePath)}`);
    try {
      fs.renameSync(filePath, failedPath);
      console.log(`Moved ${filePath} to ${failedPath} due to upload failure`);
    } catch (moveError) {
      console.error(`Failed to move ${filePath} to failed folder:`, moveError.message);
    }
    throw error;
  }
}

// Recursively find Excel files in subfolders
async function findExcelFiles(folder) {
  const filesByEndpoint = {};
  try {
    const entries = await readdir(folder, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(folder, entry.name);
      if (entry.isDirectory()) {
        // Recursively process subfolders
        const subFilesByEndpoint = await findExcelFiles(fullPath);
        for (const [endpoint, files] of Object.entries(subFilesByEndpoint)) {
          if (!filesByEndpoint[endpoint]) {
            filesByEndpoint[endpoint] = [];
          }
          filesByEndpoint[endpoint].push(...files);
        }
      } else if (entry.isFile() && (entry.name.endsWith('.xlsx') || entry.name.endsWith('.xls'))) {
        // Get the parent folder name to determine the endpoint
        const parentFolder = path.basename(path.dirname(fullPath));
        const apiEndpoint = getApiEndpoint(parentFolder);
        if (apiEndpoint) {
          if (!filesByEndpoint[apiEndpoint]) {
            filesByEndpoint[apiEndpoint] = [];
          }
          filesByEndpoint[apiEndpoint].push(fullPath);
        } else {
          console.warn(`No matching API for file: ${fullPath}, skipping...`);
        }
      }
    }
  } catch (error) {
    console.error(`Error reading directory ${folder}:`, error.message);
  }
  return filesByEndpoint;
}

// Process Excel files
async function processExcelFiles() {
  if (isProcessing) {
    console.log('Processing already in progress, skipping...');
    return;
  }
  isProcessing = true;
  try {
    console.log('Starting Excel file processing...');
    const token = process.env.BEARER_TOKEN;
    if (!token) {
      throw new Error('BEARER_TOKEN is not set in .env');
    }
    // console.log('Using Bearer token:', token.substring(0, 10) + '...');

    // Find Excel files recursively
    const filesByEndpoint = await findExcelFiles(uploadFolder);
    console.log('Files grouped by endpoint:', filesByEndpoint);

    if (Object.keys(filesByEndpoint).length === 0) {
      console.log('No Excel files found in uploads folder or subfolders.');
      return;
    }

    // Process up to 6 files per endpoint
    for (const [apiEndpoint, files] of Object.entries(filesByEndpoint)) {
      const filesToProcess = files.slice(0, 6); // Limit to 6 files
      console.log(`Processing ${filesToProcess.length} files for ${apiEndpoint}:`, filesToProcess.map(f => path.basename(f)));

      for (const filePath of filesToProcess) {
        console.log(`Processing file: ${filePath} for API: ${apiEndpoint}`);
        try {
          await uploadToApi(filePath, apiEndpoint, token);
          console.log(`Completed processing of ${filePath}`);
        } catch (error) {
          console.error(`Failed to process ${filePath}, continuing to next file...`);
          continue; // Continue to next file on error
        }
      }
    }
    console.log('Finished processing all Excel files.');
  } catch (error) {
    console.error('Error processing Excel files:', {
      message: error.message,
      stack: error.stack,
    });
  } finally {
    isProcessing = false;
  }
}

// Watch folder
function watchFolder() {
  console.log(`Watching folder: ${uploadFolder}`);
  chokidar.watch(uploadFolder, {
    ignoreInitial: false,
    awaitWriteFinish: {
      stabilityThreshold: 3000, // Wait 3 seconds to ensure file is fully written
      pollInterval: 100,
    },
    depth: 10, // Watch up to 10 levels of subfolders
  }).on('add', (filePath) => {
    if (filePath.endsWith('.xlsx') || filePath.endsWith('.xls')) {
      console.log(`New file detected: ${path.basename(filePath)}`);
      setTimeout(() => processExcelFiles(), 3000); // Increased delay to 3 seconds
    }
  });
}

// Start processor
function startExcelProcessor() {
  if (!fs.existsSync(uploadFolder)) {
    fs.mkdirSync(uploadFolder, { recursive: true });
  }
  if (!fs.existsSync(completedFolder)) {
    fs.mkdirSync(completedFolder, { recursive: true });
  }
  if (!fs.existsSync(failedFolder)) {
    fs.mkdirSync(failedFolder, { recursive: true });
  }
  processExcelFiles();
  watchFolder();
}

module.exports = { startExcelProcessor };  
