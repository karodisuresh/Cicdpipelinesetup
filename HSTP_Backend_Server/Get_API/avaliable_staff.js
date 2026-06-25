const executeQuery = require('../models/executeQuery');
const dotenv = require('dotenv');
dotenv.config();
const cacheWithFallback = require('../Controller/cacheWithFallback');

exports.available_staff = async (req, res) => {
  try {
    const { state_id } = req.params;

    // Validate state_id (accept string or number)
    if (!state_id || (typeof state_id !== 'string' && typeof state_id !== 'number')) {
      return res.status(400).json({
        success: false,
        error: 'state_id must be a non-empty string or number'
      });
    }

    // Get user ID from session (if available)
    const userId = req.session.userData?.id;

    // Create a consistent cache key based on state_id
    const cacheKey = `available_staff:${state_id}`;
    const ttl = parseInt(process.env.REDIS_TTL_SECONDS);

    // Use cacheWithFallback to handle caching
    const { fromCache, data } = await cacheWithFallback(cacheKey, ttl,
      async () => {
        const query = `
          SELECT 
            state_district AS "District",
            Total_anms AS "ANM",
            Total_ashas AS "ASHA",
            Total_chos AS "CHOS",
            Total_mpws AS "MPWS",
            Total_mos AS "MOS",
            Total_Staff_nurse AS "SN",
            Total_Deos AS "DEO"
          FROM available_staff
          WHERE state_id = ?
        `;
        const results = await executeQuery(query, [state_id]);
        return results;
      },
      userId // Pass userId to track cache key
    );

    res.json({
      status: true,
      message: `Available Staff Data (${fromCache ? 'cache' : 'from DB'})`,
      data: data
    });
  } catch (error) {
    console.error('Error executing query:', error);
    res.status(500).json({
      status: false,
      message: 'Internal server error'
    });
  }
};