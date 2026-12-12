const prisma = require('../config/prisma');
const { convertCurrency, roundMoney } = require('../utils/money');

const CATEGORY_ALIASES = {
  deluxe: 'DELUXE_ROOM',
  'deluxe room': 'DELUXE_ROOM',
  'delux rm': 'DELUXE_ROOM',
  'arabian sea deluxe': 'DELUXE_ROOM',
  'courtyard deluxe': 'DELUXE_ROOM',
  'standard deluxe': 'DELUXE_ROOM',
  premium: 'PREMIUM_ROOM',
  'premium room': 'PREMIUM_ROOM',
  premiere: 'PREMIUM_ROOM',
  'sea view premium': 'PREMIUM_ROOM',
  'heritage premium': 'PREMIUM_ROOM',
  executive: 'EXECUTIVE_SUITE',
  'executive suite': 'EXECUTIVE_SUITE',
  'exec suite': 'EXECUTIVE_SUITE',
  'grand suite': 'EXECUTIVE_SUITE',
  'diplomat suite': 'EXECUTIVE_SUITE',
  presidential: 'PRESIDENTIAL_SUITE',
  'presidential suite': 'PRESIDENTIAL_SUITE',
  'royal presidential': 'PRESIDENTIAL_SUITE',
  'maharaja suite': 'PRESIDENTIAL_SUITE',
  'penthouse suite': 'PRESIDENTIAL_SUITE',
};

const CURRENCY_ALIASES = {
  inr: 'INR',
  'rs.': 'INR',
  rs: 'INR',
  '₹': 'INR',
  usd: 'USD',
  $: 'USD',
  'us$': 'USD',
};

function normalizeRoomCategory(rawCategory) {
  if (!rawCategory || typeof rawCategory !== 'string') return null;
  const cleaned = rawCategory.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  if (CATEGORY_ALIASES[cleaned]) return CATEGORY_ALIASES[cleaned];
  if (cleaned.includes('presidential') || cleaned.includes('maharaja') || cleaned.includes('penthouse')) {
    return 'PRESIDENTIAL_SUITE';
  }
  if (cleaned.includes('executive') || cleaned.includes('exec')) {
    return 'EXECUTIVE_SUITE';
  }
  if (cleaned.includes('premium') || cleaned.includes('premiere')) {
    return 'PREMIUM_ROOM';
  }
  if (cleaned.includes('deluxe') || cleaned.includes('delux')) {
    return 'DELUXE_ROOM';
  }
  return null;
}

function normalizeCurrency(rawCurrency) {
  if (!rawCurrency || typeof rawCurrency !== 'string') return null;
  const cleaned = rawCurrency.trim().toLowerCase();
  return CURRENCY_ALIASES[cleaned] || null;
}

function parseIsoDateStrict(rawDate) {
  if (!rawDate || typeof rawDate !== 'string') return null;
  const trimmed = rawDate.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const d = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return null;
  if (d.toISOString().slice(0, 10) !== trimmed) return null;
  return d;
}

