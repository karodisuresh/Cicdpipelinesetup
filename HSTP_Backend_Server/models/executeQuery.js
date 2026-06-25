const pool = require('./database');
const { databaseLogger } = require('../Controller/logger');

function executeQuery(sql, values) {
    return new Promise((resolve, reject) => {
        pool.getConnection((err, connection) => {
            if (err) {
                databaseLogger.error("Error acquiring connection from pool", err);
                reject(err);
                return;
            }

            connection.query(sql, values, (error, results) => {
                connection.release(); // Release the connection back to the pool

                if (error) {
                    databaseLogger.error(`Error executing query: ${sql}`, { error });
                    reject(error);
                } else {
                    databaseLogger.debug(`Query executed: ${sql}`, { results });
                    resolve(results);
                }
            });
        });
    });
}

module.exports = executeQuery;