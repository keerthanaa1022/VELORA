const express = require('express');
const multer = require('multer');
const path = require('path');
const { z } = require('zod');
const adminController = require('../controllers/admin.controller');
const validate = require('../middleware/validate');
const { authenticate, requireUserType, requirePermission, requireAnyPermission } = require('../middleware/auth');
const { LOCAL_UPLOAD_DIR } = require('../integrations/cloudinary.adapter');

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, LOCAL_UPLOAD_DIR),
  filename: (req, file, cb) => {
    const safeName = `${Date.now()}-${path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    cb(null, safeName);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) {
      return cb(new Error('Only image uploads are permitted'));
    }
    cb(null, true);
  },
});

const router = express.Router();

router.use(authenticate, requireUserType('STAFF'));

// Dashboard & Analytics
router.get('/dashboard', requirePermission('analytics:view'), adminController.dashboard);

// Properties & Content Approvals
router.get('/properties', requirePermission('properties:read'), adminController.listProperties);
router.patch('/properties/:id', requirePermission('properties:write'), adminController.updateProperty);
router.post('/properties/:id/images', requirePermission('properties:write'), upload.single('image'), adminController.uploadPropertyImage);
router.get('/content-approvals', requirePermission('properties:approve'), adminController.listContentApprovals);
router.post(
  '/content-approvals/:id/review',
  requirePermission('properties:approve'),
  validate({ body: z.object({ status: z.enum(['APPROVED', 'REJECTED']), reviewNotes: z.string().max(500).optional() }) }),
  adminController.reviewContentApproval
);

// Rooms, Housekeeping & Maintenance
router.get('/rooms', requireAnyPermission('rooms:manage', 'housekeeping:manage', 'maintenance:manage', 'bookings:read'), adminController.listRooms);
router.post('/rooms', requirePermission('rooms:manage'), adminController.createRoom);
router.patch(
  '/rooms/:roomId/housekeeping',
  requirePermission('housekeeping:manage'),
  validate({
    body: z.object({
      housekeepingStatus: z.enum([
        'CLEAN',
        'DIRTY',
        'CLEANING_IN_PROGRESS',
        'INSPECTED',
        'READY_FOR_OCCUPANCY',
        'UNDER_MAINTENANCE',
      ]),
      notes: z.string().max(400).optional(),
    }),
  }),
  adminController.updateRoomHousekeeping
);
router.post('/room-blocks', requirePermission('rooms:manage'), adminController.createRoomBlock);
router.post('/room-blocks/:blockId/release', requirePermission('rooms:manage'), adminController.releaseRoomBlock);

router.get('/housekeeping/tasks', requirePermission('housekeeping:manage'), adminController.listHousekeepingTasks);
router.get('/maintenance', requirePermission('maintenance:manage'), adminController.listMaintenance);
router.post('/maintenance', requirePermission('maintenance:manage'), adminController.createMaintenance);
router.patch('/maintenance/:id', requirePermission('maintenance:manage'), adminController.updateMaintenance);

// Bookings, Walk-ins, Room Allocation, Check-in/out & Price Overrides
router.get('/bookings', requirePermission('bookings:read'), adminController.listBookings);
router.post('/bookings/walk-in', requirePermission('bookings:walkin'), adminController.createWalkIn);
router.patch('/booking-rooms/:bookingRoomId/allocate', requirePermission('bookings:write'), adminController.allocateRoom);
router.post('/bookings/:id/check-in', requirePermission('bookings:write'), adminController.checkIn);
router.post('/bookings/:id/check-out', requirePermission('bookings:write'), adminController.checkOut);
router.post('/bookings/:id/no-show', requirePermission('bookings:write'), adminController.markNoShow);

router.post(
  '/bookings/:id/price-override',
  requirePermission('bookings:override_request'),
  validate({
    body: z.object({
      revisedAmount: z.number().nonnegative(),
      reason: z.string().trim().min(5).max(500),
    }),
  }),
  adminController.requestPriceOverride
);
router.post(
  '/price-overrides/:overrideId/review',
  requirePermission('bookings:override_approve'),
  validate({
    body: z.object({
      status: z.enum(['APPROVED', 'REJECTED']),
      reviewNotes: z.string().max(500).optional(),
    }),
  }),
  adminController.reviewPriceOverride
);

// Finance & Refunds
router.get('/payments', requirePermission('payments:manage'), adminController.listPayments);
router.post(
  '/refunds',
  requirePermission('refunds:process'),
  validate({
    body: z.object({
      paymentId: z.string().uuid(),
      amount: z.number().positive(),
      reason: z.string().trim().min(3).max(400),
    }),
  }),
  adminController.initiateRefund
);

// Coupons
router.get('/coupons', requireAnyPermission('coupons:manage', 'analytics:view'), adminController.listCoupons);
router.post('/coupons', requirePermission('coupons:manage'), adminController.createCouponCampaign);

// Staff Management (Super Admin)
router.get('/staff', requirePermission('staff:manage'), adminController.listStaff);
router.post(
  '/staff/invite',
  requirePermission('staff:invite'),
  validate({
    body: z.object({
      email: z.string().trim().email().toLowerCase(),
      firstName: z.string().min(1).max(80),
      lastName: z.string().min(1).max(80),
      roleName: z.enum([
        'SUPER_ADMIN',
        'CENTRAL_MANAGEMENT',
        'PROPERTY_MANAGER',
        'RESERVATIONS',
        'FRONT_DESK',
        'HOUSEKEEPING',
        'MAINTENANCE',
        'FINANCE',
        'SERVICE_STAFF',
      ]),
      propertyIds: z.array(z.string().uuid()).optional().default([]),
    }),
  }),
  adminController.inviteStaff
);
router.patch('/staff/:id/deactivate', requirePermission('staff:manage'), adminController.deactivateStaff);

// Support, Audit & Messy Imports
router.get('/operations/support', requireAnyPermission('enquiries:manage', 'complaints:manage', 'services:manage'), adminController.listSupportAndOperations);
router.get('/audit-logs', requirePermission('audit:view'), adminController.listAuditLogs);
router.get('/imports', requirePermission('imports:manage'), adminController.listImportBatches);
router.post('/imports', requirePermission('imports:manage'), adminController.runImport);

module.exports = router;
