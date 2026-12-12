const { resolveGstPercent, classifyAgeCategory } = require('../../src/services/pricing.service');
const { calculateCancellationPenalty } = require('../../src/services/booking.service');
const {
  normalizeRoomCategory,
  normalizeCurrency,
  validateAndNormalizeImportRow,
} = require('../../src/services/import.service');
const logger = require('../../src/config/logger');

describe('VELORA Business Rules & Normalization Unit Tests', () => {
  test('Indian GST hotel slab rules resolve accurately', () => {
    const config = {
      slabs: [
        { maxNightlyInr: 1000, gstPercent: 0 },
        { maxNightlyInr: 7500, gstPercent: 12 },
        { maxNightlyInr: null, gstPercent: 18 },
      ],
    };
    expect(resolveGstPercent(950, config)).toBe(0);
    expect(resolveGstPercent(7500, config)).toBe(12);
    expect(resolveGstPercent(18500, config)).toBe(18);
  });

  test('Guest age categories classify Infants (0-2), Children (3-11), Adults (12+)', () => {
    expect(classifyAgeCategory(0)).toBe('INFANT');
    expect(classifyAgeCategory(2)).toBe('INFANT');
    expect(classifyAgeCategory(3)).toBe('CHILD');
    expect(classifyAgeCategory(11)).toBe('CHILD');
    expect(classifyAgeCategory(12)).toBe('ADULT');
  });

  test('Cancellation penalties enforce Flexible (48h), Standard (24h), and Non-refundable rules', () => {
    const checkIn72h = new Date(Date.now() + 72 * 3600000);
    const checkIn10h = new Date(Date.now() + 10 * 3600000);

    const flexFree = calculateCancellationPenalty({
      checkInDate: checkIn72h,
      paidAmount: 40000,
      bookingRooms: [{ nightlyRate: 20000, ratePlan: { code: 'FLEXIBLE', freeCancellationHours: 48, isRefundable: true } }],
    });
    expect(flexFree.isFreeCancellation).toBe(true);
    expect(flexFree.cancellationFee).toBe(0);
    expect(flexFree.refundableAmount).toBe(40000);

    const stdLate = calculateCancellationPenalty({
      checkInDate: checkIn10h,
      paidAmount: 40000,
      bookingRooms: [{ nightlyRate: 18000, ratePlan: { code: 'STANDARD', freeCancellationHours: 24, isRefundable: true } }],
    });
    expect(stdLate.isFreeCancellation).toBe(false);
    expect(stdLate.cancellationFee).toBe(18000);
    expect(stdLate.refundableAmount).toBe(22000);

    const nonRef = calculateCancellationPenalty({
      checkInDate: checkIn72h,
      paidAmount: 30000,
      bookingRooms: [{ nightlyRate: 15000, ratePlan: { code: 'NON_REFUNDABLE', freeCancellationHours: 0, isRefundable: false } }],
    });
    expect(nonRef.isFreeCancellation).toBe(false);
    expect(nonRef.refundableAmount).toBe(0);
  });

  test('Messy import normalization handles aliases, currencies, quarantines invalid dates without modification, and flags duplicates', () => {
    expect(normalizeRoomCategory('Delux Rm')).toBe('DELUXE_ROOM');
    expect(normalizeRoomCategory('Exec Suite')).toBe('EXECUTIVE_SUITE');
    expect(normalizeCurrency('Rs.')).toBe('INR');
    expect(normalizeCurrency('$')).toBe('USD');

    const ctx = {
      propertiesByCode: new Map([['VLR-BOM-MAR', { id: 'p1', code: 'VLR-BOM-MAR' }]]),
      usdToInrRate: 84.5,
      seenRefs: new Set(),
      seenCompositeKeys: new Set(),
    };

    const validUsd = validateAndNormalizeImportRow(
      {
        sourceRef: 'R1',
        propertyCode: 'VLR-BOM-MAR',
        roomCategory: 'Maharaja Suite',
        checkInDate: '2026-12-10',
        checkOutDate: '2026-12-12',
        currency: '$',
        rateAmount: 500,
        guestEmail: 'a@example.com',
        adultsCount: 2,
      },
      'BOOKINGS',
      ctx
    );
    expect(validUsd.status).toBe('VALID_NORMALIZED');
    expect(validUsd.normalized.roomCategory).toBe('PRESIDENTIAL_SUITE');
    expect(validUsd.normalized.reportingAmountInr).toBe(42250);

    const badDates = validateAndNormalizeImportRow(
      {
        sourceRef: 'R2',
        propertyCode: 'VLR-BOM-MAR',
        roomCategory: 'Deluxe',
        checkInDate: '2026-12-15',
        checkOutDate: '2026-12-12',
        currency: 'INR',
        rateAmount: 15000,
        guestEmail: 'b@example.com',
        adultsCount: 1,
      },
      'BOOKINGS',
      ctx
    );
    expect(badDates.status).toBe('QUARANTINED');
    expect(badDates.normalized).toBeNull();
    expect(badDates.errors[0]).toContain('must be later than');

    const dup = validateAndNormalizeImportRow(
      {
        sourceRef: 'R1',
        propertyCode: 'VLR-BOM-MAR',
        roomCategory: 'Deluxe',
        checkInDate: '2026-12-10',
        checkOutDate: '2026-12-12',
        currency: 'INR',
        rateAmount: 15000,
        guestEmail: 'a@example.com',
        adultsCount: 2,
      },
      'BOOKINGS',
      ctx
    );
    expect(dup.status).toBe('DUPLICATE_FLAGGED');
  });

  test('Logger redacts sensitive fields including passwords, OTPs, and tokens', () => {
    const redacted = logger.redactObject({
      email: 'staff@velora.demo',
      password: 'SecretPassword!1',
      otp: '123456',
      refreshToken: 'abc.def',
      nested: { cvv: '999', safe: 'ok' },
    });
    expect(redacted.email).toBe('staff@velora.demo');
    expect(redacted.password).toBe('[REDACTED]');
    expect(redacted.otp).toBe('[REDACTED]');
    expect(redacted.refreshToken).toBe('[REDACTED]');
    expect(redacted.nested.cvv).toBe('[REDACTED]');
    expect(redacted.nested.safe).toBe('ok');
  });
});
