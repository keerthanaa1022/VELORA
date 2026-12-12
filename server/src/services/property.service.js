const prisma = require('../config/prisma');
const { NotFoundError, BadRequestError } = require('../utils/errors');

function parseDateOnly(str) {
  const d = new Date(`${str}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) throw new BadRequestError(`Invalid date: ${str}`);
  return d;
}

function formatDateOnly(d) {
  return d.toISOString().slice(0, 10);
}

/**
 * Counts how many physical rooms of a roomType are available for [checkInDate, checkOutDate)
 * accounting for:
 * 1) Rooms with isBookable = true and housekeepingStatus != UNDER_MAINTENANCE
 * 2) Active RoomBlocks overlapping [checkInDate, checkOutDate)
 * 3) Active BookingRooms (RESERVED, ALLOCATED, CHECKED_IN) overlapping [checkInDate, checkOutDate)
 * 4) Active un-expired InventoryHolds overlapping [checkInDate, checkOutDate)
 */
async function getRoomTypeAvailability({ propertyId, roomTypeId, checkInDate, checkOutDate, excludeHoldId = null, tx = null }) {
  const db = tx || prisma;

  const bookableRooms = await db.room.findMany({
    where: {
      propertyId,
      roomTypeId,
      isBookable: true,
      housekeepingStatus: { not: 'UNDER_MAINTENANCE' },
    },
    select: { id: true, roomNumber: true, floor: true, housekeepingStatus: true },
  });

  if (bookableRooms.length === 0) {
    return { totalBookable: 0, availableCount: 0, availableRoomIds: [], availableRooms: [] };
  }

  const roomIds = bookableRooms.map((r) => r.id);

  // Overlapping active room blocks
  const blocks = await db.roomBlock.findMany({
    where: {
      roomId: { in: roomIds },
      isActive: true,
      startDate: { lt: checkOutDate },
      endDate: { gt: checkInDate },
    },
    select: { roomId: true },
  });
  const blockedRoomIds = new Set(blocks.map((b) => b.roomId));

  // Overlapping active booking rooms (half-open [checkInDate, checkOutDate))
  const overlappingAllocations = await db.bookingRoom.findMany({
    where: {
      propertyId,
      roomTypeId,
      status: { in: ['RESERVED', 'ALLOCATED', 'CHECKED_IN'] },
      checkInDate: { lt: checkOutDate },
      checkOutDate: { gt: checkInDate },
    },
    select: { roomId: true },
  });

  const allocatedRoomIds = new Set();
  let unallocatedReservationsCount = 0;
  for (const br of overlappingAllocations) {
    if (br.roomId) allocatedRoomIds.add(br.roomId);
    else unallocatedReservationsCount += 1;
  }

  // Active inventory holds
  const activeHolds = await db.inventoryHold.findMany({
    where: {
      propertyId,
      roomTypeId,
      status: 'ACTIVE',
      expiresAt: { gt: new Date() },
      checkInDate: { lt: checkOutDate },
      checkOutDate: { gt: checkInDate },
      ...(excludeHoldId ? { id: { not: excludeHoldId } } : {}),
    },
    select: { quantity: true },
  });

  const heldQty = activeHolds.reduce((sum, h) => sum + h.quantity, 0);

  const freeRooms = bookableRooms.filter(
    (r) => !blockedRoomIds.has(r.id) && !allocatedRoomIds.has(r.id)
  );
  const availableCount = Math.max(0, freeRooms.length - unallocatedReservationsCount - heldQty);

  return {
    totalBookable: bookableRooms.length,
    availableCount,
    availableRoomIds: freeRooms.slice(0, availableCount).map((r) => r.id),
    availableRooms: freeRooms,
  };
}

async function listProperties(filters = {}) {
  const {
    search,
    city,
    checkIn,
    checkOut,
    adults = 2,
    children = 0,
    rooms = 1,
    minPrice,
    maxPrice,
    amenities,
    roomCategory,
    minRating,
    availableOnly,
    sort = 'recommended',
    page = 1,
    limit = 20,
  } = filters;

  const where = {
    isActive: true,
    contentStatus: 'APPROVED',
  };

  if (city) {
    where.city = { equals: city, mode: 'insensitive' };
  }

  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { city: { contains: search, mode: 'insensitive' } },
      { state: { contains: search, mode: 'insensitive' } },
      { themeCategory: { contains: search, mode: 'insensitive' } },
      { tagline: { contains: search, mode: 'insensitive' } },
    ];
  }

  if (minRating !== undefined) {
    where.ratingAvg = { gte: Number(minRating) };
  }

  if (amenities) {
    const codeList = Array.isArray(amenities)
      ? amenities
      : String(amenities)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
    if (codeList.length > 0) {
      where.AND = codeList.map((code) => ({
        amenities: { some: { amenity: { code } } },
      }));
    }
  }

  if (roomCategory) {
    where.roomTypes = { some: { category: roomCategory } };
  }

  const properties = await prisma.property.findMany({
    where,
    include: {
      images: { orderBy: [{ isPrimary: 'desc' }, { displayOrder: 'asc' }], take: 3 },
      amenities: { include: { amenity: true } },
      roomTypes: {
        orderBy: { baseRateInr: 'asc' },
        select: {
          id: true,
          category: true,
          displayName: true,
          baseRateInr: true,
          maxAdults: true,
          maxChildren: true,
          maxOccupancy: true,
        },
      },
    },
  });

  const hasDates = Boolean(checkIn && checkOut);
  const checkInDate = hasDates ? parseDateOnly(checkIn) : null;
  const checkOutDate = hasDates ? parseDateOnly(checkOut) : null;
  const neededRooms = Number(rooms) || 1;
  const totalGuestsPerRoom = Math.ceil((Number(adults) + Number(children)) / neededRooms);

  const enriched = [];
  for (const prop of properties) {
    const matchingRoomTypes = prop.roomTypes.filter((rt) => {
      if (roomCategory && rt.category !== roomCategory) return false;
      if (rt.maxOccupancy < totalGuestsPerRoom) return false;
      return true;
    });

    const lowestRate = matchingRoomTypes.length > 0
      ? Number(matchingRoomTypes[0].baseRateInr)
      : prop.roomTypes.length > 0
      ? Number(prop.roomTypes[0].baseRateInr)
      : 0;

    if (minPrice !== undefined && lowestRate < Number(minPrice)) continue;
    if (maxPrice !== undefined && lowestRate > Number(maxPrice)) continue;

    let isAvailableForSearch = true;
    let availableRoomsTotal = null;

    if (hasDates && checkOutDate > checkInDate) {
      let totalFree = 0;
      for (const rt of matchingRoomTypes) {
        const av = await getRoomTypeAvailability({
          propertyId: prop.id,
          roomTypeId: rt.id,
          checkInDate,
          checkOutDate,
        });
        totalFree += av.availableCount;
      }
      availableRoomsTotal = totalFree;
      isAvailableForSearch = totalFree >= neededRooms;
    }

    if (availableOnly && !isAvailableForSearch) continue;

    enriched.push({
      id: prop.id,
      slug: prop.slug,
      code: prop.code,
      name: prop.name,
      tagline: prop.tagline,
      themeCategory: prop.themeCategory,
      city: prop.city,
      state: prop.state,
      ratingAvg: Number(prop.ratingAvg),
      reviewCount: prop.reviewCount,
      isFeatured: prop.isFeatured,
      startingRateInr: lowestRate,
      availableRoomsTotal,
      isAvailableForSearch,
      images: prop.images,
      amenities: prop.amenities.map((pa) => ({
        code: pa.amenity.code,
        name: pa.amenity.name,
        category: pa.amenity.category,
        icon: pa.amenity.icon,
      })),
      roomTypes: prop.roomTypes.map((rt) => ({
        ...rt,
        baseRateInr: Number(rt.baseRateInr),
      })),
    });
  }

  // Sorting
  enriched.sort((a, b) => {
    switch (sort) {
      case 'price_asc':
        return a.startingRateInr - b.startingRateInr;
      case 'price_desc':
        return b.startingRateInr - a.startingRateInr;
      case 'rating_desc':
        return b.ratingAvg - a.ratingAvg;
      case 'alphabetical':
        return a.name.localeCompare(b.name);
      case 'recommended':
      default:
        if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
        return b.ratingAvg - a.ratingAvg;
    }
  });

  const p = Math.max(1, Number(page) || 1);
  const l = Math.min(50, Math.max(1, Number(limit) || 20));
  const total = enriched.length;
  const items = enriched.slice((p - 1) * l, p * l);

  return {
    items,
    pagination: {
      page: p,
      limit: l,
      total,
      totalPages: Math.ceil(total / l),
    },
  };
}

async function getPropertyBySlugOrId(slugOrId, { checkIn, checkOut } = {}) {
  const property = await prisma.property.findFirst({
    where: {
      OR: [{ slug: slugOrId }, { id: slugOrId }],
      isActive: true,
    },
    include: {
      images: { orderBy: [{ isPrimary: 'desc' }, { displayOrder: 'asc' }] },
      amenities: { include: { amenity: true } },
      roomTypes: {
        orderBy: { baseRateInr: 'asc' },
        include: {
          ratePlanPrices: {
            where: { isActive: true },
            include: { ratePlan: true },
          },
        },
      },
      hotelServices: {
        where: { isAvailable: true },
        orderBy: { category: 'asc' },
      },
      reviews: {
        where: { status: 'PUBLISHED' },
        orderBy: [{ helpfulCount: 'desc' }, { createdAt: 'desc' }],
        take: 20,
        include: {
          user: { select: { firstName: true, lastName: true } },
        },
      },
    },
  });

  if (!property) {
    throw new NotFoundError('Property not found');
  }

  const hasDates = Boolean(checkIn && checkOut);
  const checkInDate = hasDates ? parseDateOnly(checkIn) : null;
  const checkOutDate = hasDates ? parseDateOnly(checkOut) : null;

  const roomTypesWithAvail = [];
  for (const rt of property.roomTypes) {
    let availability = null;
    if (hasDates && checkOutDate > checkInDate) {
      availability = await getRoomTypeAvailability({
        propertyId: property.id,
        roomTypeId: rt.id,
        checkInDate,
        checkOutDate,
      });
    } else {
      const totalBookable = await prisma.room.count({
        where: {
          propertyId: property.id,
          roomTypeId: rt.id,
          isBookable: true,
          housekeepingStatus: { not: 'UNDER_MAINTENANCE' },
        },
      });
      availability = { totalBookable, availableCount: totalBookable };
    }

    roomTypesWithAvail.push({
      id: rt.id,
      category: rt.category,
      displayName: rt.displayName,
      description: rt.description,
      maxAdults: rt.maxAdults,
      maxChildren: rt.maxChildren,
      maxOccupancy: rt.maxOccupancy,
      baseAreaSqFt: rt.baseAreaSqFt,
      bedConfiguration: rt.bedConfiguration,
      baseRateInr: Number(rt.baseRateInr),
      amenities: rt.amenitiesJson,
      availableCount: availability.availableCount,
      totalBookable: availability.totalBookable,
      availabilityStatus:
        availability.availableCount === 0
          ? 'SOLD_OUT'
          : availability.availableCount <= 3
          ? 'LIMITED'
          : 'AVAILABLE',
      ratePlans: rt.ratePlanPrices.map((rp) => ({
        ratePlanId: rp.ratePlan.id,
        code: rp.ratePlan.code,
        name: rp.ratePlan.name,
        description: rp.ratePlan.description,
        freeCancellationHours: rp.ratePlan.freeCancellationHours,
        isRefundable: rp.ratePlan.isRefundable,
        currency: rp.currency,
        nightlyRate: Number(rp.nightlyRate),
      })),
    });
  }

  return {
    ...property,
    ratingAvg: Number(property.ratingAvg),
    extraChildChargeInr: Number(property.extraChildChargeInr),
    extraAdultChargeInr: Number(property.extraAdultChargeInr),
    serviceChargePercent: Number(property.serviceChargePercent),
    amenities: property.amenities.map((pa) => ({
      code: pa.amenity.code,
      name: pa.amenity.name,
      category: pa.amenity.category,
      icon: pa.amenity.icon,
      openingHours: pa.openingHours,
      isComplimentary: pa.isComplimentary,
    })),
    roomTypes: roomTypesWithAvail,
  };
}

async function compareProperties(propertyIds) {
  if (!Array.isArray(propertyIds) || propertyIds.length < 2 || propertyIds.length > 3) {
    throw new BadRequestError('Please select 2 or 3 properties to compare');
  }

  const properties = await prisma.property.findMany({
    where: {
      OR: [{ id: { in: propertyIds } }, { slug: { in: propertyIds } }],
      isActive: true,
    },
    include: {
      images: { where: { isPrimary: true }, take: 1 },
      amenities: { include: { amenity: true } },
      roomTypes: { orderBy: { baseRateInr: 'asc' } },
      rooms: { where: { isBookable: true, housekeepingStatus: { not: 'UNDER_MAINTENANCE' } }, select: { id: true } },
    },
  });

  return properties.map((p) => ({
    id: p.id,
    slug: p.slug,
    name: p.name,
    city: p.city,
    state: p.state,
    themeCategory: p.themeCategory,
    ratingAvg: Number(p.ratingAvg),
    reviewCount: p.reviewCount,
    startingRateInr: p.roomTypes[0] ? Number(p.roomTypes[0].baseRateInr) : 0,
    primaryImage: p.images[0]?.url || null,
    amenities: p.amenities.map((a) => a.amenity.name),
    facilities: p.facilitiesJson,
    roomCategories: p.roomTypes.map((rt) => ({
      category: rt.category,
      displayName: rt.displayName,
      baseRateInr: Number(rt.baseRateInr),
      maxOccupancy: rt.maxOccupancy,
    })),
    totalBookableRooms: p.rooms.length,
  }));
}

async function getAvailabilityCalendar({ slugOrId, roomTypeId, month }) {
  const property = await prisma.property.findFirst({
    where: { OR: [{ slug: slugOrId }, { id: slugOrId }], isActive: true },
    include: { roomTypes: true },
  });
  if (!property) throw new NotFoundError('Property not found');

  const targetRoomType = roomTypeId
    ? property.roomTypes.find((rt) => rt.id === roomTypeId)
    : property.roomTypes[0];
  if (!targetRoomType) throw new NotFoundError('Room type not found');

  const targetMonth = month || new Date().toISOString().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(targetMonth)) {
    throw new BadRequestError('Month must be in YYYY-MM format');
  }
  const [yearNum, monthNum] = targetMonth.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(yearNum, monthNum, 0)).getUTCDate();

  const days = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const start = new Date(Date.UTC(yearNum, monthNum - 1, day));
    const end = new Date(Date.UTC(yearNum, monthNum - 1, day + 1));
    const av = await getRoomTypeAvailability({
      propertyId: property.id,
      roomTypeId: targetRoomType.id,
      checkInDate: start,
      checkOutDate: end,
    });
    const status =
      av.availableCount === 0 ? 'SOLD_OUT' : av.availableCount <= 3 ? 'LIMITED' : 'AVAILABLE';
    days.push({
      date: formatDateOnly(start),
      availableCount: av.availableCount,
      totalBookable: av.totalBookable,
      status,
    });
  }

  // Build sold-out alternatives if any day is sold out
  const hasSoldOut = days.some((d) => d.status === 'SOLD_OUT');
  let alternatives = null;
  if (hasSoldOut) {
    const altDates = days.filter((d) => d.status !== 'SOLD_OUT').slice(0, 5).map((d) => d.date);
    const otherCategories = property.roomTypes
      .filter((rt) => rt.id !== targetRoomType.id)
      .map((rt) => ({ id: rt.id, category: rt.category, displayName: rt.displayName, baseRateInr: Number(rt.baseRateInr) }));
    const otherProperties = await prisma.property.findMany({
      where: { id: { not: property.id }, isActive: true },
      take: 3,
      select: { id: true, slug: true, name: true, city: true, ratingAvg: true },
    });
    alternatives = {
      alternativeDates: altDates,
      alternativeRoomCategories: otherCategories,
      otherProperties: otherProperties.map((op) => ({ ...op, ratingAvg: Number(op.ratingAvg) })),
    };
  }

  return {
    propertyId: property.id,
    propertyName: property.name,
    roomType: {
      id: targetRoomType.id,
      category: targetRoomType.category,
      displayName: targetRoomType.displayName,
    },
    month: targetMonth,
    days,
    alternatives,
  };
}

module.exports = {
  getRoomTypeAvailability,
  listProperties,
  getPropertyBySlugOrId,
  compareProperties,
  getAvailabilityCalendar,
  parseDateOnly,
};
