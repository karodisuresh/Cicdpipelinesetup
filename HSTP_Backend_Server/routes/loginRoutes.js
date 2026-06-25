const express = require('express');
const router = express.Router();
const upload = require('multer')();
const signup= require('../API/SignUp');
const login= require('../API/login');
const logout= require('../API/logout');
const {validateToken } = require('../MiddleWare/authentication')
const adminUserLogin = require('../API/adminLoginUser');
const getApisForRBAC = require('../API/getApisForRBAC');
const postApisForRBAC = require('../API/postApisForRBAC');
const email = require('../email_api/sendEmail')
const userdata = require('../API/userData');

router.post('/signUp', upload.any(), signup.signUp);
router.post('/login', upload.any(), login.login);
router.post('/adminUserLogin', upload.any(), adminUserLogin.adminLoginUser);

router.get('/logout',  logout.logout);

router.get('/getUserRoles', getApisForRBAC.getUserRoles);
router.get('/getTasksData', validateToken, getApisForRBAC.getTasksData);
router.get('/getSubtasksData/:taskMasterId', validateToken, getApisForRBAC.getSubtasksData);
router.get('/getAllTaskSubtasksData', validateToken, getApisForRBAC.getAllTaskSubtasksData);
router.get('/getTaskSubtasksbyRoles/:role_id', validateToken, getApisForRBAC.getTaskSubtasksbyRoles);
router.get('/getUsersByGroupedRoles', validateToken, getApisForRBAC.getUsersByGroupedRoles);
router.get('/getUsersByRoleId/:role_id', validateToken, getApisForRBAC.getUsersByRoleId);

router.post('/AssignTaskandSubTasktoRole', upload.any(), validateToken, postApisForRBAC.AssignTaskandSubTasktoRole);
router.post('/insertOrUpdateRole', upload.any(), validateToken, postApisForRBAC.insertOrUpdateRole);
router.post('/assignUserRole', upload.any(), validateToken, postApisForRBAC.assignUserRole);
router.post('/addTaskToMaster', upload.any(), validateToken, postApisForRBAC.addTaskToMaster);
router.post('/addMultipleSubTasks', upload.any(), validateToken, postApisForRBAC.addMultipleSubTasks);
router.post('/mail/sendMail', upload.single('file'), validateToken, email.send_email);
router.get('/userdata', validateToken, userdata.userData);

module.exports = router;
