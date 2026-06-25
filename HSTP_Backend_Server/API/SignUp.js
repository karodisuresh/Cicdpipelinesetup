const bcrypt = require('bcrypt');
const executeQuery = require('../models/executeQuery');

exports.signUp = async (req, res) => {
  const { email, name, password, mobile } = req.body;

  // Input validation
  if (!email || !password || !name) {
    return res.status(400).json({
      status: false,
      message: 'Please provide email, password, name, and mobile number',
    });
  }

  try {
    // Check if email already exists
    const checkEmailSql = 'SELECT * FROM users_details WHERE email = ?';
    const emailResults = await executeQuery(checkEmailSql, [email]);

    if (emailResults.length > 0) {
      return res.status(400).json({
        status: false,
        message: 'Email already exists',
      });
    }

    // Hash the password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Insert user into database
    const insertSql = 'INSERT INTO users_details (email, password, name, mobile) VALUES (?, ?, ?, ?)';
    await executeQuery(insertSql, [email, hashedPassword, name, mobile]);

    return res.status(201).json({
      status: true,
      message: 'User created successfully',
    });

  } catch (error) {
    console.error('Error during signup:', error);
    return res.status(500).json({
      status: false,
      message: 'Internal server error',
      error: error.message,
    });
  }
};
