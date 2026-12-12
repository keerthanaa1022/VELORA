const express = require('express');
const { z } = require('zod');
const prisma = require('../config/prisma');
const waitlistService = require('../services/waitlist.service');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

router.get('/my', async (req, res, next) => {
  try {
    const entries = await prisma.waitlist.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'desc' },
      include: {
        property: { select: { id: true, slug: true, name: true, city: true } },
        roomType: { select: { id: true, displayName: true, category: true } },
      },
    });
    res.json({ success: true, data: entries });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  validate({
    body: z.object({
      propertyId: z.string().uuid(),
      roomTypeId: z.string().uuid(),
      checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      roomsRequested: z.number().int().min(1).max(5).default(1),
      adultsCount: z.number().int().min(1).max(10).default(1),
      childrenCount: z.number().int().min(0).max(10).default(0),
    }),
  }),
  async (req, res, next) => {
    try {
      const entry = await waitlistService.joinWaitlist({
        ...req.body,
        userId: req.user.id,
      });
      res.status(201).json({ success: true, data: entry });
    } catch (err) {
      next(err);
    }
  }
);

router.delete('/:id', async (req, res, next) => {
  try {
    const entry = await waitlistService.cancelWaitlistEntry(req.params.id, req.user.id);
    res.json({ success: true, data: entry });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
