const { databaseLogger, requestLogger, responseLogger } = require('../Controller/logger');
const executeQuery = require('../models/executeQuery');

exports.AssignTaskandSubTasktoRole = async (req, res) => {
    try {
        if (!req.authenticated || !req.session.userData) {
            requestLogger.error('Unauthorized access denied to AssignTaskandSubTasktoRole');
            responseLogger.error('Unauthorized access denied to AssignTaskandSubTasktoRole');
            return res.status(401).json({ status: false, message: 'Unauthorized denied access to AssignTaskandSubTasktoRole' });
        }
        const { role, id: updated_by } = req.session.userData;
        if (!role || !['Admin', 'superAdmin', 'admin'].includes(role)) {
            requestLogger.error(`Role access denied. Role found: ${req.session.userData?.role}`);
            responseLogger.error('Unauthorized access denied to AssignTaskandSubTasktoRole');
            return res.status(401).json({ status: false, message: 'Please use either Admin or SuperAdmin role and login through Admin login page.' });
        }
        const { role_id, tasks } = req.body;
        console.log(req.session.userData.role);

        // const updated_by = req.session.userData.id;

        if (!role_id || !Array.isArray(tasks)) {
            requestLogger.warn('Validation failed: role_id or tasks not provided properly.');
            return res.status(400).json({ status: false, message: 'role_id and tasks array are required' });
        }
        requestLogger.info(`Initiating task/subtask assignment for role_id: ${role_id} by user_id: ${updated_by}`);
        try {
            // Process tasks
            for (const task of tasks) {
                const { task_master_id, status_id, subtasks = [] } = task;
                requestLogger.info(`Processing task_master_id: ${task_master_id}, status_id: ${status_id}`);

                // Check if task mapping exists
                const existingTasks = await executeQuery(
                    `SELECT profiles_task_id, status_id FROM profiles_task WHERE role_id = ? AND task_master_id = ?`,
                    [role_id, task_master_id]
                );

                let profiles_task_id;

                if (existingTasks.length > 0) {
                    const existingTask = existingTasks[0];
                    profiles_task_id = existingTask.profiles_task_id;

                    // Update task status if different
                    if (existingTask.status_id !== status_id) {
                        await executeQuery(
                            `UPDATE profiles_task SET status_id = ?, updated_by = ?, updated_time = NOW() WHERE profiles_task_id = ?`,
                            [status_id, updated_by, profiles_task_id]
                        );
                        databaseLogger.info(`Updated task (ID: ${profiles_task_id}) with new status_id: ${status_id}`);
                    } else {
                        databaseLogger.info(`Task (ID: ${profiles_task_id}) already has status_id: ${status_id}, status unchanged.`);
                    }
                } else {
                    const insertResult = await executeQuery(
                        `INSERT INTO profiles_task (role_id, task_master_id, status_id, created_by, created_time, updated_by, updated_time)
                     VALUES (?, ?, ?, ?, NOW(), ?, NOW())`,
                        [role_id, task_master_id, status_id, updated_by, updated_by]
                    );
                    profiles_task_id = insertResult.insertId;
                    databaseLogger.info(`Inserted new task with profiles_task_id: ${profiles_task_id}`);
                }

                // Process subtasks for current task
                for (const subtask of subtasks) {
                    const { sub_task_master_id, status_id: sub_status_id } = subtask;
                    requestLogger.info(`Processing subtask_master_id: ${sub_task_master_id}, status_id: ${sub_status_id}`);

                    const existingSubtasks = await executeQuery(
                        `SELECT profiles_sub_tsks_id, status_id FROM profiles_sub_tasks 
                     WHERE role_id = ? AND sub_task_master_id = ? AND profiles_task_id = ?`,
                        [role_id, sub_task_master_id, profiles_task_id]
                    );

                    if (existingSubtasks.length > 0) {
                        const existingSubtask = existingSubtasks[0];

                        if (existingSubtask.status_id !== sub_status_id) {
                            await executeQuery(
                                `UPDATE profiles_sub_tasks SET status_id = ?, updated_by = ?, updated_time = NOW() 
                             WHERE profiles_sub_tsks_id = ?`,
                                [sub_status_id, updated_by, existingSubtask.profiles_sub_tsks_id]
                            );
                            databaseLogger.info(`Updated subtask (ID: ${existingSubtask.profiles_sub_tsks_id}) with new status_id: ${sub_status_id}`);
                        } else {
                            databaseLogger.info(`Subtask (ID: ${existingSubtask.profiles_sub_tsks_id}) already has status_id: ${sub_status_id}, status unchanged.`);
                        }
                    } else {
                        await executeQuery(
                            `INSERT INTO profiles_sub_tasks 
                         (profiles_task_id, role_id, sub_task_master_id, status_id, created_by, created_time, updated_by, updated_time)
                         VALUES (?, ?, ?, ?, ?, NOW(), ?, NOW())`,
                            [profiles_task_id, role_id, sub_task_master_id, sub_status_id, updated_by, updated_by]
                        );
                        databaseLogger.info(`Inserted new subtask for profiles_task_id: ${profiles_task_id}`);
                    }
                }
            }
            responseLogger.info(`Tasks and subtasks assigned/updated successfully for role_id: ${role_id}, updated by : ${updated_by}`);
            res.status(200).json({ status: true, message: 'Tasks and subtasks mapped/updated successfully.' });
        } catch (error) {
            console.error('Error assigning tasks/subtasks:', error, error.stack);
            databaseLogger.error(`Internal Server Error: ${error}`, error);
            requestLogger.debug(`Internal Server Error : ${error}`, error);
            responseLogger.debug(`Internal Server Error status (500): ${error}`, error);
            res.status(500).json({ status: false, message: 'Something went wrong', error: error.message });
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
            message: "Internal Server Error !!!",
            error: {
                message: error.message,
                stack: error.stack,
            },
        });
    }
};