function validateAndNormalizeImportRow(rawRow, sourceType, ctx) {
  const errors = [];
  const propertyCode = rawRow.propertyCode ? String(rawRow.propertyCode).trim().toUpperCase() : null;

  if (!propertyCode || !ctx.propertiesByCode.has(propertyCode)) {
    errors.push(`Invalid or missing propertyCode: "${rawRow.propertyCode ?? ''}"`);
  }

  if (sourceType === 'BOOKINGS' || sourceType === 'GUEST_STAYS') {
    const category = normalizeRoomCategory(rawRow.roomCategory);
    if (!category) {
      errors.push(`Unrecognized room category label: "${rawRow.roomCategory ?? ''}"`);
    }

    const currency = normalizeCurrency(rawRow.currency);
    if (!currency) {
      errors.push(`Unsupported or missing currency: "${rawRow.currency ?? ''}"`);
    }

    const rateNum = Number(rawRow.rateAmount);
    if (!Number.isFinite(rateNum) || rateNum <= 0) {
      errors.push(`Invalid rateAmount: "${rawRow.rateAmount ?? ''}"`);
    }

    const checkIn = parseIsoDateStrict(rawRow.checkInDate);
    const checkOut = parseIsoDateStrict(rawRow.checkOutDate);
    if (!checkIn) errors.push(`Invalid checkInDate: "${rawRow.checkInDate ?? ''}"`);
    if (!checkOut) errors.push(`Invalid checkOutDate: "${rawRow.checkOutDate ?? ''}"`);

    // CRITICAL REQUIREMENT: Do NOT silently modify invalid dates. Quarantine them!
    let nights = null;
    if (checkIn && checkOut) {
      nights = Math.round((checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60 * 24));
      if (nights < 1) {
        errors.push(`checkOutDate (${rawRow.checkOutDate}) must be later than checkInDate (${rawRow.checkInDate})`);
      } else if (nights > 30) {
        errors.push(`Stay length (${nights} nights) exceeds 30-night maximum`);
      }
    }

    const guestEmail = rawRow.guestEmail ? String(rawRow.guestEmail).trim().toLowerCase() : null;
    if (!guestEmail || !guestEmail.includes('@')) {
      errors.push(`Missing or invalid guestEmail: "${rawRow.guestEmail ?? ''}"`);
    }

    const adultsCount = rawRow.adultsCount !== undefined ? Number(rawRow.adultsCount) : 1;
    if (!Number.isInteger(adultsCount) || adultsCount < 1) {
      errors.push(`At least one adult is required; got "${rawRow.adultsCount}"`);
    }

    const dedupKey = `${propertyCode || 'UNK'}|${guestEmail || 'UNK'}|${rawRow.checkInDate || 'UNK'}|${rawRow.checkOutDate || 'UNK'}`;
    if (rawRow.sourceRef && ctx.seenRefs.has(rawRow.sourceRef)) {
      return {
        status: 'DUPLICATE_FLAGGED',
        errors: [`Duplicate sourceRef detected: ${rawRow.sourceRef}`],
        normalized: null,
      };
    }
    if (ctx.seenCompositeKeys.has(dedupKey) && errors.length === 0) {
      return {
        status: 'DUPLICATE_FLAGGED',
        errors: [`Duplicate booking/stay signature detected: ${dedupKey}`],
        normalized: null,
      };
    }

    if (rawRow.sourceRef) ctx.seenRefs.add(rawRow.sourceRef);
    if (errors.length === 0) ctx.seenCompositeKeys.add(dedupKey);

    if (errors.length > 0) {
      return { status: 'QUARANTINED', errors, normalized: null };
    }

    const exchangeRate = currency === 'USD' ? ctx.usdToInrRate : 1;
    const rateInr = currency === 'USD' ? roundMoney(convertCurrency(rateNum, exchangeRate)) : roundMoney(rateNum);

    return {
      status: 'VALID_NORMALIZED',
      errors: [],
      normalized: {
        sourceRef: rawRow.sourceRef || null,
        propertyCode,
        roomCategory: category,
        originalRoomLabel: rawRow.roomCategory,
        checkInDate: rawRow.checkInDate,
        checkOutDate: rawRow.checkOutDate,
        nights,
        originalCurrency: currency,
        originalAmount: roundMoney(rateNum),
        exchangeRate,
        reportingAmountInr: rateInr,
        guestEmail,
        guestName: rawRow.guestName ? String(rawRow.guestName).trim() : 'Valued Guest',
        adultsCount,
        childrenCount: Number(rawRow.childrenCount || 0),
        status: String(rawRow.status || 'CONFIRMED').trim().toUpperCase(),
      },
    };
  }

  if (sourceType === 'ROOM_INVENTORY') {
    const category = normalizeRoomCategory(rawRow.roomCategory);
    if (!category) errors.push(`Unrecognized room category label: "${rawRow.roomCategory ?? ''}"`);
    const roomNumber = rawRow.roomNumber ? String(rawRow.roomNumber).trim() : null;
    if (!roomNumber) errors.push('Missing roomNumber');
    const floor = Number(rawRow.floor);
    if (!Number.isInteger(floor) || floor < 0) errors.push(`Invalid floor: "${rawRow.floor ?? ''}"`);

    const dedupKey = `${propertyCode || 'UNK'}|${roomNumber || 'UNK'}`;
    if (ctx.seenCompositeKeys.has(dedupKey)) {
      return {
        status: 'DUPLICATE_FLAGGED',
        errors: [`Duplicate room inventory record for ${dedupKey}`],
        normalized: null,
      };
    }
    ctx.seenCompositeKeys.add(dedupKey);

    if (errors.length > 0) return { status: 'QUARANTINED', errors, normalized: null };

    return {
      status: 'VALID_NORMALIZED',
      errors: [],
      normalized: {
        propertyCode,
        roomCategory: category,
        originalRoomLabel: rawRow.roomCategory,
        roomNumber,
        floor,
        housekeepingStatus: String(rawRow.housekeepingStatus || 'READY_FOR_OCCUPANCY')
          .trim()
          .toUpperCase()
          .replace(/\s+/g, '_'),
      },
    };
  }

  if (sourceType === 'GUEST_REVIEWS') {
    const rating = Number(rawRow.overallRating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      errors.push(`Rating must be integer 1–5; got "${rawRow.overallRating ?? ''}"`);
    }
    if (!rawRow.comment || String(rawRow.comment).trim().length < 5) {
      errors.push('Review comment is missing or too short');
    }
    if (!rawRow.guestEmail || !String(rawRow.guestEmail).includes('@')) {
      errors.push('Invalid guestEmail');
    }
    const dedupKey = `${propertyCode || 'UNK'}|${rawRow.guestEmail || 'UNK'}|${rawRow.bookingRef || 'NONE'}`;
    if (ctx.seenCompositeKeys.has(dedupKey)) {
      return {
        status: 'DUPLICATE_FLAGGED',
        errors: [`Duplicate review record for ${dedupKey}`],
        normalized: null,
      };
    }
    ctx.seenCompositeKeys.add(dedupKey);

    if (errors.length > 0) return { status: 'QUARANTINED', errors, normalized: null };

    return {
      status: 'VALID_NORMALIZED',
      errors: [],
      normalized: {
        propertyCode,
        guestEmail: String(rawRow.guestEmail).trim().toLowerCase(),
        bookingRef: rawRow.bookingRef || null,
        overallRating: rating,
        title: String(rawRow.title || 'Memorable Stay').trim(),
        comment: String(rawRow.comment).trim(),
      },
    };
  }

  return {
    status: 'QUARANTINED',
    errors: [`Unsupported import sourceType: ${sourceType}`],
    normalized: null,
  };
}

