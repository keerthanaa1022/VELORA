const express = require('express');
const { z } = require('zod');
const prisma = require('../config/prisma');
const { authenticate } = require('../middleware/auth');
const validate = require('../middleware/validate');

const router = express.Router();
router.use(authenticate);

router.get('/', async (req, res, next) => {
  try {
    const items = await prisma.wishlist.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'desc' },
      include: {
        property: {
          include: {
            images: { where: { isPrimary: true }, take: 1 },
            roomTypes: { orderBy: { baseRateInr: 'asc' }, take: 1 },
          },
        },
      },
    });
    res.json({
      success: true,
      data: items.map((w) => ({
        id: w.id,
        propertyId: w.propertyId,
        notes: w.notes,
        createdAt: w.createdAt,
        property: {
          id: w.property.id,
          slug: w.property.slug,
          name: w.property.name,
          city: w.property.city,
          tagline: w.property.tagline,
          ratingAvg: Number(w.property.ratingAvg),
          primaryImage: w.property.images[0]?.url || null,
          startingRateInr: w.property.roomTypes[0] ? Number(w.property.roomTypes[0].baseRateInr) : 0,
        },
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  validate({
    body: z.object({
      propertyId: z.string().uuid(),
      notes: z.string().max(300).optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const item = await prisma.wishlist.upsert({
        where: { userId_propertyId: { userId: req.user.id, propertyId: req.body.propertyId } },
        update: { notes: req.body.notes },
        create: {
          userId: req.user.id,
          propertyId: req.body.propertyId,
          notes: req.body.notes || null,
        },
      });
      res.status(201).json({ success: true, data: item });
    } catch (err) {
      next(err);
    }
  }
);

router.delete('/:propertyId', async (req, res, next) => {
  try {
    await prisma.wishlist.deleteMany({
      where: { userId: req.user.id, propertyId: req.params.propertyId },
    });
    res.json({ success: true, message: 'Removed from wishlist' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