exports.insertOrUpdateRole = async (req, res) => {
    try {
        if (!req.authenticated || !req.session.userData) {
            requestLogger.error('Unauthorized access to insertOrUpdateRole');
            return res.status(401).json({ status: false, message: 'Unauthorized access denied.' });
        }
        if (!req.session.userData.role || !['Admin', 'superAdmin', 'admin'].includes(req.session.userData.role)) {
            requestLogger.error(`Role access denied. Role found: ${req.session.userData?.role}`);
            responseLogger.error('Unauthorized access denied to AssignTaskandSubTasktoRole');
            return res.status(401).json({ status: false, message: 'Please use either Admin or SuperAdmin role and login through Admin login page.' });
        }
        const { role, status_id } = req.body;
        const user_id = req.session.userData.id;

        // Validate presence of fields
        if (!role || !status_id) {
            requestLogger.warn('Missing or invalid role/status_id in request');
            return res.status(400).json({ status: false, message: 'Both role and status_id are required.' });
        }

        // Validate status_id to be only 1 or 0
        if (![0, 1].includes(Number(status_id))) {
            requestLogger.warn(`Invalid status_id: ${status_id} — Must be 0 or 1`);
            return res.status(400).json({
                status: false,
                message: 'Invalid status_id. Only 1 (active) or 0 (inactive) are allowed.',
            });
        }

        // Validate camelCase and no spaces
        const camelCaseRegex = /^[A-Za-z]+([A-Z][a-z0-9]*)*$/;
        if (!camelCaseRegex.test(role)) {
            requestLogger.warn(`Invalid role format received: ${role}`);
            return res.status(400).json({
                status: false,
                message: 'Invalid role format. Role must be in camelCase and cannot contain spaces.',
            });
        }

        // Prevent modification of the Admin role
        if (role === 'Admin') {
            requestLogger.warn(`Attempted modification of protected role: Admin by user_id: ${user_id}`);
            return res.status(403).json({
                status: false,
                message: 'Modifying the Admin role is not allowed.',
            });
        }

        requestLogger.info(`Checking for existing role: ${role}`);

        // Check if role already exists
        const existingRole = await executeQuery(
            `SELECT role_id, status_id FROM role WHERE role = ?`,
            [role]
        );

        if (existingRole.length > 0) {
            const { role_id, status_id: existingStatus } = existingRole[0];
            // Prevent update if it's Admin role_id = 1
            if (role_id === 1) {
                requestLogger.warn(`Attempted update on Admin role_id = 1 by user_id: ${user_id}`);
                return res.status(403).json({
                    status: false,
                    message: 'Modifying the Admin role is not allowed.',
                });
            }
            if (existingStatus !== status_id) {
                await executeQuery(
                    `UPDATE role SET status_id = ?, updated_by = ?, updated_time = NOW() WHERE role_id = ?`,
                    [status_id, user_id, role_id]
                );
                databaseLogger.info(`Role '${role}' status updated to ${status_id} by user ${user_id}`);
                return res.status(200).json({
                    status: true,
                    message: `Role '${role}' already exists. Status updated successfully.`,
                });
            } else {
                responseLogger.info(`Role '${role}' already exists with same status. No update needed.`);
                return res.status(200).json({
                    status: true,
                    message: `Role '${role}' already exists with the same status. No changes made.`,
                });
            }
        }

        // Insert new role
        const result = await executeQuery(
            `INSERT INTO role (role, status_id, created_by, created_time, updated_by, updated_time)
             VALUES (?, ?, ?, NOW(), ?, NOW())`,
            [role, status_id, user_id, user_id]
        );

        databaseLogger.info(`New role '${role}' with role_id ${result.insertId} inserted by user ${user_id}`);
        return res.status(201).json({ status: true, message: `Role '${role}' inserted successfully with role_id ${result.insertId}.` });

    } catch (error) {
        databaseLogger.error(`Error in insertOrUpdateRole: ${error.message} - ${error.stack}`, error);
        responseLogger.error(`Response error insertOrUpdateRole: ${error.message} - ${error.stack}`, error);
        return res.status(500).json({
            status: false,
            message: 'Internal Server Error !!!',
            error: {
                message: error.message,
                stack: error.stack,
            },
        });
    }
};

