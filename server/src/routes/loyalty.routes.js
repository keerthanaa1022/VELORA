const express = require('express');
const { z } = require('zod');
const prisma = require('../config/prisma');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { getOrCreateLoyaltyAccount } = require('../services/loyalty.service');
const { BadRequestError } = require('../utils/errors');

const router = express.Router();
router.use(authenticate);

router.get('/my', async (req, res, next) => {
  try {
    const account = await getOrCreateLoyaltyAccount(req.user.id);
    const full = await prisma.loyaltyAccount.findUnique({
      where: { id: account.id },
      include: {
        transactions: {
          orderBy: { createdAt: 'desc' },
          include: {
            booking: { select: { bookingReference: true, property: { select: { name: true } } } },
          },
        },
      },
    });
    res.json({ success: true, data: full });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/validate-coupon',
  validate({
    body: z.object({
      code: z.string().trim().min(2),
      propertyId: z.string().uuid(),
      bookingSubtotalInr: z.number().positive(),
    }),
  }),
  async (req, res, next) => {
    try {
      const coupon = await prisma.coupon.findUnique({
        where: { code: req.body.code.toUpperCase() },
        include: { campaign: true },
      });
      if (!coupon || !coupon.isActive || !coupon.campaign.isActive) {
        throw new BadRequestError('Invalid or expired coupon code');
      }
      const now = new Date();
      if (now < coupon.campaign.validFrom || now > coupon.campaign.validTo) {
        throw new BadRequestError('Coupon campaign is outside validity dates');
      }
      if (
        coupon.campaign.eligiblePropertyIds.length > 0 &&
        !coupon.campaign.eligiblePropertyIds.includes(req.body.propertyId)
      ) {
        throw new BadRequestError('Coupon is not valid at this property');
      }
      if (req.body.bookingSubtotalInr < Number(coupon.campaign.minBookingAmountInr)) {
        throw new BadRequestError(`Minimum booking value ₹${coupon.campaign.minBookingAmountInr} required`);
      }

      res.json({
        success: true,
        data: {
          code: coupon.code,
          campaignName: coupon.campaign.name,
          discountType: coupon.campaign.discountType,
          discountValue: Number(coupon.campaign.discountValue),
          maxDiscountInr: coupon.campaign.maxDiscountInr ? Number(coupon.campaign.maxDiscountInr) : null,
          allowWithLoyalty: coupon.campaign.allowWithLoyalty,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
