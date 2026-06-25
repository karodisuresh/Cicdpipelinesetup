const { databaseLogger, requestLogger, responseLogger } = require('../Controller/logger');
const executeQuery = require('../models/executeQuery');
const validatePassword = require('../functions/validatePassword')
const validateEmail = require('../functions/validateEmail')
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('../models/database')
const { validateToken, createToken } = require('../MiddleWare/authentication')
const moment = require('moment')
const invalidateSessionsByUserId = require('../functions/invalidateSessionByUserData')

exports.login = (req, res) => {
  try {
    if (req.session.userData) {
      req.session.userData = null;
      // if (req.session.userData.email === req.body.email) {
      //     return res.status(200).json({
      //         status: true,
      //         message: "User is already logged in.",
      //         data: {
      //             user: req.session.userData
      //         }
      //     });
      // }
    }
    if (req.body.email && req.body.password) {
      const { email, password } = req.body;
      const isValidEmail = validateEmail(email);
      const isValidPwd = validatePassword(password);
      if (isValidEmail && isValidPwd) {
        const sql = 'SELECT user_id FROM users_details where email=?';
        const values = [email];
        executeQuery(sql, values)
          .then((results) => {
            if (results.length == 0) {
              requestLogger.debug(`Login failed - User not found: ${email}`, email);
              responseLogger.debug(`Login failed - User not found: ${email}`, email)
              databaseLogger.debug(`Login failed - User not found: ${email}`, email)
              // Email No Not Found Response
              res.status(404).json({
                status: false,
                message: "Invalid Credentials !!!",
                data: {
                  email: req.body.email,
                },
              });
            } else {
              const sql2 = 'SELECT password FROM users_details where user_id=?';
              const values2 = [results[0].user_id];
              executeQuery(sql2, values2)
                .then(async (passresults) => {
                  if (passresults.length > 0 && passresults[0].password != null) {
                    if (await bcrypt.compare(req.body.password, passresults[0].password)) {
                      const sql3 = `SELECT profiles_task_id, task_master.task_master_id, task_name, profiles_task.status_id
                                            FROM task_master
                                            INNER JOIN profiles_task ON profiles_task.task_master_id = task_master.task_master_id
                                            INNER JOIN rbac_user_roles ur ON ur.role_id = profiles_task.role_id
                                            WHERE ur.user_id = ? AND profiles_task.status_id = 1`;
                      const values3 = [results[0].user_id];
                      const results2 = await executeQuery(sql3, values3);
                      console.log("---------", results2[0].task_name);

                      if (results2.length > 0) {
                        const combinedTaskData = [];
                        for (const task of results2) {
                          const sql4 = `SELECT task_path, profiles_sub_tsks_id, sub_task_master.sub_task_master_id, task_master_id, sub_task_name, profiles_sub_tasks.status_id
                                                    FROM sub_task_master
                                                    INNER JOIN profiles_sub_tasks ON profiles_sub_tasks.sub_task_master_id = sub_task_master.sub_task_master_id
                                                    WHERE profiles_sub_tasks.profiles_task_id = ? AND profiles_sub_tasks.status_id = 1`;
                          const values4 = [task.profiles_task_id];
                          const results3 = await executeQuery(sql4, values4)
                          // console.log(results3);
                          combinedTaskData.push({
                            profiles_task_id: task.profiles_task_id,
                            task_name: task.task_name,
                            subtasks: results3,
                          });
                        }
                        // Get state information for all task_name values
                        const taskNames = combinedTaskData.map(task => task.task_name);
                        const placeholders = taskNames.map(() => '?').join(',');
                        const sql5 = `SELECT state_name, state_id FROM states WHERE state_name IN (${placeholders})`;
                        const values5 = taskNames;
                        const results4 = await executeQuery(sql5, values5);

                        // Check if any states were found
                        if (!results4.length) {
                          requestLogger.debug(`Login failed - No states found for task_names: ${taskNames.join(', ')}`);
                          responseLogger.debug(`Login failed - No states found for task_names: ${taskNames.join(', ')}`);
                          databaseLogger.debug(`Login failed - No states found for task_names: ${taskNames.join(', ')}`);
                          return res.status(400).json({
                            status: false,
                            message: "No states found for the given tasks",
                            data: { task_names: taskNames },
                          });
                        }

                        // Get all districts for the matched states
                        const stateIds = results4.map(state => state.state_id);
                        const statePlaceholders = stateIds.map(() => '?').join(',');
                        const sql6 = `SELECT district_id, district_name, state_id FROM districts WHERE state_id IN (${statePlaceholders})`;
                        const values6 = stateIds;
                        const districts = await executeQuery(sql6, values6);

                        // Check if districts exist
                        if (!districts.length) {
                          requestLogger.debug(`Login failed - No districts found for state_ids: ${stateIds.join(', ')}`);
                          responseLogger.debug(`Login failed - No districts found for state_ids: ${stateIds.join(', ')}`);
                          databaseLogger.debug(`Login failed - No districts found for state_ids: ${stateIds.join(', ')}`);
                          return res.status(400).json({
                            status: false,
                            message: "No districts found for the states",
                            data: { state_ids: stateIds },
                          });
                        }

                        // Match district_name with sub_task_name (case-insensitive)
                        let matchedDistricts = [];
                        for (const task of combinedTaskData) {
                          for (const subtask of task.subtasks) {
                            const matched = districts.find(
                              (district) => district.district_name.toUpperCase() === subtask.sub_task_name.toUpperCase()
                            );
                            if (matched && !matchedDistricts.some(d => d.district_id === matched.district_id)) {
                              matchedDistricts.push({
                                district_id: matched.district_id,
                                district_name: matched.district_name,
                                state_id: matched.state_id,
                              });
                            }
                          }
                        }

                        // Check Dashboard Access
                        const requestedDashboard = req.body.dashboard;
                        if (requestedDashboard) {
                          const hasDashboardAccess = combinedTaskData.some(
                            task => task.task_name === requestedDashboard
                          );
                          if (!hasDashboardAccess) {
                            requestLogger.debug(`Login failed - User lacks access to dashboard: ${requestedDashboard}, Email: ${email}`);
                            responseLogger.debug(`Login failed - User lacks access to dashboard: ${requestedDashboard}, Email: ${email}`);
                            databaseLogger.debug(`Login failed - User lacks access to dashboard: ${requestedDashboard}, Email: ${email}`);
                            return res.status(403).json({
                              status: false,
                              message: `Access Denied: User does not have access.`,
                              data: {
                                dashboard: requestedDashboard,
                                accessGranted: false
                              }
                            });
                          }
                        }
                        // userData
                        const user = {
                          email: email,
                          id: results[0].user_id.toString(),
                          taskData: combinedTaskData
                        }
                        //Invalidate sessions for that user
                        await invalidateSessionsByUserId(user.id);
                        // Create new tokens and save in Redis
                        const { accessToken, refreshToken } = await createToken(user);

                        // Set cookies
                        res.cookie("hstp-access-token", accessToken, {
                          maxAge: 24 * 60 * 60 * 1000,
                          httpOnly: true,
                          sameSite: "None",
                          secure: true
                        });
                        res.cookie("hstp-refresh-token", refreshToken, {
                          maxAge: 7 * 24 * 60 * 60 * 1000,
                          httpOnly: true,
                          sameSite: "None",
                          secure: true
                        });

                        // Structure the state and district data
                        const stateData = results4.map(state => ({
                          state_id: state.state_id,
                          state_name: state.state_name,
                          districts: matchedDistricts
                            .filter(district => district.state_id === state.state_id)
                            .map(district => ({
                              district_id: district.district_id,
                              district_name: district.district_name,
                            })),
                        }));

                        const uniqueStatesCount = stateData.length;

                        let level;
                        if (uniqueStatesCount > 1) {
                          level = "national";
                        } else if (matchedDistricts.length > 1) {
                          level = "state";
                        } else {
                          level = "district";
                        }

                        // Store user data in the session
                        req.session.userData = user;
                        //User Logged Successfully Response
                        res.status(200).json({
                          status: true,
                          user_id: results[0].user_id.toString(),
                          token: accessToken,
                          message: "Logged In Successfully",
                          data: {
                            email: req.body.email,
                            taskstatus: true,
                            level: level,
                            state: stateData,
                            combinedTaskData,
                          },
                        });
                      } else {
                        responseLogger.debug(' User role not assigned !!! : ', email)
                        res.status(400).json({
                          status: false,
                          message: "User Role Not Assigned",
                          data: {
                            taskstatus: false,
                          },
                        });
                      }
                    } else {
                      console.log("Password Not Matched/Present Database")
                      requestLogger.debug(`Login failed - Password Not Matched/Present Database:`);
                      responseLogger.debug(`Login failed - Password Not Matched/Present Database:`)
                      databaseLogger.debug(`Login failed - Password Not Matched/Present Database:`)
                      res.status(400).json({
                        status: false,
                        //id: Date.now().toString(),
                        message: "Password Not Matched/Present Database"
                      })
                    }
                  } else {
                    console.log("Password Not Matched/Present Database")
                    requestLogger.debug(`Login failed - Password Not Matched/Present Database:`);
                    responseLogger.debug(`Login failed - Password Not Matched/Present Database:`)
                    databaseLogger.debug(`Login failed - Password Not Matched/Present Database:`)
                    res.status(400).json({
                      status: false,
                      //id: Date.now().toString(),
                      message: "Password Not Matched/Present Database"
                    })
                  }
                })
                .catch((error) => {
                  console.log(`Error reading Password from Database : ${error}`, error)
                  requestLogger.error(`Error logging in Error reading Password from Database : ${error}`, error);
                  responseLogger.error(`Error logging in Error reading Password from Database : ${error}`, error)
                  databaseLogger.error(`Error logging in Error reading Password from Database : ${error}`, error)
                  res.status(400).json({
                    status: false,
                    //id: Date.now().toString(),
                    message: "Error reading Password from Database",
                    error: {
                      message: error.message,
                      stack: error.stack
                    }
                  })
                })
            }
          })
          .catch((error) => {
            console.log(`Error reading Database-- Login User ${error}`, error)
            requestLogger.error(`Error logging in -- Login User :  ${error}`, error)
            responseLogger.error(`Error logging in -- Login User :  ${error}`, error)
            databaseLogger.error(`Error logging in -- Login User :  ${error}`, error)
            res.status(400).json({
              status: false,
              //id: Date.now().toString(),
              message: "Error reading from Database",
              error: {
                message: error.message,
                stack: error.stack
              },
              data: {
                email: email
              }
            })
          })
      } else {
        requestLogger.debug('Login Failed -- Email & Password Not Valid ');
        res.status(400).json({
          status: false,
          //id: Date.now().toString(),
          message: "Please Enter Valid Email && Password !!!",
          data: {
            email: req.body.email
          }
        })
      }
    } else {
      requestLogger.debug(`Login failed - Data Not Received: `);
      res.status(404).json({
        status: false,
        //id: Date.now().toString(),
        message: "Data Not Received !!! Please send data of all fields !!!"
      })
    }
  } catch (error) {
    console.log(error);
    databaseLogger.error(`Internal Server Error: ${error}`, error);
    requestLogger.debug(`Internal Server Error : ${error}`, error);
    responseLogger.debug(`Internal Server Error status (500): ${error}`, error);
    // Internal server error
    res.status(500).json({
      status: false,
      //id: Date.now().toString(),
      message: "Internal Server Error !!!", error,
      error: {
        message: error.message,
        stack: error.stack
      }
    });
  }
}