const express = require('express');
const propertyController = require('../controllers/property.controller');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.get('/', propertyController.list);
router.get('/amenities', propertyController.listAmenities);
router.get('/cities', propertyController.listCities);
router.get('/compare', authenticate, propertyController.compare);
router.get('/:slugOrId', propertyController.detail);
router.get('/:slugOrId/calendar', propertyController.calendar);

module.exports = router;
