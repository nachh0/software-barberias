const { Pool } = require("pg");
require("dotenv").config();

const centralPool = new Pool({
  connectionString: process.env.CENTRAL_DATABASE_URL
});

module.exports = centralPool;