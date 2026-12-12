const prisma = require('../config/prisma');
const adminService = require('../services/admin.service');
const paymentService = require('../services/payment.service');
const bookingService = require('../services/booking.service');
const { uploadImage } = require('../integrations/cloudinary.adapter');
const { recordAuditLog } = require('../services/audit.service');
const { runImportBatch } = require('../services/import.service');

async function dashboard(req, res, next) {
  try {
    const data = await adminService.getDashboardAnalytics(req.user, req.query);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function listProperties(req, res, next) {
  try {
    const data = await adminService.listAdminProperties(req.user);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function updateProperty(req, res, next) {
  try {
    const data = await adminService.updateProperty(req.user, req.params.id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function uploadPropertyImage(req, res, next) {
  try {
    if (!req.file) return res.status(400).json({ success: false, error: { message: 'Image file required' } });
    const uploaded = await uploadImage(req.file.path);
    const img = await prisma.propertyImage.create({
      data: {
        propertyId: req.params.id,
        url: uploaded.url,
        altText: req.body.altText || 'VELORA Property Image',
        caption: req.body.caption || null,
        isPrimary: req.body.isPrimary === 'true',
      },
    });
    res.status(201).json({ success: true, data: img });
  } catch (err) {
    next(err);
  }
}

async function listContentApprovals(req, res, next) {
  try {
    const items = await prisma.contentApproval.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        property: { select: { name: true, city: true } },
        submittedBy: { select: { firstName: true, lastName: true, email: true } },
      },
    });
    res.json({ success: true, data: items });
  } catch (err) {
    next(err);
  }
}

async function reviewContentApproval(req, res, next) {
  try {
    const data = await adminService.reviewContentApproval(req.user, req.params.id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function listRooms(req, res, next) {
  try {
    const data = await adminService.listRooms(req.user, req.query.propertyId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function createRoom(req, res, next) {
  try {
    const data = await adminService.createRoom(req.user, req.body);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function updateRoomHousekeeping(req, res, next) {
  try {
    const data = await adminService.updateRoomHousekeeping(req.user, req.params.roomId, req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function createRoomBlock(req, res, next) {
  try {
    const data = await adminService.createRoomBlock(req.user, req.body);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function releaseRoomBlock(req, res, next) {
  try {
    const data = await adminService.releaseRoomBlock(req.user, req.params.blockId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function listHousekeepingTasks(req, res, next) {
  try {
    const scope = adminService.buildPropertyScopeFilter(req.user, req.query.propertyId);
    const tasks = await prisma.housekeepingTask.findMany({
      where: scope,
      orderBy: { createdAt: 'desc' },
      include: {
        property: { select: { name: true } },
        room: { select: { roomNumber: true, floor: true, housekeepingStatus: true } },
      },
    });
    res.json({ success: true, data: tasks });
  } catch (err) {
    next(err);
  }
}

async function listMaintenance(req, res, next) {
  try {
    const scope = adminService.buildPropertyScopeFilter(req.user, req.query.propertyId);
    const items = await prisma.maintenanceRequest.findMany({
      where: scope,
      orderBy: { createdAt: 'desc' },
      include: {
        property: { select: { name: true } },
        room: { select: { roomNumber: true, isBookable: true, housekeepingStatus: true } },
      },
    });
    res.json({ success: true, data: items });
  } catch (err) {
    next(err);
  }
}

async function createMaintenance(req, res, next) {
  try {
    const data = await adminService.createMaintenanceRequest(req.user, req.body);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function updateMaintenance(req, res, next) {
  try {
    const data = await adminService.updateMaintenanceStatus(req.user, req.params.id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function listBookings(req, res, next) {
  try {
    const data = await adminService.listBookingsAdmin(req.user, req.query);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function createWalkIn(req, res, next) {
  try {
    const data = await adminService.createWalkInBooking(req.user, req.body);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function allocateRoom(req, res, next) {
  try {
    const data = await adminService.allocateRoom(req.user, req.params.bookingRoomId, req.body.roomId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function checkIn(req, res, next) {
  try {
    const data = await adminService.checkInBooking(req.user, req.params.id, req.body || {});
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function checkOut(req, res, next) {
  try {
    const data = await adminService.checkOutBooking(req.user, req.params.id);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function markNoShow(req, res, next) {
  try {
    const data = await bookingService.markNoShow(req.params.id, req.user.id);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function requestPriceOverride(req, res, next) {
  try {
    const data = await adminService.requestPriceOverride(req.user, req.params.id, req.body);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function reviewPriceOverride(req, res, next) {
  try {
    const data = await adminService.reviewPriceOverride(req.user, req.params.overrideId, req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function listPayments(req, res, next) {
  try {
    const scope = adminService.buildPropertyScopeFilter(req.user, req.query.propertyId);
    const items = await prisma.payment.findMany({
      where: { booking: scope },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        booking: { select: { bookingReference: true, property: { select: { name: true } } } },
        refunds: true,
      },
    });
    res.json({ success: true, data: items });
  } catch (err) {
    next(err);
  }
}

async function initiateRefund(req, res, next) {
  try {
    const data = await paymentService.processManualRefund({
      paymentId: req.body.paymentId,
      amount: req.body.amount,
      reason: req.body.reason,
      staffId: req.user.id,
    });
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function listCoupons(req, res, next) {
  try {
    const campaigns = await prisma.couponCampaign.findMany({
      orderBy: { createdAt: 'desc' },
      include: { coupons: true },
    });
    res.json({ success: true, data: campaigns });
  } catch (err) {
    next(err);
  }
}

async function createCouponCampaign(req, res, next) {
  try {
    const campaign = await prisma.couponCampaign.create({
      data: {
        name: req.body.name,
        description: req.body.description,
        discountType: req.body.discountType,
        discountValue: req.body.discountValue,
        maxDiscountInr: req.body.maxDiscountInr || null,
        minBookingAmountInr: req.body.minBookingAmountInr || 0,
        validFrom: new Date(req.body.validFrom),
        validTo: new Date(req.body.validTo),
        maxTotalUses: req.body.maxTotalUses || null,
        maxUsesPerUser: req.body.maxUsesPerUser || 1,
        allowWithLoyalty: req.body.allowWithLoyalty ?? true,
        eligiblePropertyIds: req.body.eligiblePropertyIds || [],
        createdById: req.user.id,
        coupons: {
          create: { code: req.body.code.toUpperCase(), isActive: true },
        },
      },
      include: { coupons: true },
    });
    await recordAuditLog({
      actorId: req.user.id,
      actorRole: req.user.roles[0],
      action: 'COUPON_CAMPAIGN_CREATED',
      entityType: 'CouponCampaign',
      entityId: campaign.id,
      changes: { code: req.body.code, discountType: req.body.discountType, discountValue: req.body.discountValue },
    });
    res.status(201).json({ success: true, data: campaign });
  } catch (err) {
    next(err);
  }
}

async function listStaff(req, res, next) {
  try {
    const staff = await prisma.user.findMany({
      where: { userType: 'STAFF' },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        isActive: true,
        lastLoginAt: true,
        roles: { include: { role: { select: { name: true } } } },
        staffAssignments: { where: { isActive: true }, include: { property: { select: { id: true, name: true } } } },
      },
    });
    res.json({ success: true, data: staff });
  } catch (err) {
    next(err);
  }
}

async function inviteStaff(req, res, next) {
  try {
    const data = await adminService.inviteStaff(req.user, req.body);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function deactivateStaff(req, res, next) {
  try {
    const data = await adminService.deactivateStaff(req.user, req.params.id);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function listAuditLogs(req, res, next) {
  try {
    const scope = adminService.buildPropertyScopeFilter(req.user, req.query.propertyId);
    const logs = await prisma.auditLog.findMany({
      where: req.user.isSuperAdmin ? (req.query.propertyId ? { propertyId: req.query.propertyId } : {}) : scope,
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        actor: { select: { email: true, firstName: true, lastName: true } },
        property: { select: { name: true } },
      },
    });
    res.json({ success: true, data: logs });
  } catch (err) {
    next(err);
  }
}

async function listSupportAndOperations(req, res, next) {
  try {
    const scope = adminService.buildPropertyScopeFilter(req.user, req.query.propertyId);
    const [enquiries, complaints, serviceRequests] = await Promise.all([
      prisma.enquiry.findMany({
        where: req.user.isSuperAdmin ? {} : { OR: [scope, { propertyId: null }] },
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: { property: { select: { name: true } } },
      }),
      prisma.complaintTicket.findMany({
        where: scope,
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: { property: { select: { name: true } }, user: { select: { firstName: true, lastName: true, email: true } } },
      }),
      prisma.serviceRequest.findMany({
        where: scope,
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: {
          property: { select: { name: true } },
          hotelService: { select: { name: true, category: true } },
          booking: { select: { bookingReference: true } },
          serviceCharge: true,
        },
      }),
    ]);
    res.json({ success: true, data: { enquiries, complaints, serviceRequests } });
  } catch (err) {
    next(err);
  }
}

async function listImportBatches(req, res, next) {
  try {
    const batches = await prisma.importBatch.findMany({
      orderBy: { createdAt: 'desc' },
      include: { records: { take: 30, orderBy: { sourceRowNumber: 'asc' } } },
    });
    res.json({ success: true, data: batches });
  } catch (err) {
    next(err);
  }
}

async function runImport(req, res, next) {
  try {
    const batch = await runImportBatch({
      batchName: req.body.batchName,
      sourceType: req.body.sourceType,
      rows: req.body.rows,
      importedById: req.user.id,
    });
    res.status(201).json({ success: true, data: batch });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  dashboard,
  listProperties,
  updateProperty,
  uploadPropertyImage,
  listContentApprovals,
  reviewContentApproval,
  listRooms,
  createRoom,
  updateRoomHousekeeping,
  createRoomBlock,
  releaseRoomBlock,
  listHousekeepingTasks,
  listMaintenance,
  createMaintenance,
  updateMaintenance,
  listBookings,
  createWalkIn,
  allocateRoom,
  checkIn,
  checkOut,
  markNoShow,
  requestPriceOverride,
  reviewPriceOverride,
  listPayments,
  initiateRefund,
  listCoupons,
  createCouponCampaign,
  listStaff,
  inviteStaff,
  deactivateStaff,
  listAuditLogs,
  listSupportAndOperations,
  listImportBatches,
  runImport,
};
