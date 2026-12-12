const express = require('express');
const { z } = require('zod');
const prisma = require('../config/prisma');
const validate = require('../middleware/validate');
const { authenticate, requirePermission, assertPropertyAccess } = require('../middleware/auth');
const { recordAuditLog } = require('../services/audit.service');
const { BadRequestError, ForbiddenError, NotFoundError, ConflictError } = require('../utils/errors');

const router = express.Router();

async function recalculatePropertyRating(propertyId) {
  const agg = await prisma.review.aggregate({
    where: { propertyId, status: 'PUBLISHED' },
    _avg: { overallRating: true },
    _count: { id: true },
  });
  await prisma.property.update({
    where: { id: propertyId },
    data: {
      ratingAvg: agg._avg.overallRating ? Number(agg._avg.overallRating.toFixed(2)) : 0,
      reviewCount: agg._count.id,
    },
  });
}

// Public property reviews with sorting: helpful | newest | highest
router.get('/property/:propertyId', async (req, res, next) => {
  try {
    const sort = req.query.sort || 'helpful';
    const orderBy =
      sort === 'newest'
        ? [{ createdAt: 'desc' }]
        : sort === 'highest'
        ? [{ overallRating: 'desc' }, { createdAt: 'desc' }]
        : [{ helpfulCount: 'desc' }, { createdAt: 'desc' }];

    const reviews = await prisma.review.findMany({
      where: { propertyId: req.params.propertyId, status: 'PUBLISHED' },
      orderBy,
      include: {
        user: { select: { firstName: true, lastName: true } },
      },
    });
    res.json({ success: true, data: reviews });
  } catch (err) {
    next(err);
  }
});

// Guest submit review (ONLY completed stays, 1 per booking, auto-published)
router.post(
  '/',
  authenticate,
  validate({
    body: z.object({
      bookingId: z.string().uuid(),
      overallRating: z.number().int().min(1).max(5),
      cleanlinessRating: z.number().int().min(1).max(5),
      serviceRating: z.number().int().min(1).max(5),
      locationRating: z.number().int().min(1).max(5),
      valueRating: z.number().int().min(1).max(5),
      title: z.string().trim().min(3).max(150),
      comment: z.string().trim().min(10).max(2000),
    }),
  }),
  async (req, res, next) => {
    try {
      const booking = await prisma.booking.findUnique({ where: { id: req.body.bookingId } });
      if (!booking) throw new NotFoundError('Booking not found');
      if (booking.guestId !== req.user.id) throw new ForbiddenError('You can only review your own booking');
      if (booking.status !== 'CHECKED_OUT') {
        throw new BadRequestError('Only completed stays (CHECKED_OUT) are eligible for review');
      }

      const existing = await prisma.review.findUnique({ where: { bookingId: booking.id } });
      if (existing) {
        throw new ConflictError('A review has already been submitted for this booking');
      }

      const review = await prisma.review.create({
        data: {
          bookingId: booking.id,
          propertyId: booking.propertyId,
          userId: req.user.id,
          overallRating: req.body.overallRating,
          cleanlinessRating: req.body.cleanlinessRating,
          serviceRating: req.body.serviceRating,
          locationRating: req.body.locationRating,
          valueRating: req.body.valueRating,
          title: req.body.title,
          comment: req.body.comment,
          status: 'PUBLISHED',
        },
      });

      await recalculatePropertyRating(booking.propertyId);

      await recordAuditLog({
        actorId: req.user.id,
        actorRole: 'GUEST',
        action: 'REVIEW_PUBLISHED',
        entityType: 'Review',
        entityId: review.id,
        propertyId: booking.propertyId,
      });

      res.status(201).json({ success: true, data: review });
    } catch (err) {
      next(err);
    }
  }
);

// Vote review helpfulness
router.post(
  '/:id/helpful',
  authenticate,
  validate({ body: z.object({ isHelpful: z.boolean().default(true) }) }),
  async (req, res, next) => {
    try {
      const review = await prisma.review.findUnique({ where: { id: req.params.id } });
      if (!review) throw new NotFoundError('Review not found');

      await prisma.reviewHelpfulnessVote.upsert({
        where: { reviewId_userId: { reviewId: review.id, userId: req.user.id } },
        update: { isHelpful: req.body.isHelpful },
        create: { reviewId: review.id, userId: req.user.id, isHelpful: req.body.isHelpful },
      });

      const helpfulCount = await prisma.reviewHelpfulnessVote.count({
        where: { reviewId: review.id, isHelpful: true },
      });

      const updated = await prisma.review.update({
        where: { id: review.id },
        data: { helpfulCount },
      });

      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

// Staff moderation (audit-logged)
router.patch(
  '/:id/moderate',
  authenticate,
  requirePermission('reviews:moderate'),
  validate({
    body: z.object({
      status: z.enum(['PUBLISHED', 'FLAGGED', 'HIDDEN']),
      moderationNotes: z.string().trim().min(3).max(500),
    }),
  }),
  async (req, res, next) => {
    try {
      const review = await prisma.review.findUnique({ where: { id: req.params.id } });
      if (!review) throw new NotFoundError('Review not found');
      assertPropertyAccess(req.user, review.propertyId);

      const updated = await prisma.review.update({
        where: { id: review.id },
        data: {
          status: req.body.status,
          moderationNotes: req.body.moderationNotes,
          moderatedById: req.user.id,
          moderatedAt: new Date(),
        },
      });

      await recalculatePropertyRating(review.propertyId);

      await recordAuditLog({
        actorId: req.user.id,
        actorRole: req.user.roles[0],
        action: `REVIEW_MODERATED_${req.body.status}`,
        entityType: 'Review',
        entityId: review.id,
        propertyId: review.propertyId,
        changes: { previousStatus: review.status, newStatus: req.body.status, notes: req.body.moderationNotes },
      });

      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