exports.assignUserRole = async (req, res) => {
    try {
        if (!req.authenticated || !req.session.userData) {
            requestLogger.error('Unauthorized access denied to assignUserRole');
            responseLogger.error('Unauthorized access denied to assignUserRole');
            return res.status(401).json({ status: false, message: 'Unauthorized access' });
        }
        if (!req.session.userData.role || !['Admin', 'SuperAdmin', 'superAdmin', 'admin'].includes(req.session.userData.role)) {
            requestLogger.error(`Role access denied. Role found: ${req.session.userData?.role}`);
            responseLogger.error('Unauthorized access denied to AssignTaskandSubTasktoRole');
            return res.status(401).json({ status: false, message: 'Please use either Admin or SuperAdmin role and login through Admin login page.' });
        }
        const { user_id, role_id } = req.body;
        const updated_by = req.session.userData.id;

        // Basic validation
        if (!user_id || !role_id) {
            requestLogger.warn('Missing user_id or role_id in assignUserRole request');
            return res.status(400).json({ status: false, message: 'Both user_id and role_id are required.' });
        }
        console.log(user_id);

        // Validate that user_id and role_id are numbers
        if (isNaN(user_id) || isNaN(role_id)) {
            requestLogger.warn(`Invalid data types: user_id (${user_id}) or role_id (${role_id}) are not numbers`);
            return res.status(400).json({ status: false, message: 'Both user_id and role_id must be numbers.' });
        }

        const userIdNum = Number(user_id);
        const roleIdNum = Number(role_id);

        if (userIdNum === Number(updated_by)) {
            requestLogger.warn(`User ${updated_by} attempted to assign their own role_id ${roleIdNum}`);
            return res.status(400).json({ status: false, message: 'You cannot assign your own role.' });
        }

        // Prevent assigning role_id = 1 (Admin) unless SuperAdmin
        if (roleIdNum === 1 && req.session.userData.role !== 'Admin') {
            requestLogger.warn(`User ${updated_by} attempted to assign protected role_id=1`);
            return res.status(403).json({ status: false, message: 'You are not allowed to assign the Admin role.' });
        }

        // Check if user_id exists
        const userCheck = await executeQuery(
            `SELECT user_id FROM users_details WHERE user_id = ?`,
            [userIdNum]
        );

        if (userCheck.length === 0) {
            requestLogger.warn(`Invalid user_id ${userIdNum} not found in users_details`);
            return res.status(404).json({ status: false, message: `User ID ${userIdNum} does not exist.` });
        }

        // Check if role_id exists
        const roleCheck = await executeQuery(
            `SELECT role_id FROM role WHERE role_id = ?`,
            [roleIdNum]
        );

        if (roleCheck.length === 0) {
            requestLogger.warn(`Invalid role_id ${roleIdNum} not found in role table`);
            return res.status(404).json({ status: false, message: `Role ID ${roleIdNum} does not exist.` });
        }

        // Check if user_id already has a role mapping
        const existingMapping = await executeQuery(
            `SELECT rbac_user_roles_id FROM rbac_user_roles WHERE user_id = ?`,
            [userIdNum]
        );

        if (existingMapping.length > 0) {
            // Update role mapping
            await executeQuery(
                `UPDATE rbac_user_roles SET role_id = ? WHERE rbac_user_roles_id = ?`,
                [roleIdNum, existingMapping[0].rbac_user_roles_id]
            );
            requestLogger.info(`Updated role_id for user_id ${userIdNum} to ${roleIdNum} , updated by : ${updated_by}`);
            return res.status(200).json({ status: true, message: 'User role updated successfully.' });
        } else {
            // Insert new role mapping
            await executeQuery(
                `INSERT INTO rbac_user_roles (user_id, role_id)
                 VALUES (?, ?)`,
                [userIdNum, roleIdNum]
            );
            requestLogger.info(`Inserted new user-role mapping: user_id ${userIdNum}, role_id ${roleIdNum} , updated by : ${updated_by}`);
            return res.status(201).json({ status: true, message: 'User role assigned successfully.' });
        }
    } catch (error) {
        console.error('Error in assignUserRole:', error);
        databaseLogger.error(`Error in assignUserRole: ${error.message} - ${error.stack}`);
        responseLogger.error(`500 Internal Server Error: ${error.message} - ${error.stack}`);
        return res.status(500).json({
            status: false,
            message: 'Internal Server Error!',
            error: {
                message: error.message,
                stack: error.stack,
            },
        });
    }
};

