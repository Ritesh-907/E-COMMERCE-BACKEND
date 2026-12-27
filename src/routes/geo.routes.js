'use strict';

/**
 * routes/geo.routes.js — GeoIP & Locality Routes
 * ================================================
 * Mounted at /api/v1/geo
 */

const express = require('express');
const geoController = require('../controllers/geo.controller');

const router = express.Router();

router.get('/', geoController.getLocality);
router.get('/context', geoController.getStorefrontContext);

module.exports = router;
