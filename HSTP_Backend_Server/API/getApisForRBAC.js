const { databaseLogger, requestLogger, responseLogger } = require('../Controller/logger');
const executeQuery = require('../models/executeQuery');

exports.getUserRoles = (req, res) => {
    try {
        // if (!req.authenticated || !req.session.userData) {
        //     requestLogger.error('Unauthorized access denied to getUserRoles');
        //     responseLogger.error('Unauthorized access denied to getUserRoles');
        //     return res.status(401).json({ message: 'Unauthorized denied access to getUserRoles' });
        // }
        const sql =
            `SELECT 
        role_id, 
        role,
        status_id,  
        created_by, 
        DATE_FORMAT(created_time, '%Y-%m-%d %H:%i:%s') as created_time,
        updated_by, 
        DATE_FORMAT(updated_time, '%Y-%m-%d %H:%i:%s') as updated_time
            FROM role`;
        executeQuery(sql)
            .then((results) => {
                res.status(200).json({
                    status: true,
                    message: "Roles Data read success !!!",
                    results,
                });
            })
            .catch((error) => {
                console.log(`Error reading Database-- getUserRoles ${error}`, error);
                requestLogger.error(
                    `Error reading Database in -- getUserRoles :  ${error}`,
                    error
                );
                responseLogger.error(
                    `Error reading Database in -- getUserRoles :  ${error}`,
                    error
                );
                databaseLogger.error(
                    `Error reading Database in -- getUserRoles :  ${error}`,
                    error
                );
                res.status(400).json({
                    status: false,
                    //id: Date.now().toString(),
                    message: "Error reading from Database",
                    error: {
                        message: error.message,
                        stack: error.stack,
                    },
                });
            });
    } catch (error) {
        console.log(error);
        databaseLogger.error(`Internal Server Error: ${error}`, error);
        requestLogger.debug(`Internal Server Error : ${error}`, error);
        responseLogger.debug(`Internal Server Error status (500): ${error}`, error);
        // Internal server error
        res.status(500).json({
            status: false,
            //id: Date.now().toString(),
            message: "Internal Server Error !!!",
            error: {
                message: error.message,
                stack: error.stack,
            },
        });
    }
};

exports.getTasksData = (req, res) => {
    try {
        if (!req.authenticated || !req.session.userData) {
            requestLogger.error('Unauthorized access denied to getTasksData');
            responseLogger.error('Unauthorized access denied to getTasksData');
            return res.status(401).json({ message: 'Unauthorized denied access to getTasksData' });
        }
        const sql =
            `SELECT task_master_id, task_name FROM task_master`;
        executeQuery(sql)
            .then((results) => {
                res.status(200).json({
                    status: true,
                    message: "getTasksData Data read success !!!",
                    results,
                });
            })
            .catch((error) => {
                console.log(`Error reading Database-- getTasksData ${error}`, error);
                requestLogger.error(
                    `Error reading Database in -- getTasksData :  ${error}`,
                    error
                );
                responseLogger.error(
                    `Error reading Database in -- getTasksData :  ${error}`,
                    error
                );
                databaseLogger.error(
                    `Error reading Database in -- getTasksData :  ${error}`,
                    error
                );
                res.status(400).json({
                    status: false,
                    //id: Date.now().toString(),
                    message: "Error reading from Database",
                    error: {
                        message: error.message,
                        stack: error.stack,
                    },
                });
            });
    } catch (error) {
        console.log(error);
        databaseLogger.error(`Internal Server Error: ${error}`, error);
        requestLogger.debug(`Internal Server Error : ${error}`, error);
        responseLogger.debug(`Internal Server Error status (500): ${error}`, error);
        // Internal server error
        res.status(500).json({
            status: false,
            //id: Date.now().toString(),
            message: "Internal Server Error !!!",
            error: {
                message: error.message,
                stack: error.stack,
            },
        });
    }
};


