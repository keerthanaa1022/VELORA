const prisma = require('../config/prisma');
const { BadRequestError } = require('../utils/errors');
const {
  toDecimal,
  roundMoney,
  addMoney,
  subMoney,
  mulMoney,
  divMoney,
  percentOf,
} = require('../utils/money');

/**
 * Indian GST Hotel Tariff Slab calculation:
 * Slab is determined per room-night based on effective discounted nightly rate in INR.
 */
function resolveGstPercent(effectiveNightlyInr, taxConfig) {
  const slabs = taxConfig?.slabs || [
    { maxNightlyInr: 1000, gstPercent: 0 },
    { maxNightlyInr: 7500, gstPercent: 12 },
    { maxNightlyInr: null, gstPercent: 18 },
  ];
  const val = toDecimal(effectiveNightlyInr);
  for (const slab of slabs) {
    if (slab.maxNightlyInr === null || val.lte(slab.maxNightlyInr)) {
      return Number(slab.gstPercent);
    }
  }
  return 18;
}

function classifyAgeCategory(age) {
  if (age <= 2) return 'INFANT';
  if (age <= 11) return 'CHILD';
  return 'ADULT';
}

async function getActiveExchangeRate(targetCurrency) {
  if (targetCurrency === 'INR') return toDecimal(1);
  const row = await prisma.exchangeRate.findFirst({
    where: { fromCurrency: 'USD', toCurrency: 'INR', isActive: true },
    orderBy: { effectiveAt: 'desc' },
  });
  return row ? toDecimal(row.rate) : toDecimal(84.5);
}

/**
 * Authoritative decimal-safe server pricing engine.
 * Order of operations (per business rules):
 * 1. Room subtotal = nightlyRateInr * nights * roomQuantity
 * 2. Extra guest charges (adults beyond base 2/room, paying children above complimentaryChildMaxAge)
 * 3. Apply Coupon BEFORE Loyalty redemption
 * 4. Apply Loyalty points (1 pt = ₹1, capped at 25% of eligible discounted booking value)
 * 5. Compute Indian GST taxes & service fees AFTER discounts
 * 6. Convert to display/transaction currency (INR or USD) using stored exchange rate
 */
