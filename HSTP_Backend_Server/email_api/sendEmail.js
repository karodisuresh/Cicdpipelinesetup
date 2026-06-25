const nodemailer = require("nodemailer");
const executeQuerydb = require("../models/executeQuery");
const axios = require("axios");
const twilio = require("twilio");
const dotenv = require('dotenv');
dotenv.config();
const { databaseLogger, requestLogger, responseLogger } = require("../Controller/logger");

exports.send_email = async (req, res) => {
  const { email, stateId, alert, mobile, description, taluka, district } = req.body;
  const file = req.file;

  // Input validation
  if (!email || !file || !alert || !stateId || !mobile || !description || !taluka || !district) {
    console.error("Missing required fields in request body.", req.body);
    return res.status(400).json({ message: "Missing required fields." });
  }

  const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const isValidMobile = (mobile) => /^\+?[1-9]\d{1,14}$/.test(mobile);

  const isValidBase64Image = (base64) => {
    try {
      // Check if base64 string starts with JPEG data URI prefix or raw base64
      return /^data:image\/jpe?g;base64,|^[A-Za-z0-9+/=]+$/.test(base64) && Buffer.from(base64.replace(/^data:image\/jpe?g;base64,/, ""), "base64");
    } catch {
      return false;
    }
  };

  if (!isValidEmail(email)) {
    console.error("Invalid email format.");
    return res.status(400).json({ message: "Invalid email format." });
  }

  if (!isValidMobile(mobile)) {
    console.error("Invalid mobile number format.");
    return res.status(400).json({ message: "Invalid mobile number format." });
  }

  // Validate file format
  const allowedMimeTypes = ["image/jpeg", "image/png", "image/svg+xml"];
  if (!allowedMimeTypes.includes(file.mimetype)) {
    requestLogger.error("Invalid file format. Only JPG, PNG, or SVG images are allowed.", { mimetype: file.mimetype });
    return res.status(400).json({ message: "Invalid file format. Only JPG, PNG, or SVG images are allowed." });
  }


  const sql = `SELECT state_name FROM states WHERE state_id = ${stateId}`;
  const result = await executeQuerydb(sql);

  const stateName = result[0]?.state_name;

  try {
    const chartBuffer = file.buffer;

    // Configure email transporter
    const transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 587,
      secure: false,
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    });

    // HTML content for the email
    const htmlContent = `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Data Updatation Document</title>
        <style>
          body { font-family: Arial, sans-serif; margin: 0; padding: 0; background-color: #f9f9f9; color: #2C3E50; }
          .container { max-width: 600px; margin: 20px auto; background: #ffffff; padding: 20px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1); text-align: center; }
          .header { font-size: 24px; font-weight: bold; margin-bottom: 20px; color: #3498db; }
          .qr-code {
      margin: 20px 0;
    }
    .qr-code img {
      width: 100%;
      height: auto;
      display: block;
      margin: 0 auto;
    }
          .footer { font-size: 12px; color: #95A5A6; margin-top: 20px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header"> ${alert} </div>
          <div>State Name: ${stateName}</div>
          <div>Description: ${description}</div>
         <div class="qr-code">
      <img src="cid:chart" alt="Chart" />
    </div>
          <div class="footer">Powered by HSTP</div>
        </div>
      </body>
      </html>
    `;

    // Email options with QR code attachment
    const emailOptions = {
      from: process.env.EMAIL_USER,
      to: email,
      subject: `Chart Updated for ${stateName}`,
      html: htmlContent,
      attachments: [
        {
          filename: file.originalname,
          content: chartBuffer,
          cid: "chart",
          contentType: file.mimetype,
        },
      ],
    };

    // Send email
    await transporter.sendMail(emailOptions);
    console.log(`Email sent successfully to ${email}`);
    requestLogger.info(`Email sent successfully to ${email}`);

    let whatsappStatus = "not sent";

    // --- Send WhatsApp using Twilio ---
    try {
      const client = twilio(
        process.env.TWILIO_ACCOUNT_SID,
        process.env.TWILIO_AUTH_TOKEN
      );

      const whatsappNumber = '+917075452309';
      const fromNumber = process.env.TWILIO_WHATSAPP_NUMBER;

      const messageBody = `Your chart for state ${stateName} ${stateId} has been updated. Please check your email.`;

      const message = await client.messages.create({
        from: fromNumber,
        body: messageBody,
        to: `whatsapp:${whatsappNumber}`
      });

      console.log(`WhatsApp message sent via Twilio. SID: ${message.sid}`);
      whatsappStatus = "sent";
    } catch (twilioError) {
      console.error("Error sending WhatsApp via Twilio:", twilioError.message, twilioError.stack);
      requestLogger.error(`Twilio WhatsApp Error: ${twilioError.message}`);
      responseLogger.error(`Twilio WhatsApp Error: ${twilioError.message}`);
      databaseLogger.error(`Twilio WhatsApp Error: ${twilioError.message}`);
    }

    // --- Send SMS Notification ---

    const KALEYRA_API_URL = 'https://api.kaleyra.io/v1';
    const apiKey = process.env.KALEYRA_API_KEY;
    const sid = process.env.KALEYRA_API_SECRET;

    try {
      const predefinedMessage = `
   Encouraging progress!

        ${taluka} tops NP-NCD performance in ${district} close behind.Impressive work in screening, treatment & control. Let’s keep up the great effort towards a healthier.

Thankyou
Sabado Technologies
  `;
      const customerMobile = '+91' + mobile;

      let data = JSON.stringify({
        to: customerMobile,
        sender: 'HSTPIN',
        type: 'TXN',
        body: predefinedMessage,
        source: 'API',
      });

      let config = {
        method: 'post',
        maxBodyLength: Infinity,
        url: `${KALEYRA_API_URL}/${sid}/messages`,
        headers: {
          'api-key': apiKey,
          'Content-Type': 'application/json',
        },
        data: data
      };

      const result = await axios.request(config)
        .catch((error) => {
          console.log(error.response);
          responseLogger.error(`Error sending SMS: ${JSON.stringify(error.response.data)}`)
        });
      console.log(JSON.stringify(result.data));
      responseLogger.debug('Response from  OTP FUNCTION CALL -- SMS : ', result.data)

      console.log('SMS sent successfully:', customerMobile);

      console.log(`SMS sent to ${customerMobile}`);
      res.status(200).json({ message: "Email, WhatsApp, and SMS notifications sent successfully." });
    } catch (smsError) {
      console.error("Error sending SMS:", smsError.message);
      requestLogger.error(`SMS Error: ${smsError.message}`);
      responseLogger.error(`SMS Error: ${smsError.message}`);
      databaseLogger.error(`SMS Error: ${smsError.message}`);
      res.status(200).json({ message: "Email and WhatsApp sent. SMS failed." });
    }
  } catch (error) {
    console.error("Internal Server Error:", error.message);
    requestLogger.error(`Internal Server Error: ${error.message}`);
    responseLogger.error(`Internal Server Error: ${error.message}`);
    databaseLogger.error(`Internal Server Error: ${error.message}`);
    return res.status(500).json({ message: "Internal Server Error. Please try again later." });
  }
};