exports.addTaskToMaster = async (req, res) => {
    try {
        if (!req.authenticated || !req.session.userData) {
            requestLogger.error('Unauthorized access denied to assignUserRole');
            responseLogger.error('Unauthorized access denied to assignUserRole');
            return res.status(401).json({ status: false, message: 'Unauthorized access' });
        }
        if (!req.session.userData.role || !['Admin', 'SuperAdmin', 'superAdmin', 'admin'].includes(req.session.userData.role)) {
            requestLogger.error(`Role access denied. Role found: ${req.session.userData?.role}`);
            responseLogger.error('Unauthorized access denied to AssignTaskandSubTasktoRole');
            return res.status(401).json({ status: false, message: 'Please use either Admin or SuperAdmin role and login through Admin login page.' });
        }
        const { task_name } = req.body;
        const updated_by = req.session.userData.id;

        requestLogger.info(`Incoming request to addTaskToMaster: task_name = ${task_name}`);

        // Validate presence
        if (!task_name || typeof task_name !== 'string') {
            requestLogger.warn('Validation failed: task_name missing or not a string');
            return res.status(400).json({
                status: false,
                message: 'task_name is required and should be a string.'
            });
        }

        // Validate format: ALL CAPS, alphanumeric and dashes only
        const taskNameRegex = /^[A-Z0-9\-]+$/;
        if (!taskNameRegex.test(task_name)) {
            requestLogger.warn(`Validation failed: task_name = ${task_name} is not in valid format`);
            return res.status(400).json({
                status: false,
                message: 'task_name must be in ALL CAPS and can only contain alphanumeric characters and dashes (-).'
            });
        }

        // Check if task already exists
        const existing = await executeQuery(
            `SELECT task_master_id FROM task_master WHERE task_name = ?`,
            [task_name]
        );

        if (existing.length > 0) {
            responseLogger.info(`Task already exists: ${task_name}, created by : ${updated_by}`);
            return res.status(409).json({ status: false, message: 'Task already exists.' });
        }

        // Insert task
        await executeQuery(
            `INSERT INTO task_master (task_name) VALUES (?)`,
            [task_name]
        );

        databaseLogger.info(`Task inserted into task_master: ${task_name}, created by : ${updated_by}`);
        responseLogger.info(`Task successfully added: ${task_name}, created by : ${updated_by}`);
        res.status(200).json({ status: true, message: 'Task added successfully.' });

    } catch (error) {
        console.error('Error in addTaskToMaster:', error);
        databaseLogger.error(`DB Error in addTaskToMaster: ${error.message} - ${error.stack}`, error);
        requestLogger.error(`Request Error in addTaskToMaster: ${error.message} - ${error.stack}`, error);
        responseLogger.error(`Response Error in addTaskToMaster: ${error.message} - ${error.stack}`, error);
        res.status(500).json({
            status: false,
            message: 'Internal Server Error',
            error: error.message
        });
    }
};

const validateSubTaskName = name => /^[A-Z0-9 -]+$/.test(name);
const validateTaskPath = path => /^\/[a-z0-9]+(_[a-z0-9]+)*$/.test(path);

