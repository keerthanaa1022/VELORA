const express = require('express');
const { z } = require('zod');
const { v4: uuidv4 } = require('uuid');
const prisma = require('../config/prisma');
const validate = require('../middleware/validate');
const { authenticate, optionalAuth, requirePermission, assertPropertyAccess } = require('../middleware/auth');
const { recordAuditLog } = require('../services/audit.service');
const { NotFoundError } = require('../utils/errors');

const router = express.Router();

// Public or guest enquiries (General, Property, Transport pickup/drop/local, Group bookings)
router.post(
  '/enquiries',
  optionalAuth,
  validate({
    body: z.object({
      propertyId: z.string().uuid().optional().nullable(),
      enquiryType: z
        .enum(['GENERAL', 'PROPERTY', 'TRANSPORT_PICKUP', 'TRANSPORT_DROP', 'LOCAL_TRANSPORT', 'GROUP_BOOKING'])
        .default('GENERAL'),
      name: z.string().trim().min(2).max(100),
      email: z.string().trim().email(),
      phone: z.string().trim().max(25).optional(),
      subject: z.string().trim().min(3).max(180),
      message: z.string().trim().min(5).max(2000),
      metadataJson: z.record(z.any()).optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const responseTargetAt = new Date(Date.now() + 24 * 3600000); // 24-hour SLA
      const enquiry = await prisma.enquiry.create({
        data: {
          enquiryNumber: `ENQ-${uuidv4().slice(0, 8).toUpperCase()}`,
          propertyId: req.body.propertyId || null,
          userId: req.user?.id || null,
          enquiryType: req.body.enquiryType,
          name: req.body.name,
          email: req.body.email,
          phone: req.body.phone || null,
          subject: req.body.subject,
          message: req.body.message,
          metadataJson: req.body.metadataJson || null,
          status: 'NEW',
          responseTargetAt,
        },
      });
      res.status(201).json({ success: true, data: enquiry });
    } catch (err) {
      next(err);
    }
  }
);

router.use(authenticate);

// Guest: my enquiries & complaints
router.get('/enquiries/my', async (req, res, next) => {
  try {
    const items = await prisma.enquiry.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'desc' },
      include: { property: { select: { name: true, city: true } } },
    });
    res.json({ success: true, data: items });
  } catch (err) {
    next(err);
  }
});

router.get('/complaints/my', async (req, res, next) => {
  try {
    const items = await prisma.complaintTicket.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'desc' },
      include: {
        property: { select: { name: true, city: true } },
        escalationHistory: { orderBy: { createdAt: 'desc' } },
      },
    });
    res.json({ success: true, data: items });
  } catch (err) {
    next(err);
  }
});

// Guest: submit complaint ticket (CRITICAL immediately escalates to Property Manager!)
router.post(
  '/complaints',
  validate({
    body: z.object({
      propertyId: z.string().uuid(),
      bookingId: z.string().uuid().optional().nullable(),
      subject: z.string().trim().min(3).max(180),
      description: z.string().trim().min(10).max(2000),
      priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
    }),
  }),
  async (req, res, next) => {
    try {
      const isCritical = req.body.priority === 'CRITICAL';
      let assignedManagerId = null;

      if (isCritical) {
        const pmAssignment = await prisma.staffAssignment.findFirst({
          where: {
            propertyId: req.body.propertyId,
            isActive: true,
            user: { roles: { some: { role: { name: 'PROPERTY_MANAGER' } } } },
          },
          select: { userId: true },
        });
        assignedManagerId = pmAssignment?.userId || null;
      }

      const ticket = await prisma.$transaction(async (tx) => {
        const created = await tx.complaintTicket.create({
          data: {
            ticketNumber: `TKT-${uuidv4().slice(0, 8).toUpperCase()}`,
            propertyId: req.body.propertyId,
            bookingId: req.body.bookingId || null,
            userId: req.user.id,
            subject: req.body.subject,
            description: req.body.description,
            priority: req.body.priority,
            status: isCritical ? 'ESCALATED' : 'OPEN',
            escalationLevel: isCritical ? 1 : 0,
            assignedToId: assignedManagerId,
            responseTargetAt: new Date(Date.now() + 24 * 3600000),
          },
        });

        if (isCritical) {
          await tx.complaintEscalationHistory.create({
            data: {
              ticketId: created.id,
              fromLevel: 0,
              toLevel: 1,
              escalatedToId: assignedManagerId,
              escalatedById: req.user.id,
              reason: 'Automatic immediate escalation to Property Manager for CRITICAL priority complaint.',
            },
          });
        }

        await recordAuditLog({
          actorId: req.user.id,
          action: isCritical ? 'COMPLAINT_CRITICAL_AUTO_ESCALATED' : 'COMPLAINT_CREATED',
          entityType: 'ComplaintTicket',
          entityId: created.id,
          propertyId: req.body.propertyId,
          tx,
        });

        return created;
      });

      res.status(201).json({ success: true, data: ticket });
    } catch (err) {
      next(err);
    }
  }
);

