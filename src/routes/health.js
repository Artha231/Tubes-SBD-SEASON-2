const express = require('express');
const { checkHealth } = require('../config/db');

const router = express.Router();

router.get('/', async (_req, res, next) => {
  try {
    const dbStatus = await checkHealth();
    res.json({
      success: true,
      data: {
        status: 'UP',
        service: 'toko-pulih-api',
        database: dbStatus
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
