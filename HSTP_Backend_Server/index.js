const express = require('express');
const dotenv= require('dotenv');
dotenv.config();
const app = express();
const port = process.env.PORT;
const UploadRoutes = require('./routes/upload');
const loginRoutes = require('./routes/loginRoutes');
const getroutes= require('./routes/getRoutes')
const cors = require('cors');
const corsOptions = require('./MiddleWare/cors-config');
const bodyParser = require("body-parser");
const cookieParser = require('cookie-parser');
const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const https = require('https');
const fs = require('fs');
const {requestLogger,responseLogger,databaseLogger} = require('./Controller/logger');
// const {startExcelProcessor} = require('./ExcelProcess/excelProcessor')
const swaggerUi = require("swagger-ui-express");
const swaggerDocument = require('./swagger-output.json')
 
const key_path = process.env.KEY_PATH;
const cert_path = process.env.CERTIFICATE_PATH;


const dbOptions = {
  host: process.env.DB_HOST,
  user: process.env.DB_USER , 
  password: process.env.DB_PASSWORD ,
  database: process.env.DB_NAME,
};

// Set up MySQL session store
const sessionStore = new MySQLStore(dbOptions);

app.use(
  session({
      name: 'webApiToken',
      secret: process.env.SESSION_SECRET_KEY,
      resave: false,
      saveUninitialized: true,
      store: sessionStore,
      cookie: {
          path: '/',
          sameSite: "None",
          httpOnly: true,
          secure: true,
          maxAge: 24 * 60 * 60 * 1000, // 24 hours in milliseconds
          // Add any other desired cookie options here
      },
  })
);


const privateKey = fs.readFileSync(key_path, 'utf8');
const certificate = fs.readFileSync(cert_path, 'utf8');
const passphrase = process.env.CERT_PASSPHRASE;
// Create a credentials object using the private key and certificate
const credentials = { key: privateKey, cert: certificate, passphrase: passphrase };

const server = https.createServer(credentials, app);

app.use((req, res, next) => {
  const source = req.headers['x-forwarded-for'] || req.connection.remoteAddress;
  requestLogger.debug(`[${new Date().toISOString()}] ${req.method} ${req.url} sessionID: ${req.sessionID} - Request`, {
      body: req.body,
      headers: req.headers,
      source,
  });
  next();
});

// Set up response logger middleware
app.use((req, res, next) => {
  res.on('finish', () => {
      const responseData = {
          statusCode: res.statusCode,
          statusMessage: res.statusMessage,
          reqheaders: req.headers,
          headers: res.getHeaders(),
          body: res.locals.body,
      };
      responseLogger.debug(`[${new Date().toISOString()}] ${req.method} ${req.url} sessionID: ${req.sessionID} - Response`, {
          responseData,
      });
  });
  next();
});

//swagger authentication

if (process.env.ENVIRONMENT === "development") {
  const swaggerUi = require("swagger-ui-express");
  const basicAuth = require("express-basic-auth");
  const swaggerDocument = require('./swagger-output.json')
  responseLogger.info("Swagger UI Docs is enabled in development.");
  // Dynamically build users object from environment variables
  const users = {};
  for (let i = 1; i <= 5; i++) {
    const user = process.env[`DOCS_AUTH_USER_1${i}`];
    const pass = process.env[`DOCS_AUTH_PASS_1${i}`];
    if (user && pass) {
      users[user] = pass;
    }
  }
  app.use(
    "/api-docs/hstp/document",
    basicAuth({
      users: users, // Change this for security
      challenge: true,
    }),
    swaggerUi.serve,
    swaggerUi.setup(swaggerDocument)
  );
} else {
  console.log("Swagger UI Docs is disabled in production.");
  requestLogger.info("Swagger UI Docs is disabled in production.");
  responseLogger.info("Swagger UI  Docs is disabled in production.");
}

// Set up database logger
app.on('dbLogging', (query, parameters) => {
  databaseLogger.debug(`[${new Date().toISOString()}] ${query}`, {
      parameters,
  });
});
// Additional CORS middleware to handle preflight requests
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Methods', 'OPTIONS, GET, POST, PUT, PATCH, DELETE');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  next();
});

// Middleware
app.use(express.json());
app.use(cors(corsOptions));
app.use(express.urlencoded({ extended: true }));
app.use(bodyParser.json())
app.use(cookieParser());



//Routes of all API Endpoints
app.use('/user', loginRoutes)
app.use('/api', UploadRoutes)
app.use('/get',getroutes)
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerDocument));



// Start the server
server.listen(port, () => {
  console.log(`Server is running on https://localhost:${port}`)
});

// startExcelProcessor();