exports.addMultipleSubTasks = async (req, res) => {
    if (!req.authenticated || !req.session.userData) {
        requestLogger.error('Unauthorized access denied to assignUserRole');
        responseLogger.error('Unauthorized access denied to assignUserRole');
        return res.status(401).json({ status: false, message: 'Unauthorized access' });
    }
    if (!req.session.userData.role || !['Admin', 'SuperAdmin', 'superAdmin', 'admin'].includes(req.session.userData.role)) {
        requestLogger.error(`Role access denied. Role found: ${req.session.userData?.role}`);
        responseLogger.error('Unauthorized access denied to AssignTaskandSubTasktoRole');
        return res.status(401).json({ status: false, message: 'Please use either Admin or SuperAdmin role and login through Admin login page.' });
    }
    const updated_by = req.session.userData.id;
    const { subtasks } = req.body;

    if (!Array.isArray(subtasks) || subtasks.length === 0) {
        requestLogger.warn('Invalid or empty subtasks array received');
        return res.status(400).json({ status: false, message: 'subtasks must be a non-empty array' });
    }

    try {
        const errors = [];

        // ✅ CHECK 1: Ensure no duplicate task_paths in request
        const pathSet = new Set();
        const duplicatePaths = [];

        subtasks.forEach(({ task_path }) => {
            if (pathSet.has(task_path)) {
                duplicatePaths.push(task_path);
            }
            pathSet.add(task_path);
        });

        if (duplicatePaths.length > 0) {
            return res.status(400).json({
                status: false,
                message: `Duplicate task_path(s) found in request: ${[...new Set(duplicatePaths)].join(', ')}`
            });
        }

        // ✅ CHECK 2: Extract and validate task_master_id from the first subtask
        const task_master_id = subtasks[0].task_master_id;

        if (!task_master_id || isNaN(task_master_id)) {
            requestLogger.warn('task_master_id is invalid or missing');
            return res.status(400).json({ status: false, message: 'task_master_id must be a number and required in all subtasks' });
        }

        // Ensure all subtasks have the same task_master_id
        const allSameTask = subtasks.every(st => st.task_master_id === task_master_id);
        if (!allSameTask) {
            requestLogger.warn('Not all subtasks share the same task_master_id');
            return res.status(400).json({ status: false, message: 'All subtasks must have the same task_master_id' });
        }

        // ✅ CHECK 3: Check task_master_id exists only once
        const taskExists = await executeQuery(
            `SELECT task_master_id FROM task_master WHERE task_master_id = ?`,
            [task_master_id]
        );
        if (taskExists.length === 0) {
            requestLogger.warn(`task_master_id ${task_master_id} does not exist`);
            return res.status(400).json({ status: false, message: `task_master_id ${task_master_id} not found` });
        }

        // ✅ CHECK 4: Validate each subtask
        for (const [index, subtask] of subtasks.entries()) {
            let { sub_task_name, task_path } = subtask;

            if (!sub_task_name || !task_path) {
                errors.push(`Subtask at index ${index} is missing required fields.`);
                continue;
            }

            sub_task_name = sub_task_name.trim();

            if (!validateSubTaskName(sub_task_name)) {
                errors.push(`Invalid sub_task_name format at index ${index}: ${sub_task_name}`);
            }

            if (!validateTaskPath(task_path)) {
                errors.push(`Invalid task_path format at index ${index}: ${task_path}`);
            }

            // Check for task_path uniqueness globally
            const pathExists = await executeQuery(
                `SELECT sub_task_master_id FROM sub_task_master WHERE task_path = ?`,
                [task_path]
            );
            if (pathExists.length > 0) {
                errors.push(`task_path "${task_path}" already exists at index ${index}`);
            }

            // Check if subtask already exists under this task
            const subtaskExists = await executeQuery(
                `SELECT sub_task_master_id FROM sub_task_master WHERE sub_task_name = ? AND task_master_id = ?`,
                [sub_task_name, task_master_id]
            );
            if (subtaskExists.length > 0) {
                errors.push(`sub_task_name "${sub_task_name}" already exists for task_id ${task_master_id} at index ${index}`);
            }

            // Save cleaned name back
            subtasks[index].sub_task_name = sub_task_name;
        }

        if (errors.length > 0) {
            requestLogger.warn('Subtask validation errors: ' + JSON.stringify(errors));
            return res.status(400).json({ status: false, message: 'Validation failed', errors });
        }

        // ✅ CHECK 5: Insert all valid subtasks
        for (const subtask of subtasks) {
            const { sub_task_name, task_path } = subtask;

            await executeQuery(
                `INSERT INTO sub_task_master (sub_task_name, task_master_id, task_path)
                 VALUES (?, ?, ?)`,
                [sub_task_name, task_master_id, task_path]
            );

            databaseLogger.info(`Inserted subtask "${sub_task_name}" for task_id ${task_master_id} by user_id: ${updated_by}`);
        }

        responseLogger.info(`All ${subtasks.length} subtasks inserted successfully. by user_id: ${updated_by}`);
        return res.status(200).json({ status: true, message: 'All subtasks inserted successfully.' });

    } catch (error) {
        databaseLogger.error('Error while inserting subtasks', error);
        return res.status(500).json({
            status: false,
            message: 'Internal server error',
            error: error.message,
        });
    }
};





