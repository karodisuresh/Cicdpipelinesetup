const swaggerAutogen = require("swagger-autogen")();
const package_version = require('./package.json')
 
const doc = {
  info: {
    title: "HSTP Backend Server",
    version: package_version.version,
    description:
      "API documentation for the HSTP Backend Server project",
    termsOfService: "https://sabadotechnologies.com/terms",
    contact: {
      name: "SABADO Technologies Pvt Ltd",
      url: "https://sabadotechnologies.com",
      email: "contact@sabadotechnologies.com",
    },
    license: {
      name: "MIT",
      url: "https://opensource.org/licenses/MIT",
    },
  },
  host: "localhost:9000",
  schemes: ["https"],
  basePath: "/",
  components: {
    securitySchemes: {
      cookieAuth: {
        type: "apiKey",
        in: "cookie",
        name: "apps-access-token",
      },
    },
  },
};
 
const outputFile = "./swagger-output.json";
 
const routes = ["./index.js"];
console.log("Json File Created Successfully");
 
swaggerAutogen(outputFile, routes, doc);