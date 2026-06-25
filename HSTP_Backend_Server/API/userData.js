const { databaseLogger, requestLogger, responseLogger } = require('../Controller/logger');
const executeQuery = require('../models/executeQuery');

exports.userData = (req, res) => {
  try {
    if (!req.authenticated) {
        requestLogger.error('Unauthorized access denied to userData');
        responseLogger.error('Unauthorized access denied to userData');
        return res.status(401).json({ message: 'Unauthorized denied access to userData' });
    }
    const userId = req.session.userData?.id;
    const sql =
      `SELECT  
        email, 
        name,
        mobile 
            FROM users_details
                 WHERE user_id=?`;
    executeQuery(sql, userId)
      .then((results) => {
        res.status(200).json({
          status: true,
          message: "Data read success !!!",
          results,
        });
      })
      .catch((error) => {
        requestLogger.error(
          `Error reading Database in -- userData :  ${error}`,
          error
        );
        responseLogger.error(
          `Error reading Database in -- userData :  ${error}`,
          error
        );
        databaseLogger.error(
          `Error reading Database in -- userData :  ${error}`,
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




