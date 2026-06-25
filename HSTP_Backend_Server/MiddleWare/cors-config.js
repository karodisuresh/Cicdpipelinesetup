const dotenv = require('dotenv');
dotenv.config();

const allowedOrigins = process.env.CORS_ORIGIN;

const corsOptions = {
  origin: function (origin, callback) {
    if (!origin || allowedOrigins.indexOf(origin) !== -1) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  exposedHeaders: ['set-cookie'],
};

module.exports = corsOptions;


// const corsOptions = {
//     origin: 'https://localhost:3000', // Replace with the origin of your application
//     credentials: true, // Allow credentials (cookies)
//     exposedHeaders: ['set-cookie'],
//   };
  
//   module.exports = corsOptions;