// Staff: manage enquiries & complaints
router.patch(
  '/enquiries/:id',
  requirePermission('enquiries:manage'),
  validate({
    body: z.object({
      status: z.enum(['NEW', 'IN_PROGRESS', 'COORDINATED', 'RESOLVED', 'CLOSED']),
      staffNotes: z.string().max(1000).optional(),
      assignedToId: z.string().uuid().optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const enq = await prisma.enquiry.findUnique({ where: { id: req.params.id } });
      if (!enq) throw new NotFoundError('Enquiry not found');
      if (enq.propertyId) assertPropertyAccess(req.user, enq.propertyId);

      const updated = await prisma.enquiry.update({
        where: { id: enq.id },
        data: {
          status: req.body.status,
          ...(req.body.staffNotes !== undefined ? { staffNotes: req.body.staffNotes } : {}),
          ...(req.body.assignedToId ? { assignedToId: req.body.assignedToId } : {}),
          respondedAt: enq.respondedAt || new Date(),
        },
      });
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/complaints/:id',
  requirePermission('complaints:manage'),
  validate({
    body: z.object({
      status: z.enum(['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'ESCALATED', 'RESOLVED', 'CLOSED']),
      resolutionNotes: z.string().max(1500).optional(),
      assignedToId: z.string().uuid().optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const ticket = await prisma.complaintTicket.findUnique({ where: { id: req.params.id } });
      if (!ticket) throw new NotFoundError('Complaint ticket not found');
      assertPropertyAccess(req.user, ticket.propertyId);

      const updated = await prisma.complaintTicket.update({
        where: { id: ticket.id },
        data: {
          status: req.body.status,
          ...(req.body.resolutionNotes !== undefined ? { resolutionNotes: req.body.resolutionNotes } : {}),
          ...(req.body.assignedToId ? { assignedToId: req.body.assignedToId } : {}),
          ...(req.body.status === 'RESOLVED' ? { resolvedAt: new Date() } : {}),
        },
      });

      await recordAuditLog({
        actorId: req.user.id,
        actorRole: req.user.roles[0],
        action: 'COMPLAINT_UPDATED',
        entityType: 'ComplaintTicket',
        entityId: ticket.id,
        propertyId: ticket.propertyId,
        changes: req.body,
      });

      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/complaints/:id/escalate',
  requirePermission('complaints:manage'),
  validate({
    body: z.object({
      reason: z.string().trim().min(5).max(500),
      escalatedToId: z.string().uuid().optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const ticket = await prisma.complaintTicket.findUnique({ where: { id: req.params.id } });
      if (!ticket) throw new NotFoundError('Complaint ticket not found');
      assertPropertyAccess(req.user, ticket.propertyId);

      const nextLevel = ticket.escalationLevel + 1;

      const updated = await prisma.$transaction(async (tx) => {
        const t = await tx.complaintTicket.update({
          where: { id: ticket.id },
          data: {
            status: 'ESCALATED',
            escalationLevel: nextLevel,
            ...(req.body.escalatedToId ? { assignedToId: req.body.escalatedToId } : {}),
          },
        });
        await tx.complaintEscalationHistory.create({
          data: {
            ticketId: ticket.id,
            fromLevel: ticket.escalationLevel,
            toLevel: nextLevel,
            escalatedToId: req.body.escalatedToId || null,
            escalatedById: req.user.id,
            reason: req.body.reason,
          },
        });
        return t;
      });

      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