async function calculateBookingQuote({
  property,
  roomType,
  ratePlan,
  nights,
  roomQuantity,
  guests = [],
  adultsCount,
  childrenCount = 0,
  infantsCount: _infantsCount = 0,
  couponCode = null,
  loyaltyPointsToRedeem = 0,
  userId = null,
  currency = 'INR',
}) {
  if (nights < 1 || nights > 30) {
    throw new BadRequestError('Stay duration must be between 1 and 30 nights');
  }
  if (adultsCount < 1) {
    throw new BadRequestError('At least one adult is required per booking');
  }

  // Capacity validation across rooms
  const totalCapacity = roomType.maxOccupancy * roomQuantity;
  const payingAndChildCount = adultsCount + childrenCount;
  if (payingAndChildCount > totalCapacity) {
    throw new BadRequestError(
      `Selected ${roomQuantity} room(s) accommodate at most ${totalCapacity} guests (excluding infants 0–2).`
    );
  }

  // Fetch INR nightly rate for this property/roomType/ratePlan
  const rateRow = await prisma.ratePlanPrice.findFirst({
    where: {
      propertyId: property.id,
      roomTypeId: roomType.id,
      ratePlanId: ratePlan.id,
      currency: 'INR',
      isActive: true,
    },
  });

  const nightlyRateInr = rateRow
    ? toDecimal(rateRow.nightlyRate)
    : mulMoney(roomType.baseRateInr, ratePlan.priceMultiplier);

  const roomSubtotalInr = mulMoney(mulMoney(nightlyRateInr, nights), roomQuantity);

  // Extra guest charges: base included adults = 2 per room
  const baseIncludedAdults = 2 * roomQuantity;
  const extraAdults = Math.max(0, adultsCount - baseIncludedAdults);
  let extraGuestChargesInr = mulMoney(mulMoney(property.extraAdultChargeInr, extraAdults), nights);

  // Child charges: complimentary up to property.complimentaryChildMaxAge
  let chargeableChildren = 0;
  if (guests && guests.length > 0) {
    for (const g of guests) {
      if (g.age > property.complimentaryChildMaxAge && g.age <= 11) {
        chargeableChildren += 1;
      }
    }
  } else if (childrenCount > 0) {
    chargeableChildren = childrenCount;
  }

  if (chargeableChildren > 0) {
    extraGuestChargesInr = addMoney(
      extraGuestChargesInr,
      mulMoney(mulMoney(property.extraChildChargeInr, chargeableChildren), nights)
    );
  }

  const grossPreDiscountInr = addMoney(roomSubtotalInr, extraGuestChargesInr);

  // Coupon validation & calculation (BEFORE loyalty!)
  let couponDiscountInr = toDecimal(0);
  let appliedCoupon = null;

  if (couponCode) {
    const normalizedCode = couponCode.trim().toUpperCase();
    const coupon = await prisma.coupon.findUnique({
      where: { code: normalizedCode },
      include: { campaign: true },
    });

    if (!coupon || !coupon.isActive || !coupon.campaign.isActive) {
      throw new BadRequestError('Coupon code is invalid or inactive');
    }

    const now = new Date();
    if (now < coupon.campaign.validFrom || now > coupon.campaign.validTo) {
      throw new BadRequestError('Coupon campaign is outside its validity window');
    }

    if (
      coupon.campaign.eligiblePropertyIds.length > 0 &&
      !coupon.campaign.eligiblePropertyIds.includes(property.id)
    ) {
      throw new BadRequestError('Coupon is not valid for this property');
    }

    if (grossPreDiscountInr.lt(coupon.campaign.minBookingAmountInr)) {
      throw new BadRequestError(
        `Minimum booking value of INR ${coupon.campaign.minBookingAmountInr} required for this coupon`
      );
    }

    if (coupon.campaign.maxTotalUses && coupon.usageCount >= coupon.campaign.maxTotalUses) {
      throw new BadRequestError('Coupon usage limit has been reached');
    }

    if (userId) {
      const userUses = await prisma.couponRedemption.count({
        where: { couponId: coupon.id, userId, status: 'APPLIED' },
      });
      if (userUses >= coupon.campaign.maxUsesPerUser) {
        throw new BadRequestError('You have already reached the usage limit for this coupon');
      }
    }

    if (coupon.campaign.discountType === 'PERCENTAGE') {
      couponDiscountInr = percentOf(grossPreDiscountInr, coupon.campaign.discountValue);
      if (coupon.campaign.maxDiscountInr && couponDiscountInr.gt(coupon.campaign.maxDiscountInr)) {
        couponDiscountInr = toDecimal(coupon.campaign.maxDiscountInr);
      }
    } else {
      couponDiscountInr = toDecimal(coupon.campaign.discountValue);
    }

    if (couponDiscountInr.gt(grossPreDiscountInr)) {
      couponDiscountInr = grossPreDiscountInr;
    }

    appliedCoupon = coupon;
  }

  const afterCouponInr = subMoney(grossPreDiscountInr, couponDiscountInr);

  // Loyalty redemption (max 25% of eligible discounted booking value; 1 pt = ₹1)
  let loyaltyDiscountInr = toDecimal(0);
  let redeemedPoints = 0;

  if (loyaltyPointsToRedeem > 0) {
    if (!userId) {
      throw new BadRequestError('Sign in to redeem VELORA Rewards points');
    }
    if (appliedCoupon && !appliedCoupon.campaign.allowWithLoyalty) {
      throw new BadRequestError('This promotional coupon cannot be combined with loyalty point redemption');
    }

    const loyaltyAccount = await prisma.loyaltyAccount.findUnique({ where: { userId } });
    const availablePts = loyaltyAccount ? loyaltyAccount.pointsBalance : 0;

    if (loyaltyPointsToRedeem > availablePts) {
      throw new BadRequestError(`Insufficient VELORA Rewards balance (${availablePts} pts available)`);
    }

    const maxAllowedRedeemInr = percentOf(afterCouponInr, 25).floor();
    const requestedInr = toDecimal(loyaltyPointsToRedeem).floor();
    if (requestedInr.gt(maxAllowedRedeemInr)) {
      throw new BadRequestError(
        `Loyalty redemption cannot exceed 25% of eligible discounted value (max ${maxAllowedRedeemInr.toNumber()} pts)`
      );
    }

    redeemedPoints = requestedInr.toNumber();
    loyaltyDiscountInr = requestedInr;
  }

  const taxableBaseInr = subMoney(afterCouponInr, loyaltyDiscountInr);
  const effectiveNightlyInr = divMoney(taxableBaseInr, nights * roomQuantity);
  const gstPercent = resolveGstPercent(effectiveNightlyInr, property.taxConfigJson);

  const serviceChargeInr = percentOf(taxableBaseInr, property.serviceChargePercent);
  const municipalFeeInr = mulMoney(
    property.taxConfigJson?.municipalFeeInrPerRoomNight || 0,
    nights * roomQuantity
  );
  const feesAmountInr = addMoney(serviceChargeInr, municipalFeeInr);
  const taxAmountInr = addMoney(
    percentOf(taxableBaseInr, gstPercent),
    percentOf(serviceChargeInr, property.taxConfigJson?.serviceTaxPercent || 18)
  );

  const totalAmountInr = addMoney(taxableBaseInr, taxAmountInr, feesAmountInr);

  // Currency conversion (INR primary reporting currency)
  const usdToInrRate = await getActiveExchangeRate('USD');
  const exchangeRate = currency === 'USD' ? usdToInrRate : toDecimal(1);

  const toTxCurrency = (inrVal) =>
    currency === 'USD' ? roundMoney(divMoney(inrVal, usdToInrRate)) : roundMoney(inrVal);

  return {
    currency,
    exchangeRate: Number(exchangeRate.toFixed(6)),
    nights,
    roomQuantity,
    nightlyRate: toTxCurrency(nightlyRateInr),
    nightlyRateInr: roundMoney(nightlyRateInr),
    roomSubtotal: toTxCurrency(roomSubtotalInr),
    roomSubtotalInr: roundMoney(roomSubtotalInr),
    extraGuestCharges: toTxCurrency(extraGuestChargesInr),
    extraGuestChargesInr: roundMoney(extraGuestChargesInr),
    couponCode: appliedCoupon ? appliedCoupon.code : null,
    couponId: appliedCoupon ? appliedCoupon.id : null,
    couponDiscount: toTxCurrency(couponDiscountInr),
    couponDiscountInr: roundMoney(couponDiscountInr),
    loyaltyPointsRedeemed: redeemedPoints,
    loyaltyDiscount: toTxCurrency(loyaltyDiscountInr),
    loyaltyDiscountInr: roundMoney(loyaltyDiscountInr),
    gstPercent,
    taxAmount: toTxCurrency(taxAmountInr),
    taxAmountInr: roundMoney(taxAmountInr),
    feesAmount: toTxCurrency(feesAmountInr),
    feesAmountInr: roundMoney(feesAmountInr),
    totalAmount: toTxCurrency(totalAmountInr),
    reportingTotalInr: roundMoney(totalAmountInr),
    partial25Amount: toTxCurrency(percentOf(totalAmountInr, 25)),
    partial25AmountInr: roundMoney(percentOf(totalAmountInr, 25)),
    eligiblePointsToEarn: Math.floor(roundMoney(taxableBaseInr) / 200),
  };
}

module.exports = {
  resolveGstPercent,
  classifyAgeCategory,
  getActiveExchangeRate,
  calculateBookingQuote,
};
