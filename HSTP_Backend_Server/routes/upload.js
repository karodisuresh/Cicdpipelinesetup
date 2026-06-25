const express = require('express');
const router = express.Router();
const multer = require('multer');
const upload = multer({ dest: 'uploads/' });
const { validateToken } = require('../MiddleWare/authentication')


const Raw_p_cbac = require('../Insert_Api/Raw_p_cbac');
const Health_Report = require('../Insert_Api/health_report');
const User_Report_CHC_InsertFacilityData = require('../Insert_Api/User_Report_Chc_Dh');
const User_Report_Phc_InsertFacilityData = require('../Insert_Api/User_Report_Phc');
const User_Report_Subcenter_InsertFacilityData = require('../Insert_Api/User_Report_Subcenter');
const { PopulationInsert } = require('../Insert_Api/Population_data');
const Infrastructure = require('../Insert_Api/Infrastructure');
const Training_staff = require('../Insert_Api/Training_data');
const Available_staff = require('../Insert_Api/Avaliable_staff_data');
const nfhs = require('../Insert_Api/nfhs_report');
const cancer_screen = require('../Insert_Api/cancer_screening_report');
const  {nfhs_tobacco_alcohol } = require('../Insert_Api/nfhs_tobacco_alcohol');

// router.post('/upload/Raw_p_cbac',  upload.single('file'),  Raw_p_cbac);
// router.post('/upload/facility_data', upload.single('file'), User_Report_CHC_InsertFacilityData)
// router.post('/upload/health_report',  upload.single('file'), Health_Report)
// router.post('/upload/phc_data', upload.single('file'), User_Report_Phc_InsertFacilityData)
// router.post('/upload/subcenter', upload.single('file'), User_Report_Subcenter_InsertFacilityData)
// router.post('/upload/population',  upload.single('file'), PopulationInsert )
router.post('/upload/infrastructure', upload.single('file'), Infrastructure)
router.post('/upload/training_staff', upload.single('file'), Training_staff)
router.post('/upload/avaliable_staff', upload.single('file'), Available_staff);
router.post('/upload/nfhs', upload.single('file'), nfhs);
router.post('/upload/cancer_screening', upload.single('file'), cancer_screen);
router.post('/upload/nfhs_tobacco_alcohol', upload.single('file'), nfhs_tobacco_alcohol);

router.post('/upload/Raw_p_cbac', upload.single('file'), (req, res) => {
     /* 
     #swagger.tags = ['Upload']
     #swagger.description = 'Upload Raw CBAC Excel file'
     #swagger.consumes = ['multipart/form-data']
     #swagger.parameters['file'] = {
          in: 'formData',
         type: 'file',
         required: true,
          description: 'Excel file to upload'
    }
   */

     Raw_p_cbac(req, res);
});

router.post('/upload/facility_data', upload.single('file'), () => {

     /* 
     #swagger.tags = ['Upload']
     #swagger.description = 'Upload Raw CBAC Excel file'
     #swagger.consumes = ['multipart/form-data']
     #swagger.parameters['file'] = {
          in: 'formData',
         type: 'file',
         required: true,
          description: 'Excel file to upload'
    }
   */

     User_Report_CHC_InsertFacilityData(req, res)

})

router.post('/upload/health_report', upload.single('file'), () => {
     /* 
     #swagger.tags = ['Upload']
     #swagger.description = 'Upload Raw CBAC Excel file'
     #swagger.consumes = ['multipart/form-data']
     #swagger.parameters['file'] = {
          in: 'formData',
         type: 'file',
         required: true,
          description: 'Excel file to upload'
    }
   */
     Health_Report(req, res)
})

router.post('/upload/phc_data', upload.single('file'), () => {

     /* 
       #swagger.tags = ['Upload']
       #swagger.description = 'Upload Raw CBAC Excel file'
       #swagger.consumes = ['multipart/form-data']
       #swagger.parameters['file'] = {
            in: 'formData',
           type: 'file',
           required: true,
            description: 'Excel file to upload'
      }
     */

     User_Report_Phc_InsertFacilityData(req, res)
})


router.post('/upload/subcenter', upload.single('file'), () => {
     /* 
       #swagger.tags = ['Upload']
       #swagger.description = 'Upload Raw CBAC Excel file'
       #swagger.consumes = ['multipart/form-data']
       #swagger.parameters['file'] = {
            in: 'formData',
           type: 'file',
           required: true,
            description: 'Excel file to upload'
      }
     */

     User_Report_Subcenter_InsertFacilityData(req, res)
})

router.post('/upload/population', upload.single('file'), () => {

     /* 
     #swagger.tags = ['Upload']
     #swagger.description = 'Upload Raw CBAC Excel file'
     #swagger.consumes = ['multipart/form-data']
     #swagger.parameters['file'] = {
          in: 'formData',
         type: 'file',
         required: true,
         description: 'Excel file to upload'
    }
    */
     PopulationInsert(req, res)
})


router.post('/upload/infrastructure', upload.single('file'), () => {

     /* 
     #swagger.tags = ['Upload']
     #swagger.description = 'Upload Raw CBAC Excel file'
     #swagger.consumes = ['multipart/form-data']
     #swagger.parameters['file'] = {
          in: 'formData',
         type: 'file',
         required: true,
         description: 'Excel file to upload'
    }
    */
     Infrastructure(req, res)
})

router.post('/upload/training_staff', upload.single('file'), () => {

     /* 
     #swagger.tags = ['Upload']
     #swagger.description = 'Upload Raw CBAC Excel file'
     #swagger.consumes = ['multipart/form-data']
     #swagger.parameters['file'] = {
          in: 'formData',
         type: 'file',
         required: true,
         description: 'Excel file to upload'
    }
    */
     Training_staff(req, res)
})





module.exports = router;