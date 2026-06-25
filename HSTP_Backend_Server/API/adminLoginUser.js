const { databaseLogger, requestLogger, responseLogger } = require('../Controller/logger');
const executeQuery = require('../models/executeQuery');
const validatePassword = require('../functions/validatePassword');
const validateEmail = require('../functions/validateEmail');
const bcrypt = require('bcrypt');
const { createToken } = require('../MiddleWare/authentication');
const invalidateSessionsByUserId = require('../functions/invalidateSessionByUserData');

exports.adminLoginUser = async (req, res) => {
    try {
        if (req.session.userData) {
            req.session.userData = null;
        }
        const { email, password, role_id } = req.body;

        if (!email || !password || !role_id) {
            requestLogger.debug(`Admin login failed - Missing credentials`);
            return res.status(400).json({
                status: false,
                message: "Email, Password, and Role ID are required",
            });
        }

        if (!validateEmail(email) || !validatePassword(password)) {
            requestLogger.debug(`Admin login failed - Invalid Email or Password format`);
            return res.status(400).json({
                status: false,
                message: "Invalid Email or Password format",
            });
        }

        const userSql = 'SELECT user_id, password FROM users_details WHERE email = ?';
        const userResult = await executeQuery(userSql, [email]);

        if (userResult.length === 0) {
            requestLogger.debug(`Admin login failed - User not found: ${email}`);
            return res.status(404).json({
                status: false,
                message: "Invalid Credentials",
            });
        }

        const { user_id, password: hashedPassword } = userResult[0];

        const isPasswordMatch = await bcrypt.compare(password, hashedPassword);
        if (!isPasswordMatch) {
            requestLogger.debug(`Admin login failed - Incorrect password for: ${email}`);
            return res.status(401).json({
                status: false,
                message: "Invalid Credentials",
            });
        }

        // Check if this role is assigned to the user
        const roleAssignmentSql = `
            SELECT ur.role_id, r.role 
            FROM rbac_user_roles ur 
            INNER JOIN role r ON r.role_id = ur.role_id 
            WHERE ur.user_id = ? AND ur.role_id = ? AND r.status_id = 1
        `;
        const roleCheck = await executeQuery(roleAssignmentSql, [user_id, role_id]);

        if (roleCheck.length === 0) {
            requestLogger.debug(`Admin login failed - Role ID ${role_id} not assigned or inactive for user ${email}`);
            return res.status(403).json({
                status: false,
                message: "Access denied. Provided role not assigned or inactive.",
            });
        }

        const roleName = roleCheck[0].role;

        // Invalidate any existing sessions
        await invalidateSessionsByUserId(user_id);

        const user = {
            email,
            id: user_id.toString(),
            role: roleName
        };

        // Generate Token
        const { accessToken, refreshToken } = await createToken(user);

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

        // Store user session
        req.session.userData = user;

        responseLogger.debug(`Admin logged in with role '${roleName}': ${email}`);
        return res.status(200).json({
            status: true,
            message: `Logged in successfully as ${roleName}`,
            token: accessToken,
            data: user,
        });

    } catch (error) {
        databaseLogger.error(`Admin Login Error: ${error}`, error);
        return res.status(500).json({
            status: false,
            message: "Internal Server Error",
            error: {
                message: error.message,
                stack: error.stack
            }
        });
    }
};