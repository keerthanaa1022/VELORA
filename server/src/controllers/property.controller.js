const propertyService = require('../services/property.service');
const prisma = require('../config/prisma');

async function list(req, res, next) {
  try {
    const data = await propertyService.listProperties(req.query);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function listAmenities(req, res, next) {
  try {
    const amenities = await prisma.amenity.findMany({ orderBy: { name: 'asc' } });
    res.json({ success: true, data: amenities });
  } catch (err) {
    next(err);
  }
}

async function listCities(req, res, next) {
  try {
    const rows = await prisma.property.findMany({
      where: { isActive: true },
      select: { city: true, state: true },
      distinct: ['city'],
      orderBy: { city: 'asc' },
    });
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

async function detail(req, res, next) {
  try {
    const data = await propertyService.getPropertyBySlugOrId(req.params.slugOrId, req.query);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function compare(req, res, next) {
  try {
    const ids = String(req.query.ids || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const data = await propertyService.compareProperties(ids);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function calendar(req, res, next) {
  try {
    const data = await propertyService.getAvailabilityCalendar({
      slugOrId: req.params.slugOrId,
      roomTypeId: req.query.roomTypeId,
      month: req.query.month,
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  list,
  listAmenities,
  listCities,
  detail,
  compare,
  calendar,
};
