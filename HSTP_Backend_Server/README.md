# HSTP_Backend_Server

Welcome to the HSTP_Backend_Server repository. This Node.js server handles
functionalities for the HSTP application.

## Project Information

- **Name**: HSTP_Backend_Server
- **Version**: 1.3
- **Description**: Server code for RingPe application.
- **Main file**: `index.js`
- **Scripts**:
   - `start`: Run the server using `node index.js`.
   - `devStart`: Run the server in development mode using `nodemon
index.js`.

## Dependencies

This project uses the following dependencies:

- **axios** (^1.4.0): Promise-based HTTP client for the browser and
Node.js.
- **bcrypt** (^5.1.0): Library for hashing passwords.
- **body-parser** (^1.20.2): Middleware to parse the body of incoming
HTTP requests.
- **cookie-parser** (^1.4.6): Middleware to parse cookies.
- **cors** (^2.8.5): Middleware for handling Cross-Origin Resource
Sharing.
- **crypto** (^1.0.1): Node.js cryptographic functionality.
- **date-holidays** (^3.23.3): Library to work with holidays and other
special days.
- **dotenv** (^16.1.4): Zero-dependency module that loads environment
variables from a .env file.
- **express** (^4.18.2): Web application framework for Node.js.
- **express-mysql-session** (^3.0.0): MySQL session store for
Express.js.
- **express-rate-limit** (^7.1.5): Rate limiting middleware for Express.
- **express-session** (^1.17.3): Session middleware for Express.
- **fs** (^0.0.1-security): File system module for Node.js.
- **https** (^1.0.0): Node.js HTTPS module.
- **jsonwebtoken** (^9.0.0): JSON Web Token implementation for Node.js.
- **moment** (^2.29.4): JavaScript date library for parsing, validating,
manipulating, and formatting dates.
- **multer** (^1.4.5-lts.1): Middleware for handling
`multipart/form-data`.
- **mysql2** (^3.3.4): MySQL client for Node.js.
- **node-schedule** (^2.1.1): Job scheduler for Node.js.
- **nodemailer** (^6.9.7): Module for sending emails with Node.js.
- **nodemon** (^3.0.2): Utility that monitors for changes and restarts
Node.js processes.
- **request** (^2.88.2): Simplified HTTP request client.
- **url** (^0.11.3): URL parsing and formatting module.
- **uuid** (^9.0.0): Module for generating and parsing UUIDs.
- **winston** (^3.9.0): Logging library for Node.js.
- **winston-daily-rotate-file** (^4.7.1): A transport for Winston to log
to a rotating file.
- **sharp** (^0.33.4): High-performance image processing library.

## Environment Variables

Before running the server, make sure to set the following environment
variables. You can create a `.env` file in the root of your project and
populate it with the values:

```env
# Database Configuration
HOST='localhost'
USER='root'
PASSWORD='xxxx'
DATABASE='hstp'

# Server Configuration
PORT=9000
SECRET_KEY='xxxx'
SESSION_SECRET_KEY='xxxx'



# Access Token
ACCESS_TOKEN='abcdefgh'

# SSL Certificate Configuration
CERT_PASSPHRASE='xxxx'
KEY_PATH='path_to\key.pem'
CERTIFICATE_PATH='path_to\cert.pem'

# CORS Configuration
CORS_ORIGIN=['https://localhost:3000','https://localhost:3001']


# Redis installation
Download and install - https://github.com/microsoftarchive/redis/releases/download/win-3.0.504/Redis-x64-3.0.504.msi

## Installation

1. Clone the repository:

     ```bash
     git clone https://github.com/Sabadoapps/HSTP_Backend_Server.git
     cd HSTP_Backend_Server.
     ```
## Switching to Version 1.0

To use the codebase for version 1.0, switch to the
`master` branch:

```bash
git checkout master
```

2. Install dependencies:

     ```bash
     npm install
     ```

3. Create a `.env` file and configure the necessary environment
variables.

## Usage

### Running in Production Mode

```bash
npm start
```

### Running in Development Mode

```bash
npm run devStart
