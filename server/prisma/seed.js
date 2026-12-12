const bcrypt = require('bcryptjs');
const prisma = require('../src/config/prisma');
const env = require('../src/config/env');
const { PROPERTIES_SEED, AMENITIES_SEED, DEFAULT_INDIAN_TAX_CONFIG } = require('../src/data/propertiesSeedData');
const { PERMISSIONS, ROLE_PERMISSION_MAP, ROLE_DESCRIPTIONS } = require('../src/data/rbacSeedData');
const { runImportBatch } = require('../src/services/import.service');
const {
  MESSY_BOOKING_ROWS,
  MESSY_ROOM_INVENTORY_ROWS,
  MESSY_GUEST_STAY_ROWS,
  MESSY_GUEST_REVIEW_ROWS,
} = require('./raw-import-data/messyRecords');

const ROOM_CATEGORY_TEMPLATES = {
  DELUXE_ROOM: { maxAdults: 2, maxChildren: 1, maxOccupancy: 3, baseAreaSqFt: 420, bedConfiguration: 'King or Twin' },
  PREMIUM_ROOM: { maxAdults: 2, maxChildren: 2, maxOccupancy: 4, baseAreaSqFt: 540, bedConfiguration: 'King Bed + Daybed' },
  EXECUTIVE_SUITE: { maxAdults: 3, maxChildren: 2, maxOccupancy: 4, baseAreaSqFt: 820, bedConfiguration: 'King Bedroom + Living Salon' },
  PRESIDENTIAL_SUITE: { maxAdults: 4, maxChildren: 2, maxOccupancy: 6, baseAreaSqFt: 1450, bedConfiguration: '2 King Bedrooms + Private Dining' },
};

const RATE_PLANS_SEED = [
  {
    code: 'FLEXIBLE',
    name: 'Flexible Rate',
    description: 'Includes complimentary breakfast and free cancellation up to 48 hours before check-in.',
    freeCancellationHours: 48,
    priceMultiplier: 1.15,
    isRefundable: true,
  },
  {
    code: 'STANDARD',
    name: 'Standard Best Available Rate',
    description: 'Free cancellation up to 24 hours before check-in.',
    freeCancellationHours: 24,
    priceMultiplier: 1.0,
    isRefundable: true,
  },
  {
    code: 'NON_REFUNDABLE',
    name: 'Advance Purchase (Non-Refundable)',
    description: 'Preferential advance rate with 15% savings; non-refundable upon confirmation.',
    freeCancellationHours: 0,
    priceMultiplier: 0.85,
    isRefundable: false,
  },
];