exports.getSubtasksData = (req, res) => {
    try {
        if (!req.authenticated || !req.session.userData) {
            requestLogger.error('Unauthorized access denied to getSubtasksData');
            responseLogger.error('Unauthorized access denied to getSubtasksData');
            return res.status(401).json({ message: 'Unauthorized denied access to getSubtasksData' });
        }
        const taskMasterId = req.params.taskMasterId;

        // Check if taskMasterId is a valid number
        if (!/^\d+$/.test(taskMasterId)) {
            return res.status(400).json({ status: false, message: 'Invalid taskMasterId. It must be a number.' });
        }

        const query = `
          SELECT 
            sub_task_master_id,
            sub_task_name,
            task_master_id,
            task_path
          FROM sub_task_master
          WHERE task_master_id = ?
        `;
        executeQuery(query, [taskMasterId])
            .then((results) => {
                if (results.length === 0) {
                    return res.status(404).json({
                        status: false,
                        message: 'No subtasks found for the specified task.'
                    });
                }
                res.status(200).json({
                    status: true,
                    message: "Subtasks Data read success !!!",
                    results,
                });
            })
            .catch((error) => {
                console.log(`Error reading Database-- getSubtasksData ${error}`, error);
                requestLogger.error(
                    `Error reading Database in -- getSubtasksData :  ${error}`,
                    error
                );
                responseLogger.error(
                    `Error reading Database in -- getSubtasksData :  ${error}`,
                    error
                );
                databaseLogger.error(
                    `Error reading Database in -- getSubtasksData :  ${error}`,
                    error
                );
                res.status(400).json({
                    status: false,
                    //id: Date.now().toString(),
                    message: "Error reading from Database",
                    error: {
                        message: error.message,
                        stack: error.stack,
                    },
                });
            });
    } catch (error) {
        console.log(error);
        databaseLogger.error(`Internal Server Error: ${error}`, error);
        requestLogger.debug(`Internal Server Error : ${error}`, error);
        responseLogger.debug(`Internal Server Error status (500): ${error}`, error);
        // Internal server error
        res.status(500).json({
            status: false,
            //id: Date.now().toString(),
            message: "Internal Server Error !!!",
            error: {
                message: error.message,
                stack: error.stack,
            },
        });
    }
};

exports.getAllTaskSubtasksData = (req, res) => {
    try {
        if (!req.authenticated || !req.session.userData) {
            requestLogger.error('Unauthorized access denied to getAllTaskSubtasksData');
            responseLogger.error('Unauthorized access denied to getAllTaskSubtasksData');
            return res.status(401).json({ message: 'Unauthorized denied access to getAllTaskSubtasksData' });
        }
        const query = `
                        SELECT 
                        tm.task_master_id,
                        tm.task_name,
                        stm.sub_task_master_id,
                        stm.sub_task_name,
                        stm.task_path
                            FROM task_master tm
                                LEFT JOIN sub_task_master stm ON tm.task_master_id = stm.task_master_id
                                    ORDER BY tm.task_master_id
                    `;
        executeQuery(query)
            .then((results) => {
                if (results.length === 0) {
                    return res.status(404).json({
                        status: false,
                        message: 'No Tasks or subtasks found.'
                    });
                }

                const taskMap = new Map();

                results.forEach(row => {
                    const taskId = row.task_master_id;
                    if (!taskMap.has(taskId)) {
                        taskMap.set(taskId, {
                            task_master_id: taskId,
                            task_name: row.task_name,
                            subtasks: []
                        });
                    }

                    if (row.sub_task_master_id) {
                        taskMap.get(taskId).subtasks.push({
                            sub_task_master_id: row.sub_task_master_id,
                            sub_task_name: row.sub_task_name,
                            task_path: row.task_path,
                            sub_task_master: row.sub_task_master
                        });
                    }
                });

                res.status(200).json({
                    status: true,
                    message: "Tasks and Subtasks Data read success !!!",
                    results: Array.from(taskMap.values())
                });
            })
            .catch((error) => {
                console.log(`Error reading Database-- getAllTaskSubtasksData ${error}`, error);
                requestLogger.error(
                    `Error reading Database in -- getAllTaskSubtasksData :  ${error}`,
                    error
                );
                responseLogger.error(
                    `Error reading Database in -- getAllTaskSubtasksData :  ${error}`,
                    error
                );
                databaseLogger.error(
                    `Error reading Database in -- getAllTaskSubtasksData :  ${error}`,
                    error
                );
                res.status(400).json({
                    status: false,
                    //id: Date.now().toString(),
                    message: "Error reading from Database",
                    error: {
                        message: error.message,
                        stack: error.stack,
                    },
                });
            });
    } catch (error) {
        console.log(error);
        databaseLogger.error(`Internal Server Error: ${error}`, error);
        requestLogger.debug(`Internal Server Error : ${error}`, error);
        responseLogger.debug(`Internal Server Error status (500): ${error}`, error);
        // Internal server error
        res.status(500).json({
            status: false,
            //id: Date.now().toString(),
            message: "Internal Server Error !!!",
            error: {
                message: error.message,
                stack: error.stack,
            },
        });
    }
};

