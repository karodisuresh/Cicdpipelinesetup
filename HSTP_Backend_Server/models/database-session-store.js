const session = require('express-session');
const { databaseLogger } = require('../Controller/logger');
const MySQLStore = require('express-mysql-session')(session);
// Set up MySQL connection details (replace these with your actual MySQL details)
const dbOptions = {
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
};

// Set up MySQL session store
const sessionStore = new MySQLStore(dbOptions);

module.exports = { sessionStore };
