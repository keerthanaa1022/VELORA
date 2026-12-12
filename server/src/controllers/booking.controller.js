const prisma = require('../config/prisma');
const bookingService = require('../services/booking.service');
const pricingService = require('../services/pricing.service');
const pdfService = require('../services/pdf.service');
const { NotFoundError, ForbiddenError } = require('../utils/errors');

async function quote(req, res, next) {
  try {
    const {
      propertyId,
      roomTypeId,
      ratePlanId,
      checkIn,
      checkOut,
      roomQuantity = 1,
      adultsCount,
      childrenCount = 0,
      infantsCount = 0,
      guests = [],
      couponCode,
      loyaltyPointsToRedeem = 0,
      currency = 'INR',
    } = req.body;

    const { nights } = bookingService.validateStayDates(checkIn, checkOut);
    const [property, roomType, ratePlan] = await Promise.all([
      prisma.property.findUnique({ where: { id: propertyId } }),
      prisma.roomType.findUnique({ where: { id: roomTypeId } }),
      prisma.ratePlan.findUnique({ where: { id: ratePlanId } }),
    ]);

    if (!property) throw new NotFoundError('Property not found');
    if (!roomType) throw new NotFoundError('Room category not found');
    if (!ratePlan) throw new NotFoundError('Rate plan not found');

    const data = await pricingService.calculateBookingQuote({
      property,
      roomType,
      ratePlan,
      nights,
      roomQuantity,
      guests,
      adultsCount,
      childrenCount,
      infantsCount,
      couponCode,
      loyaltyPointsToRedeem,
      userId: req.user?.id || null,
      currency,
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function createHold(req, res, next) {
  try {
    const data = await bookingService.createInventoryHold({
      ...req.body,
      userId: req.user.id,
    });
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function createBooking(req, res, next) {
  try {
    const data = await bookingService.createBooking({
      ...req.body,
      userId: req.user.id,
      bookingSource: 'ONLINE',
    });
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function listMyBookings(req, res, next) {
  try {
    const data = await bookingService.listGuestBookings(req.user.id);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function getBookingDetail(req, res, next) {
  try {
    const isStaff = req.user.userType === 'STAFF';
    const data = await bookingService.getBookingById(req.params.id, req.user.id, isStaff);
    if (isStaff && !req.user.isSuperAdmin && !req.user.assignedPropertyIds.includes(data.propertyId)) {
      throw new ForbiddenError('Not authorized for this property booking');
    }
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function modifyBooking(req, res, next) {
  try {
    const isStaff = req.user.userType === 'STAFF';
    const data = await bookingService.modifyBooking(req.params.id, req.user.id, req.body, isStaff);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function cancelBooking(req, res, next) {
  try {
    const isStaff = req.user.userType === 'STAFF';
    const data = await bookingService.cancelBooking(req.params.id, req.user.id, req.body?.reason, isStaff);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function downloadInvoice(req, res, next) {
  try {
    const isStaff = req.user.userType === 'STAFF';
    const booking = await bookingService.getBookingById(req.params.id, req.user.id, isStaff);
    const pdfBuffer = await pdfService.generateBookingInvoicePdf(booking);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="VELORA-Invoice-${booking.bookingReference}.pdf"`);
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  quote,
  createHold,
  createBooking,
  listMyBookings,
  getBookingDetail,
  modifyBooking,
  cancelBooking,
  downloadInvoice,
};