exports.getTaskSubtasksbyRoles = (req, res) => {
    try {
        if (!req.authenticated || !req.session.userData) {
            requestLogger.error('Unauthorized access denied to getTaskSubtasksbyRoles');
            responseLogger.error('Unauthorized access denied to getTaskSubtasksbyRoles');
            return res.status(401).json({ message: 'Unauthorized denied access to getTaskSubtasksbyRoles' });
        }
        const { role_id } = req.params;

        if (isNaN(role_id)) {
            return res.status(400).json({ message: 'Invalid role_id. Must be a number.' });
        }
        const query = `
                        SELECT 
                            r.role, pt.profiles_task_id, pt.task_master_id, tm.task_name, pt.status_id AS task_status,
                            pst.profiles_sub_tsks_id, pst.sub_task_master_id, stm.sub_task_name, stm.task_path,
                            pst.status_id AS subtask_status
                        FROM role r
                        LEFT JOIN profiles_task pt ON pt.role_id = r.role_id
                        LEFT JOIN task_master tm ON pt.task_master_id = tm.task_master_id
                        LEFT JOIN profiles_sub_tasks pst ON pst.profiles_task_id = pt.profiles_task_id AND pst.role_id = r.role_id
                        LEFT JOIN sub_task_master stm ON pst.sub_task_master_id = stm.sub_task_master_id
                        WHERE r.role_id = ?
                        ORDER BY pt.task_master_id, pst.sub_task_master_id;
                    `;
        executeQuery(query, [role_id])
            .then((results) => {
                if (results.length === 0) {
                    return res.status(404).json({
                        status: false,
                        message: 'No tasks or subtasks found for this role.'
                    });
                }

                const roleName = results[0].role;
                const taskMap = new Map();

                for (const row of results) {
                    const taskId = row.task_master_id;
                    if (taskId && !taskMap.has(taskId)) {
                        taskMap.set(taskId, {
                            task_master_id: taskId,
                            task_name: row.task_name,
                            status_id: row.task_status,
                            subtasks: [],
                        });
                    }

                    if (row.sub_task_master_id && taskMap.has(taskId)) {
                        taskMap.get(taskId).subtasks.push({
                            sub_task_master_id: row.sub_task_master_id,
                            sub_task_name: row.sub_task_name,
                            task_path: row.task_path,
                            status_id: row.subtask_status,
                        });
                    }
                }


                res.status(200).json({
                    status: true,
                    message: "Tasks and Subtasks Data read success !!!",
                    role_id: Number(role_id),
                    role_name: roleName,
                    tasks: Array.from(taskMap.values()),
                });
            })
            .catch((error) => {
                console.log(`Error reading Database-- getTaskSubtasksbyRoles ${error}`, error);
                requestLogger.error(
                    `Error reading Database in -- getTaskSubtasksbyRoles :  ${error}`,
                    error
                );
                responseLogger.error(
                    `Error reading Database in -- getTaskSubtasksbyRoles :  ${error}`,
                    error
                );
                databaseLogger.error(
                    `Error reading Database in -- getTaskSubtasksbyRoles :  ${error}`,
                    error
                );
                res.status(400).json({
                    status: false,
                    //id: Date.now().toString(),
                    message: "Error reading from Database",
                    error: {
                        message: error.message,
                        stack: error.stack,
                    },
                });
            });
    } catch (error) {
        console.log(error);
        databaseLogger.error(`Internal Server Error: ${error}`, error);
        requestLogger.debug(`Internal Server Error : ${error}`, error);
        responseLogger.debug(`Internal Server Error status (500): ${error}`, error);
        // Internal server error
        res.status(500).json({
            status: false,
            //id: Date.now().toString(),
            message: "Internal Server Error !!!",
            error: {
                message: error.message,
                stack: error.stack,
            },
        });
    }
};