async function runImportBatch({ batchName, sourceType, rows, importedById = null, usdToInrRate = 84.5 }) {
  const properties = await prisma.property.findMany({ select: { id: true, code: true } });
  const propertiesByCode = new Map(properties.map((p) => [p.code, p]));
  const ctx = {
    propertiesByCode,
    usdToInrRate,
    seenRefs: new Set(),
    seenCompositeKeys: new Set(),
  };

  const batch = await prisma.importBatch.create({
    data: {
      batchName,
      sourceType,
      totalRecords: rows.length,
      status: 'PROCESSING',
      importedById,
    },
  });

  let validRecords = 0;
  let quarantinedRecords = 0;
  let duplicateRecords = 0;

  const recordCreates = rows.map((rawRow, idx) => {
    const res = validateAndNormalizeImportRow(rawRow, sourceType, ctx);
    if (res.status === 'VALID_NORMALIZED') validRecords += 1;
    else if (res.status === 'QUARANTINED') quarantinedRecords += 1;
    else if (res.status === 'DUPLICATE_FLAGGED') duplicateRecords += 1;

    return {
      batchId: batch.id,
      sourceRowNumber: idx + 1,
      sourceIdentifier: rawRow.sourceRef ? String(rawRow.sourceRef) : null,
      rawPayloadJson: rawRow,
      normalizedPayloadJson: res.normalized,
      status: res.status,
      validationErrorsJson: res.errors.length > 0 ? res.errors : null,
    };
  });

  await prisma.importRecord.createMany({ data: recordCreates });

  const finalStatus = quarantinedRecords > 0 || duplicateRecords > 0 ? 'COMPLETED_WITH_QUARANTINE' : 'COMPLETED';

  return prisma.importBatch.update({
    where: { id: batch.id },
    data: {
      validRecords,
      quarantinedRecords,
      duplicateRecords,
      status: finalStatus,
      completedAt: new Date(),
    },
    include: {
      _count: { select: { records: true } },
    },
  });
}

module.exports = {
  normalizeRoomCategory,
  normalizeCurrency,
  parseIsoDateStrict,
  validateAndNormalizeImportRow,
  runImportBatch,
};
