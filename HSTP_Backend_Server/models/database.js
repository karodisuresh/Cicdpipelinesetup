const mysql = require('mysql2');
const { databaseLogger } = require('../Controller/logger');

const pool = mysql.createPool({
    connectionLimit: 10, // Adjust the limit
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME
});

pool.on('connection', (connection) => {
    // Optional: perform actions when a new connection is created.
    // For example, setting session-specific properties on the connection.
    connection.query('SET SESSION auto_increment_increment=1');
});

pool.getConnection((err, connection) => {
    if (err) {
        databaseLogger.error("Error in Connecting !!!", err);
        console.error("Error in Connecting !!!", err);
    } else {
        databaseLogger.debug("Connected Successfully to the pool !!!");
        console.log("Connected Successfully to the pool !!!");
        connection.release(); // Release the connection back to the pool
    }
});

pool.on('acquire', (connection) => {
    // Optional: perform actions when a connection is acquired from the pool.
    // For example, setting session-specific properties on the connection.
    connection.query('SET @@session.time_zone = "+05:30"');
});

pool.on('enqueue', () => {
    // Optional: handle cases where a connection is waiting in the queue.
    // Useful for monitoring and debugging.
    databaseLogger.debug('Connection pool waiting for available connection slot.');
});

pool.on('release', (connection) => {
    // Optional: perform actions when a connection is released back to the pool.
    // For example, logging or cleaning up resources.
    databaseLogger.debug('Connection released back to the pool.');
});

module.exports = pool;