exports.getUsersByGroupedRoles = async (req, res) => {
    try {
        if (!req.authenticated || !req.session.userData) {
            requestLogger.error('Unauthorized access denied to getUsersByGroupedRoles');
            responseLogger.error('Unauthorized access denied to getUsersByGroupedRoles');
            return res.status(401).json({ status: false, message: 'Unauthorized access to getUsersByGroupedRoles' });
        }

        const query = `
            SELECT 
                ur.role_id,
                r.role,
                ud.user_id,
                CONCAT_WS(' ', ud.name) AS name,
                ud.email
            FROM rbac_user_roles ur
            JOIN users_details ud ON ur.user_id = ud.user_id
            JOIN role r ON ur.role_id = r.role_id
            ORDER BY ur.role_id, ud.name
        `;

        const result = await executeQuery(query);

        const groupedByRole = result.reduce((acc, curr) => {
            const roleId = curr.role_id;
            if (!acc[roleId]) {
                acc[roleId] = {
                    role: curr.role,
                    users: [],
                };
            }
            acc[roleId].users.push({
                user_id: curr.user_id,
                name: curr.name,
                email: curr.email,
            });
            return acc;
        }, {});

        res.status(200).json({ status: true, data: groupedByRole });

    } catch (error) {
        databaseLogger.error(`Error in getUsersByGroupedRoles: ${error.message} ${error.stack}`, error);
        requestLogger.error(`Error in getUsersByGroupedRoles: ${error.message} ${error.stack}`, error);
        responseLogger.error(`Internal Server Error status (500): ${error.message} ${error.stack}`, error);
        res.status(500).json({
            status: false,
            message: 'Internal Server Error!',
            error: {
                message: error.message,
                stack: error.stack,
            },
        });
    }
};

exports.getUsersByRoleId = async (req, res) => {
    try {
        if (!req.authenticated || !req.session.userData) {
            requestLogger.error('Unauthorized access denied to getUsersByRoleId');
            responseLogger.error('Unauthorized access denied to getUsersByRoleId');
            return res.status(401).json({ status: false, message: 'Unauthorized access to getUsersByRoleId' });
        }

        const { role_id } = req.params;

        if (!role_id || isNaN(role_id)) {
            return res.status(400).json({ status: false, message: 'Valid role_id is required as a number.' });
        }

        // Check if role exists
        const roleCheck = await executeQuery(`SELECT role FROM role WHERE role_id = ?`, [role_id]);

        if (roleCheck.length === 0) {
            return res.status(404).json({ status: false, message: `No role found with role_id ${role_id}` });
        }

        const roleName = roleCheck[0].role;

        const users = await executeQuery(
            `SELECT 
                ud.user_id,
                CONCAT_WS(' ', ud.name ) AS name,
                ud.email
             FROM rbac_user_roles ur
             JOIN users_details ud ON ur.user_id = ud.user_id
             WHERE ur.role_id = ?`,
            [role_id]
        );
        
        res.status(200).json({
            status: true,
            role_id,
            role: roleName,
            users
        });

    } catch (error) {
        databaseLogger.error(`Error in getUsersByGroupedRoles: ${error.message} ${error.stack}`, error);
        requestLogger.error(`Error in getUsersByGroupedRoles: ${error.message} ${error.stack}`, error);
        responseLogger.error(`Internal Server Error status (500): ${error.message} ${error.stack}`, error);
        res.status(500).json({
            status: false,
            message: 'Internal Server Error',
            error: {
                message: error.message,
                stack: error.stack
            }
        });
    }
};
