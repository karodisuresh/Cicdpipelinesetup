const express = require('express');
const router = express.Router();
const dotenv = require('dotenv');
dotenv.config();
const redisClient = require('../MiddleWare/redisClient');
const invalidateSessionsByUserId = require('../functions/invalidateSessionByUserData');
const { databaseLogger, requestLogger, responseLogger } = require('../Controller/logger');

exports.logout = async (req, res) => {
    try {
        // Log user data if available
        const userId = req.session.userData?.id;
        if (userId) {
            requestLogger.debug(`Logout initiated for user: ${userId}`);
        } else {
            requestLogger.debug('No user session data found for logout');
        }

        // Clear all Redis keys (sessions and cache) for the user
        if (userId) {
            // Invalidate user's sessions/tokens
            try {
                await invalidateSessionsByUserId(userId);
                responseLogger.debug(`Invalidated sessions for user: ${userId}`);
            } catch (err) {
                responseLogger.error(`Failed to invalidate sessions for user: ${userId}`, err);
            }

            // Get and delete user-specific cache keys from the Redis set
            console.log("redis", redisClient.sMembers);
            
            try {
                const cacheKeys = await redisClient.sMembers(`user:${userId}:cacheKeys`);
                console.log('cacheKeys', cacheKeys);
                
                if (cacheKeys.length > 0) {
                    await redisClient.flushAll(); // Delete all cache keys
                    responseLogger.debug(`Cleared ${cacheKeys.length} user-specific cache keys for user: ${userId}`);
                } else {
                    responseLogger.debug(`No user-specific cache keys found for user: ${userId}`);
                }
                // Clear the cacheKeys set
                await redisClient.flushAll();
            } catch (err) {
                responseLogger.error(`Error clearing cache keys for user: ${userId}`, err);
            }
        } else {
            responseLogger.debug('No user ID found, skipping Redis cache clear');
        }

        // Clear all relevant cookies
        res.cookie('apps-access-token', '', { expires: new Date(0) });
        res.clearCookie('hstp-access-token', {
            httpOnly: true,
            sameSite: 'None',
            secure: true,
        });
        res.clearCookie('hstp-refresh-token', {
            httpOnly: true,
            sameSite: 'None',
            secure: true,
        });
        res.clearCookie('webApiToken');
        res.clearCookie('webAppToken');

        // Destroy the session if it exists
        if (req.session) {
            req.session.destroy((err) => {
                if (err) {
                    responseLogger.error(`Error destroying session for user: ${userId || 'unknown'}`, err);
                    return res.status(500).json({
                        status: 'false',
                        message: 'Logout failed due to server error',
                    });
                }

                responseLogger.warn('Logout Success !!!');
                res.status(200).json({
                    status: 'true',
                    message: 'Logout successful',
                });
            });
        } else {
            responseLogger.warn('Logout Success (no active session) !!!');
            res.status(200).json({
                status: 'true',
                message: 'Logout successful (no active session)',
            });
        }
    } catch (error) {
        responseLogger.error('Unexpected error during logout', error);
        res.status(500).json({
            status: 'false',
            message: 'Logout failed due to an unexpected error',
            error: {
                message: error.message,
            },
        });
    }
};