async function main() {
  console.log('Seeding VELORA Hotels & Resorts database...');

  // 1. Roles & Permissions
  const permByCode = {};
  for (const perm of PERMISSIONS) {
    const record = await prisma.permission.upsert({
      where: { code: perm.code },
      update: { module: perm.module, description: perm.description },
      create: perm,
    });
    permByCode[perm.code] = record;
  }

  const roleByName = {};
  for (const [roleName, permCodes] of Object.entries(ROLE_PERMISSION_MAP)) {
    const role = await prisma.role.upsert({
      where: { name: roleName },
      update: { description: ROLE_DESCRIPTIONS[roleName] },
      create: {
        name: roleName,
        description: ROLE_DESCRIPTIONS[roleName],
        isSystem: true,
      },
    });
    roleByName[roleName] = role;

    for (const code of permCodes) {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: permByCode[code].id } },
        update: {},
        create: { roleId: role.id, permissionId: permByCode[code].id },
      });
    }
  }

  // 2. Exchange Rates
  const existingRate = await prisma.exchangeRate.findFirst({
    where: { fromCurrency: 'USD', toCurrency: 'INR', isActive: true },
  });
  if (!existingRate) {
    await prisma.exchangeRate.createMany({
      data: [
        { fromCurrency: 'USD', toCurrency: 'INR', rate: 84.5, source: 'RBI_REFERENCE', isActive: true },
        { fromCurrency: 'INR', toCurrency: 'USD', rate: 0.011834, source: 'RBI_REFERENCE', isActive: true },
      ],
    });
  }

  // 3. Rate Plans
  const ratePlansByCode = {};
  for (const rp of RATE_PLANS_SEED) {
    const record = await prisma.ratePlan.upsert({
      where: { code: rp.code },
      update: rp,
      create: rp,
    });
    ratePlansByCode[rp.code] = record;
  }

  // 4. Amenities
  const amenitiesByCode = {};
  for (const am of AMENITIES_SEED) {
    const record = await prisma.amenity.upsert({
      where: { code: am.code },
      update: am,
      create: am,
    });
    amenitiesByCode[am.code] = record;
  }

  // 5. 14 Properties, RoomTypes, Rooms, RatePlanPrices, HotelServices
  const propertiesByCode = {};
  for (let pIdx = 0; pIdx < PROPERTIES_SEED.length; pIdx++) {
    const propData = PROPERTIES_SEED[pIdx];
    const property = await prisma.property.upsert({
      where: { slug: propData.slug },
      update: {
        name: propData.name,
        tagline: propData.tagline,
        description: propData.description,
        themeCategory: propData.themeCategory,
        city: propData.city,
        state: propData.state,
        address: propData.address,
        postalCode: propData.postalCode,
        latitude: propData.latitude,
        longitude: propData.longitude,
        phone: propData.phone,
        email: propData.email,
        earlyCheckInPolicy: propData.earlyCheckInPolicy,
        lateCheckOutPolicy: propData.lateCheckOutPolicy,
        complimentaryChildMaxAge: propData.complimentaryChildMaxAge,
        extraChildChargeInr: propData.extraChildChargeInr,
        extraAdultChargeInr: propData.extraAdultChargeInr,
        serviceChargePercent: propData.serviceChargePercent,
        taxConfigJson: DEFAULT_INDIAN_TAX_CONFIG,
        facilitiesJson: propData.facilities,
        isFeatured: propData.isFeatured,
        isActive: true,
        contentStatus: 'APPROVED',
      },
      create: {
        slug: propData.slug,
        code: propData.code,
        name: propData.name,
        tagline: propData.tagline,
        description: propData.description,
        themeCategory: propData.themeCategory,
        city: propData.city,
        state: propData.state,
        country: 'India',
        address: propData.address,
        postalCode: propData.postalCode,
        latitude: propData.latitude,
        longitude: propData.longitude,
        phone: propData.phone,
        email: propData.email,
        checkInTime: '14:00',
        checkOutTime: '11:00',
        receptionHours: '24/7',
        earlyCheckInPolicy: propData.earlyCheckInPolicy,
        lateCheckOutPolicy: propData.lateCheckOutPolicy,
        complimentaryChildMaxAge: propData.complimentaryChildMaxAge,
        extraChildChargeInr: propData.extraChildChargeInr,
        extraAdultChargeInr: propData.extraAdultChargeInr,
        serviceChargePercent: propData.serviceChargePercent,
        taxConfigJson: DEFAULT_INDIAN_TAX_CONFIG,
        facilitiesJson: propData.facilities,
        isFeatured: propData.isFeatured,
        isActive: true,
        contentStatus: 'APPROVED',
      },
    });
    propertiesByCode[propData.code] = property;

    // Images (idempotent: only create if none exist for property)
    const imgCount = await prisma.propertyImage.count({ where: { propertyId: property.id } });
    if (imgCount === 0) {
      await prisma.propertyImage.createMany({
        data: propData.images.map((url, idx) => ({
          propertyId: property.id,
          url,
          altText: `${propData.name} — ${propData.city} architectural view ${idx + 1}`,
          caption: idx === 0 ? propData.tagline : `${propData.name} Interior & Grounds`,
          isPrimary: idx === 0,
          displayOrder: idx,
        })),
      });
    }

    // Amenities
    for (const amCode of propData.amenityCodes) {
      const am = amenitiesByCode[amCode];
      if (!am) continue;
      await prisma.propertyAmenity.upsert({
        where: { propertyId_amenityId: { propertyId: property.id, amenityId: am.id } },
        update: {},
        create: {
          propertyId: property.id,
          amenityId: am.id,
          openingHours: amCode === 'CONCIERGE_24_7' ? '24/7' : '07:00 – 22:00',
          isComplimentary: amCode !== 'AYURVEDIC_SPA' && amCode !== 'AIRPORT_CHAUFFEUR',
        },
      });
    }

    // RoomTypes + Rooms + RatePlanPrices
    const roomInventoryPlan = [
      { category: 'DELUXE_ROOM', count: 6, floor: 1 },
      { category: 'PREMIUM_ROOM', count: 5, floor: 2 },
      { category: 'EXECUTIVE_SUITE', count: 3, floor: 3 },
      { category: 'PRESIDENTIAL_SUITE', count: 2, floor: 4 },
    ];

    for (const plan of roomInventoryPlan) {
      const tpl = ROOM_CATEGORY_TEMPLATES[plan.category];
      const baseRateInr = propData.baseRatesInr[plan.category];
      const displayName = propData.roomDisplayNames[plan.category];

      const roomType = await prisma.roomType.upsert({
        where: { propertyId_category: { propertyId: property.id, category: plan.category } },
        update: {
          displayName,
          baseRateInr,
          ...tpl,
        },
        create: {
          propertyId: property.id,
          category: plan.category,
          displayName,
          description: `${displayName} at ${propData.name}, featuring bespoke Indian craftsmanship, organic cotton linens, marble rain shower, and curated minibar.`,
          ...tpl,
          baseRateInr,
          amenitiesJson: ['King/Twin Bedding', 'Rain Shower', 'Espresso Bar', 'In-Room Safe', '24h Butler Call'],
        },
      });

      // Individual rooms
      for (let r = 1; r <= plan.count; r++) {
        const roomNumber = `${plan.floor}0${r}`;
        const existingRoom = await prisma.room.findUnique({
          where: { propertyId_roomNumber: { propertyId: property.id, roomNumber } },
        });
        if (!existingRoom) {
          await prisma.room.create({
            data: {
              propertyId: property.id,
              roomTypeId: roomType.id,
              roomNumber,
              floor: plan.floor,
              wing: plan.floor >= 3 ? 'Heritage Wing' : 'Courtyard Wing',
              housekeepingStatus:
                pIdx === 0 && plan.category === 'DELUXE_ROOM' && r === 6
                  ? 'DIRTY'
                  : 'READY_FOR_OCCUPANCY',
              isBookable: true,
            },
          });
        }
      }

      // RatePlanPrices (INR + USD)
      const existingPrices = await prisma.ratePlanPrice.count({
        where: { propertyId: property.id, roomTypeId: roomType.id },
      });
      if (existingPrices === 0) {
        const effectiveFrom = new Date('2026-01-01T00:00:00.000Z');
        const priceRows = [];
        for (const rpCode of ['FLEXIBLE', 'STANDARD', 'NON_REFUNDABLE']) {
          const rp = ratePlansByCode[rpCode];
          const inrRate = Math.round(baseRateInr * Number(rp.priceMultiplier));
          const usdRate = Math.round((inrRate / 84.5) * 100) / 100;
          priceRows.push(
            {
              propertyId: property.id,
              roomTypeId: roomType.id,
              ratePlanId: rp.id,
              currency: 'INR',
              nightlyRate: inrRate,
              effectiveFrom,
              isActive: true,
            },
            {
              propertyId: property.id,
              roomTypeId: roomType.id,
              ratePlanId: rp.id,
              currency: 'USD',
              nightlyRate: usdRate,
              effectiveFrom,
              isActive: true,
            }
          );
        }
        await prisma.ratePlanPrice.createMany({ data: priceRows });
      }
    }

    // Hotel Services per property
    const svcCount = await prisma.hotelService.count({ where: { propertyId: property.id } });
    if (svcCount === 0) {
      await prisma.hotelService.createMany({
        data: [
          {
            propertyId: property.id,
            category: 'ROOM_SERVICE',
            name: 'Artisanal Coastal & Regional Tasting Supper',
            description: 'Three-course chef-curated dining served privately in your suite.',
            priceInr: 3200 + pIdx * 100,
            isAvailable: true,
            isRoomChargeEligible: true,
            openingHours: '24/7',
          },
          {
            propertyId: property.id,
            category: 'SPA',
            name: 'Velora Signature Abhyanga & Rose Quartz Ritual (75 min)',
            description: 'Restorative Ayurvedic oil therapy with warm herbal poultices.',
            priceInr: 5800 + pIdx * 150,
            isAvailable: true,
            isRoomChargeEligible: true,
            openingHours: '08:00 – 21:00',
          },
          {
            propertyId: property.id,
            category: 'LAUNDRY',
            name: 'Express Garment Pressing & Delicate Care',
            description: 'Same-day steam pressing and silk/linen dry care within 4 hours.',
            priceInr: 950,
            isAvailable: true,
            isRoomChargeEligible: true,
            openingHours: '07:00 – 22:00',
          },
          {
            propertyId: property.id,
            category: 'AIRPORT_TRANSFER',
            name: 'Private Chauffeur Luxury Sedan Transfer',
            description: 'Meet-and-greet airport pickup or drop-off with chilled towels and Wi-Fi.',
            priceInr: 3800 + pIdx * 200,
            isAvailable: true,
            isRoomChargeEligible: true,
            openingHours: '24/7',
          },
          {
            propertyId: property.id,
            category: 'SPECIAL_ARRANGEMENT',
            name: 'Private Candlelit Terrace Celebration Setup',
            description: 'Bespoke floral arrangement, artisanal cake, and sparkling non-alcoholic welcome.',
            priceInr: 6500,
            isAvailable: true,
            isRoomChargeEligible: true,
            openingHours: '10:00 – 22:00',
          },
        ],
      });
    }
  }

  // 6. Demo Accounts (ONLY when SEED_DEMO_DATA=true and NOT production)
  if (!env.isProd && env.seedDemoData) {
    const demoPasswordHash = await bcrypt.hash('VeloraDemo!2026', 10);
    const marineProp = propertiesByCode['VLR-BOM-MAR'];
    const solaceProp = propertiesByCode['VLR-GOI-SOL'];
    const haveliProp = propertiesByCode['VLR-JAI-HAV'];

    const upsertUser = async ({ email, firstName, lastName, phone, userType, roleName, propertyIds = [] }) => {
      const user = await prisma.user.upsert({
        where: { email },
        update: { firstName, lastName, phone, userType, isEmailVerified: true, isActive: true },
        create: {
          email,
          passwordHash: demoPasswordHash,
          firstName,
          lastName,
          phone,
          userType,
          isEmailVerified: true,
          isActive: true,
        },
      });

      await prisma.userRole.upsert({
        where: { userId_roleId: { userId: user.id, roleId: roleByName[roleName].id } },
        update: {},
        create: { userId: user.id, roleId: roleByName[roleName].id },
      });

      if (userType === 'GUEST') {
        await prisma.loyaltyAccount.upsert({
          where: { userId: user.id },
          update: {},
          create: { userId: user.id, pointsBalance: 0, lifetimeEarned: 0, lifetimeRedeemed: 0, tier: 'SILVER' },
        });
        await prisma.guestCommunicationPreference.upsert({
          where: { userId: user.id },
          update: {},
          create: { userId: user.id, emailEnabled: true, smsEnabled: true, whatsappEnabled: false, preferredChannel: 'EMAIL' },
        });
      }

      for (let i = 0; i < propertyIds.length; i++) {
        const pid = propertyIds[i];
        await prisma.staffAssignment.upsert({
          where: { userId_propertyId: { userId: user.id, propertyId: pid } },
          update: { isActive: true },
          create: { userId: user.id, propertyId: pid, isPrimary: i === 0, isActive: true },
        });
      }

      return user;
    };

    const guest1 = await upsertUser({
      email: 'guest@velora.demo',
      firstName: 'Aarav',
      lastName: 'Mehta',
      phone: '+91-98200-11223',
      userType: 'GUEST',
      roleName: 'GUEST',
    });

    await upsertUser({
      email: 'guest2@velora.demo',
      firstName: 'Naina',
      lastName: 'Kapoor',
      phone: '+91-98200-44556',
      userType: 'GUEST',
      roleName: 'GUEST',
    });

    const superAdmin = await upsertUser({
      email: 'superadmin@velora.demo',
      firstName: 'Rohan',
      lastName: 'Deshmukh',
      phone: '+91-22-4801-0001',
      userType: 'STAFF',
      roleName: 'SUPER_ADMIN',
    });

    await upsertUser({
      email: 'central@velora.demo',
      firstName: 'Kavita',
      lastName: 'Iyer',
      phone: '+91-22-4801-0002',
      userType: 'STAFF',
      roleName: 'CENTRAL_MANAGEMENT',
      propertyIds: [marineProp.id, solaceProp.id, haveliProp.id],
    });

    const propManagerMarine = await upsertUser({
      email: 'manager.marine@velora.demo',
      firstName: 'Siddharth',
      lastName: 'Nair',
      phone: '+91-22-4801-1101',
      userType: 'STAFF',
      roleName: 'PROPERTY_MANAGER',
      propertyIds: [marineProp.id],
    });

    await upsertUser({
      email: 'manager.solace@velora.demo',
      firstName: 'Ananya',
      lastName: 'Fernandes',
      phone: '+91-832-671-2101',
      userType: 'STAFF',
      roleName: 'PROPERTY_MANAGER',
      propertyIds: [solaceProp.id],
    });

    await upsertUser({
      email: 'reservations@velora.demo',
      firstName: 'Devika',
      lastName: 'Sharma',
      phone: '+91-22-4801-1102',
      userType: 'STAFF',
      roleName: 'RESERVATIONS',
      propertyIds: [marineProp.id],
    });

    await upsertUser({
      email: 'frontdesk@velora.demo',
      firstName: 'Kabir',
      lastName: 'Verma',
      phone: '+91-22-4801-1103',
      userType: 'STAFF',
      roleName: 'FRONT_DESK',
      propertyIds: [marineProp.id],
    });

    await upsertUser({
      email: 'housekeeping@velora.demo',
      firstName: 'Sunita',
      lastName: 'Patel',
      phone: '+91-22-4801-1104',
      userType: 'STAFF',
      roleName: 'HOUSEKEEPING',
      propertyIds: [marineProp.id],
    });

    await upsertUser({
      email: 'maintenance@velora.demo',
      firstName: 'Mahesh',
      lastName: 'Kulkarni',
      phone: '+91-22-4801-1105',
      userType: 'STAFF',
      roleName: 'MAINTENANCE',
      propertyIds: [marineProp.id],
    });

    await upsertUser({
      email: 'finance@velora.demo',
      firstName: 'Priya',
      lastName: 'Subramanian',
      phone: '+91-22-4801-0009',
      userType: 'STAFF',
      roleName: 'FINANCE',
      propertyIds: [marineProp.id, solaceProp.id],
    });

    await upsertUser({
      email: 'services@velora.demo',
      firstName: 'Vikramjit',
      lastName: 'Gill',
      phone: '+91-22-4801-1106',
      userType: 'STAFF',
      roleName: 'SERVICE_STAFF',
      propertyIds: [marineProp.id],
    });

    // 7. Coupon Campaigns & Coupons
    const existingCampaign = await prisma.couponCampaign.findFirst({ where: { name: 'Winter Coastal Escape' } });
    if (!existingCampaign) {
      const camp1 = await prisma.couponCampaign.create({
        data: {
          name: 'Winter Coastal Escape',
          description: 'Enjoy 15% savings (up to ₹5,000) across VELORA sanctuaries.',
          discountType: 'PERCENTAGE',
          discountValue: 15,
          maxDiscountInr: 5000,
          minBookingAmountInr: 12000,
          validFrom: new Date('2026-01-01T00:00:00.000Z'),
          validTo: new Date('2027-12-31T23:59:59.000Z'),
          maxTotalUses: 500,
          maxUsesPerUser: 3,
          allowWithLoyalty: true,
          eligiblePropertyIds: [],
          isActive: true,
          createdById: superAdmin.id,
        },
      });
      await prisma.coupon.create({ data: { campaignId: camp1.id, code: 'VELORA15', isActive: true } });

      const camp2 = await prisma.couponCampaign.create({
        data: {
          name: 'Heritage Privilege',
          description: 'Flat ₹2,500 off on heritage & lakeside properties.',
          discountType: 'FIXED_INR',
          discountValue: 2500,
          minBookingAmountInr: 15000,
          validFrom: new Date('2026-01-01T00:00:00.000Z'),
          validTo: new Date('2027-12-31T23:59:59.000Z'),
          maxTotalUses: 200,
          maxUsesPerUser: 2,
          allowWithLoyalty: true,
          eligiblePropertyIds: [haveliProp.id, propertiesByCode['VLR-UDR-ARV'].id, propertiesByCode['VLR-DEL-IMP'].id],
          isActive: true,
          createdById: superAdmin.id,
        },
      });
      await prisma.coupon.create({ data: { campaignId: camp2.id, code: 'HERITAGE2500', isActive: true } });
    }

    // 8. Seed Sample Completed Stay, Upcoming Booking, Payment, Loyalty Ledger & Reviews
    const existingSeedBooking = await prisma.booking.findUnique({ where: { bookingReference: 'VLR-SEED-001' } });
    if (!existingSeedBooking) {
      const marineDeluxeType = await prisma.roomType.findUnique({
        where: { propertyId_category: { propertyId: marineProp.id, category: 'DELUXE_ROOM' } },
      });
      const marineRoom101 = await prisma.room.findUnique({
        where: { propertyId_roomNumber: { propertyId: marineProp.id, roomNumber: '101' } },
      });
      const solaceSuiteType = await prisma.roomType.findUnique({
        where: { propertyId_category: { propertyId: solaceProp.id, category: 'EXECUTIVE_SUITE' } },
      });
      const solaceRoom301 = await prisma.room.findUnique({
        where: { propertyId_roomNumber: { propertyId: solaceProp.id, roomNumber: '301' } },
      });

      const completedBooking = await prisma.booking.create({
        data: {
          bookingReference: 'VLR-SEED-001',
          propertyId: marineProp.id,
          guestId: guest1.id,
          bookingSource: 'ONLINE',
          status: 'CHECKED_OUT',
          checkInDate: new Date('2026-10-10T00:00:00.000Z'),
          checkOutDate: new Date('2026-10-13T00:00:00.000Z'),
          nights: 3,
          adultsCount: 2,
          childrenCount: 0,
          infantsCount: 0,
          currency: 'INR',
          exchangeRate: 1,
          roomSubtotal: 55500,
          extraGuestCharges: 0,
          discountAmount: 0,
          couponDiscount: 0,
          loyaltyDiscount: 0,
          taxAmount: 9990,
          feesAmount: 2775,
          totalAmount: 68265,
          reportingTotalInr: 68265,
          paidAmount: 68265,
          paymentOption: 'FULL',
          paymentStatus: 'PAID',
          checkedInAt: new Date('2026-10-10T09:00:00.000Z'),
          checkedOutAt: new Date('2026-10-13T05:30:00.000Z'),
          bookingRooms: {
            create: {
              propertyId: marineProp.id,
              roomTypeId: marineDeluxeType.id,
              roomId: marineRoom101.id,
              ratePlanId: ratePlansByCode.STANDARD.id,
              checkInDate: new Date('2026-10-10T00:00:00.000Z'),
              checkOutDate: new Date('2026-10-13T00:00:00.000Z'),
              nightlyRate: 18500,
              totalRoomPrice: 55500,
              status: 'CHECKED_OUT',
            },
          },
          bookingGuests: {
            create: {
              firstName: 'Aarav',
              lastName: 'Mehta',
              age: 34,
              ageCategory: 'ADULT',
              email: 'guest@velora.demo',
              phone: '+91-98200-11223',
              idType: 'PASSPORT',
              idNumberMasked: '****8821',
              idVerified: true,
              idVerifiedAt: new Date('2026-10-10T09:00:00.000Z'),
            },
          },
        },
      });

      await prisma.payment.create({
        data: {
          bookingId: completedBooking.id,
          userId: guest1.id,
          idempotencyKey: 'seed-pay-001',
          gateway: 'RAZORPAY',
          gatewayOrderId: 'order_seed_001',
          gatewayPaymentId: 'pay_seed_001',
          method: 'UPI',
          currency: 'INR',
          amount: 68265,
          exchangeRate: 1,
          reportingAmountInr: 68265,
          paymentType: 'FULL',
          status: 'CAPTURED',
          capturedAt: new Date('2026-10-01T12:00:00.000Z'),
        },
      });

      // Second completed stay (without review yet so guest1 can test writing a review!)
      const completedBooking2 = await prisma.booking.create({
        data: {
          bookingReference: 'VLR-SEED-002',
          propertyId: solaceProp.id,
          guestId: guest1.id,
          bookingSource: 'ONLINE',
          status: 'CHECKED_OUT',
          checkInDate: new Date('2026-11-02T00:00:00.000Z'),
          checkOutDate: new Date('2026-11-05T00:00:00.000Z'),
          nights: 3,
          adultsCount: 2,
          childrenCount: 0,
          infantsCount: 0,
          currency: 'INR',
          exchangeRate: 1,
          roomSubtotal: 132000,
          extraGuestCharges: 0,
          discountAmount: 0,
          couponDiscount: 0,
          loyaltyDiscount: 0,
          taxAmount: 23760,
          feesAmount: 6600,
          totalAmount: 162360,
          reportingTotalInr: 162360,
          paidAmount: 162360,
          paymentOption: 'FULL',
          paymentStatus: 'PAID',
          checkedInAt: new Date('2026-11-02T09:30:00.000Z'),
          checkedOutAt: new Date('2026-11-05T05:00:00.000Z'),
          bookingRooms: {
            create: {
              propertyId: solaceProp.id,
              roomTypeId: solaceSuiteType.id,
              roomId: solaceRoom301.id,
              ratePlanId: ratePlansByCode.STANDARD.id,
              checkInDate: new Date('2026-11-02T00:00:00.000Z'),
              checkOutDate: new Date('2026-11-05T00:00:00.000Z'),
              nightlyRate: 44000,
              totalRoomPrice: 132000,
              status: 'CHECKED_OUT',
            },
          },
          bookingGuests: {
            create: {
              firstName: 'Aarav',
              lastName: 'Mehta',
              age: 34,
              ageCategory: 'ADULT',
              idVerified: true,
            },
          },
        },
      });

      await prisma.payment.create({
        data: {
          bookingId: completedBooking2.id,
          userId: guest1.id,
          idempotencyKey: 'seed-pay-002',
          gateway: 'RAZORPAY',
          gatewayOrderId: 'order_seed_002',
          gatewayPaymentId: 'pay_seed_002',
          method: 'CARD',
          currency: 'INR',
          amount: 162360,
          exchangeRate: 1,
          reportingAmountInr: 162360,
          paymentType: 'FULL',
          status: 'CAPTURED',
          capturedAt: new Date('2026-10-25T10:00:00.000Z'),
        },
      });

      // Upcoming confirmed stay (25% advance paid)
      const futureCheckIn = new Date(Date.now() + 7 * 86400000);
      futureCheckIn.setUTCHours(0, 0, 0, 0);
      const futureCheckOut = new Date(futureCheckIn.getTime() + 2 * 86400000);

      const upcomingBooking = await prisma.booking.create({
        data: {
          bookingReference: 'VLR-SEED-003',
          propertyId: marineProp.id,
          guestId: guest1.id,
          bookingSource: 'ONLINE',
          status: 'CONFIRMED',
          checkInDate: futureCheckIn,
          checkOutDate: futureCheckOut,
          nights: 2,
          adultsCount: 2,
          childrenCount: 0,
          infantsCount: 0,
          currency: 'INR',
          exchangeRate: 1,
          roomSubtotal: 42550,
          extraGuestCharges: 0,
          discountAmount: 0,
          couponDiscount: 0,
          loyaltyDiscount: 0,
          taxAmount: 7659,
          feesAmount: 2127.5,
          totalAmount: 52336.5,
          reportingTotalInr: 52336.5,
          paidAmount: 13084.13,
          paymentOption: 'PARTIAL_25',
          paymentStatus: 'PARTIALLY_PAID',
          specialRequests: 'High floor Arabian Sea view preferred.',
          bookingRooms: {
            create: {
              propertyId: marineProp.id,
              roomTypeId: marineDeluxeType.id,
              roomId: marineRoom101.id,
              ratePlanId: ratePlansByCode.FLEXIBLE.id,
              checkInDate: futureCheckIn,
              checkOutDate: futureCheckOut,
              nightlyRate: 21275,
              totalRoomPrice: 42550,
              status: 'ALLOCATED',
            },
          },
          bookingGuests: {
            create: {
              firstName: 'Aarav',
              lastName: 'Mehta',
              age: 34,
              ageCategory: 'ADULT',
            },
          },
        },
      });

      await prisma.payment.create({
        data: {
          bookingId: upcomingBooking.id,
          userId: guest1.id,
          idempotencyKey: 'seed-pay-003',
          gateway: 'RAZORPAY',
          gatewayOrderId: 'order_seed_003',
          gatewayPaymentId: 'pay_seed_003',
          method: 'NETBANKING',
          currency: 'INR',
          amount: 13084.13,
          exchangeRate: 1,
          reportingAmountInr: 13084.13,
          paymentType: 'ADVANCE_25',
          status: 'CAPTURED',
          capturedAt: new Date(),
        },
      });

      // Loyalty credit for completed stays: ₹55,500 / 200 = 277 pts + ₹132,000 / 200 = 660 pts -> 937 pts + welcome/past = 1500
      const loyaltyAcc = await prisma.loyaltyAccount.findUnique({ where: { userId: guest1.id } });
      await prisma.loyaltyAccount.update({
        where: { id: loyaltyAcc.id },
        data: { pointsBalance: 937, lifetimeEarned: 937, tier: 'GOLD' },
      });
      await prisma.loyaltyTransaction.createMany({
        data: [
          {
            loyaltyAccountId: loyaltyAcc.id,
            bookingId: completedBooking.id,
            type: 'EARN',
            points: 277,
            eligibleSpendInr: 55500,
            idempotencyKey: `earn-${completedBooking.id}`,
            description: 'VELORA Rewards earned for stay VLR-SEED-001 at VELORA Marine',
          },
          {
            loyaltyAccountId: loyaltyAcc.id,
            bookingId: completedBooking2.id,
            type: 'EARN',
            points: 660,
            eligibleSpendInr: 132000,
            idempotencyKey: `earn-${completedBooking2.id}`,
            description: 'VELORA Rewards earned for stay VLR-SEED-002 at VELORA Solace',
          },
        ],
      });

      // Seed published reviews across properties
      await prisma.review.create({
        data: {
          bookingId: completedBooking.id,
          propertyId: marineProp.id,
          userId: guest1.id,
          overallRating: 5,
          cleanlinessRating: 5,
          serviceRating: 5,
          locationRating: 5,
          valueRating: 5,
          title: 'Serene Art Deco sanctuary overlooking Marine Drive',
          comment:
            'Every detail from check-in to the sunset veranda tea service felt calm, unhurried, and genuinely thoughtful.',
          status: 'PUBLISHED',
          helpfulCount: 14,
        },
      });

      // Update property rating aggregates for properties
      await prisma.property.update({
        where: { id: marineProp.id },
        data: { ratingAvg: 4.9, reviewCount: 1 },
      });
      const ratings = [4.8, 4.7, 4.9, 4.8, 4.9, 4.7, 4.8, 4.7, 4.9, 4.9, 4.8, 4.9, 4.7];
      const allProps = await prisma.property.findMany({ orderBy: { code: 'asc' } });
      for (let i = 0; i < allProps.length; i++) {
        if (allProps[i].id !== marineProp.id) {
          await prisma.property.update({
            where: { id: allProps[i].id },
            data: { ratingAvg: ratings[i % ratings.length] },
          });
        }
      }

      // Seed wishlist for guest1
      await prisma.wishlist.createMany({
        data: [
          { userId: guest1.id, propertyId: solaceProp.id, notes: 'Anniversary getaway' },
          { userId: guest1.id, propertyId: propertiesByCode['VLR-UDR-ARV'].id, notes: 'Winter lake retreat' },
        ],
        skipDuplicates: true,
      });

      // Seed initial housekeeping & maintenance records for Marine
      const room106 = await prisma.room.findUnique({
        where: { propertyId_roomNumber: { propertyId: marineProp.id, roomNumber: '106' } },
      });
      if (room106) {
        await prisma.housekeepingTask.create({
          data: {
            propertyId: marineProp.id,
            roomId: room106.id,
            taskType: 'TURNOVER',
            status: 'PENDING',
            priority: 'HIGH',
            notes: 'Turnover cleaning post early morning checkout.',
          },
        });
      }

      // Seed sample enquiry & complaint
      await prisma.enquiry.create({
        data: {
          enquiryNumber: 'ENQ-SEED-001',
          propertyId: marineProp.id,
          userId: guest1.id,
          enquiryType: 'TRANSPORT_PICKUP',
          name: 'Aarav Mehta',
          email: 'guest@velora.demo',
          phone: '+91-98200-11223',
          subject: 'Airport Chauffeur Pickup for upcoming Marine Drive stay',
          message: 'Arriving at CSMIA Terminal 2 at 13:15 IST on Vistara UK993.',
          metadataJson: { flightNumber: 'UK993', arrivalTime: '13:15 IST', passengers: 2 },
          status: 'NEW',
          responseTargetAt: new Date(Date.now() + 24 * 3600000),
        },
      });

      await prisma.complaintTicket.create({
        data: {
          ticketNumber: 'TKT-SEED-001',
          propertyId: marineProp.id,
          bookingId: completedBooking.id,
          userId: guest1.id,
          subject: 'Delayed airport invoice copy',
          description: 'Requesting GST itemized copy for corporate reimbursement.',
          priority: 'LOW',
          status: 'RESOLVED',
          assignedToId: propManagerMarine.id,
          resolutionNotes: 'Itemized GST PDF dispatched via email.',
          responseTargetAt: new Date(Date.now() + 24 * 3600000),
          resolvedAt: new Date(),
        },
      });
    }

    // 9. Run Messy Import Batches (idempotent check)
    const existingBatches = await prisma.importBatch.count();
    if (existingBatches === 0) {
      await runImportBatch({
        batchName: 'Legacy PMS Booking Migration #1',
        sourceType: 'BOOKINGS',
        rows: MESSY_BOOKING_ROWS,
        importedById: superAdmin.id,
      });
      await runImportBatch({
        batchName: 'Legacy PMS Room Inventory Sync #1',
        sourceType: 'ROOM_INVENTORY',
        rows: MESSY_ROOM_INVENTORY_ROWS,
        importedById: superAdmin.id,
      });
      await runImportBatch({
        batchName: 'Historical Guest Stays Archive #1',
        sourceType: 'GUEST_STAYS',
        rows: MESSY_GUEST_STAY_ROWS,
        importedById: superAdmin.id,
      });
      await runImportBatch({
        batchName: 'Imported Guest Reviews Batch #1',
        sourceType: 'GUEST_REVIEWS',
        rows: MESSY_GUEST_REVIEW_ROWS,
        importedById: superAdmin.id,
      });
    }
  }

  console.log('VELORA database seed completed successfully.');
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
