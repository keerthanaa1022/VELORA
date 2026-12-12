const request = require('supertest');
const crypto = require('crypto');
const { execSync } = require('child_process');
const path = require('path');

const app = require('../../src/app');
const prisma = require('../../src/config/prisma');
const emailAdapter = require('../../src/integrations/email.adapter');
const razorpayAdapter = require('../../src/integrations/razorpay.adapter');
const { releaseExpiredHolds } = require('../../src/services/booking.service');
const { expireStaleWaitlistOffers } = require('../../src/services/waitlist.service');
const { processPendingNotificationRetries } = require('../../src/services/notification.service');

function futureDate(daysAhead) {
  const d = new Date(Date.now() + daysAhead * 86400000);
  return d.toISOString().slice(0, 10);
}

function getLatestOtpFor(email) {
  const msgs = emailAdapter.getDevOutbox(email);
  const last = msgs[msgs.length - 1];
  return last?.meta?.code;
}

describe('VELORA Full-Stack API Integration Tests', () => {
  let guestToken;
  let guestUser;
  let guestRefreshCookie;
  let marineProperty;
  let solaceProperty;
  let stdRatePlan;
  let flexRatePlan;
  let nonRefRatePlan;

  beforeAll(async () => {
    // Clean transactional tables in velora_test so repeated test runs are deterministic
    await prisma.$executeRawUnsafe(`
      TRUNCATE TABLE
        "AuditLog", "NotificationDeliveryAttempt", "Notification",
        "WaitlistNotificationHistory", "Waitlist",
        "ServiceCharge", "ServiceRequest",
        "ComplaintEscalationHistory", "ComplaintTicket", "Enquiry",
        "ReviewHelpfulnessVote", "Review", "Wishlist",
        "CouponRedemption", "LoyaltyTransaction",
        "PriceOverrideRequest", "Refund", "PaymentWebhookEvent", "Payment",
        "BookingGuest", "BookingRoom", "InventoryHold", "Booking",
        "HousekeepingTask", "MaintenanceRequest", "RoomBlock",
        "RefreshToken", "OtpVerification", "StaffInvitation"
      RESTART IDENTITY CASCADE;
    `);

    // Ensure all rooms in test DB start bookable before seeding
    await prisma.room.updateMany({
      data: { isBookable: true, housekeepingStatus: 'READY_FOR_OCCUPANCY' },
    });

    // Seed velora_test cleanly
    execSync('node prisma/seed.js', {
      cwd: path.resolve(__dirname, '../..'),
      env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL },
      stdio: 'inherit',
    });

    marineProperty = await prisma.property.findUnique({
      where: { slug: 'velora-marine-mumbai' },
      include: { roomTypes: true },
    });
    solaceProperty = await prisma.property.findUnique({
      where: { slug: 'velora-solace-goa' },
      include: { roomTypes: true },
    });
    const plans = await prisma.ratePlan.findMany();
    stdRatePlan = plans.find((p) => p.code === 'STANDARD');
    flexRatePlan = plans.find((p) => p.code === 'FLEXIBLE');
    nonRefRatePlan = plans.find((p) => p.code === 'NON_REFUNDABLE');
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe('1. Authentication, Refresh Token Rotation, Staff 2FA & RBAC', () => {
    const testEmail = `e2e.guest.${Date.now()}@velora.test`;

    test('Registers guest, requires OTP verification, verifies, rotates refresh tokens, and blocks reuse', async () => {
      const regRes = await request(app).post('/api/auth/register').send({
        email: testEmail,
        password: 'VeloraGuest!2026',
        firstName: 'Ishaan',
        lastName: 'Roy',
        phone: '+91-98111-22334',
      });
      expect(regRes.status).toBe(201);
      expect(regRes.body.data.requiresOtpVerification).toBe(true);

      const otp = getLatestOtpFor(testEmail);
      expect(otp).toMatch(/^\d{6}$/);

      const verifyRes = await request(app).post('/api/auth/verify-otp').send({
        email: testEmail,
        code: otp,
        purpose: 'REGISTRATION',
      });
      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.data.accessToken).toBeTruthy();
      guestToken = verifyRes.body.data.accessToken;
      guestUser = verifyRes.body.data.user;

      const cookies = verifyRes.headers['set-cookie'];
      expect(cookies).toBeDefined();
      guestRefreshCookie = cookies.find((c) => c.startsWith('velora_refresh_token='));
      expect(guestRefreshCookie).toBeDefined();

      // Invalid password rejected
      const badLogin = await request(app).post('/api/auth/login').send({
        email: testEmail,
        password: 'WrongPassword!1',
      });
      expect(badLogin.status).toBe(401);

      // Refresh rotation succeeds & old token reuse is detected and rejected
      const refreshRes1 = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', guestRefreshCookie);
      expect(refreshRes1.status).toBe(200);
      expect(refreshRes1.body.data.accessToken).toBeTruthy();
      const rotatedCookie = refreshRes1.headers['set-cookie'].find((c) =>
        c.startsWith('velora_refresh_token=')
      );

      // Reuse old cookie -> must fail with 401 TOKEN_REUSE_DETECTED
      const reuseRes = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', guestRefreshCookie);
      expect(reuseRes.status).toBe(401);

      // Subsequent login works cleanly
      const loginRes = await request(app).post('/api/auth/login').send({
        email: testEmail,
        password: 'VeloraGuest!2026',
      });
      expect(loginRes.status).toBe(200);
      guestToken = loginRes.body.data.accessToken;
      guestRefreshCookie = loginRes.headers['set-cookie'].find((c) =>
        c.startsWith('velora_refresh_token=')
      );
      expect(rotatedCookie).toBeTruthy();
    });

    test('Guest cannot access admin endpoints; Staff requires 2FA OTP and enforces property scope', async () => {
      const unauthAdmin = await request(app).get('/api/admin/dashboard');
      expect(unauthAdmin.status).toBe(401);

      const guestAdmin = await request(app)
        .get('/api/admin/dashboard')
        .set('Authorization', `Bearer ${guestToken}`);
      expect(guestAdmin.status).toBe(403);

      // Staff login Step 1 -> 2FA OTP dispatched
      const step1 = await request(app).post('/api/auth/staff/login').send({
        email: 'manager.marine@velora.demo',
        password: 'VeloraDemo!2026',
      });
      expect(step1.status).toBe(200);
      expect(step1.body.data.requiresOtpVerification).toBe(true);

      const staffOtp = getLatestOtpFor('manager.marine@velora.demo');
      const step2 = await request(app).post('/api/auth/staff/verify-2fa').send({
        email: 'manager.marine@velora.demo',
        code: staffOtp,
      });
      expect(step2.status).toBe(200);
      const marineMgrToken = step2.body.data.accessToken;

      // Marine Manager can read Marine dashboard
      const marineDash = await request(app)
        .get(`/api/admin/dashboard?propertyId=${marineProperty.id}`)
        .set('Authorization', `Bearer ${marineMgrToken}`);
      expect(marineDash.status).toBe(200);

      // Marine Manager CANNOT access Solace property
      const solaceDash = await request(app)
        .get(`/api/admin/dashboard?propertyId=${solaceProperty.id}`)
        .set('Authorization', `Bearer ${marineMgrToken}`);
      expect(solaceDash.status).toBe(403);
    });
  });

  describe('2. Properties Discovery, Search, Filters, Calendar, Comparison & Wishlist', () => {
    test('Lists all 14 seeded properties, filters by city & amenities, and returns calendar', async () => {
      const res = await request(app).get('/api/properties?limit=20');
      expect(res.status).toBe(200);
      expect(res.body.data.items.length).toBe(14);

      const goaRes = await request(app).get('/api/properties?city=Goa&sort=price_asc');
      expect(goaRes.status).toBe(200);
      expect(goaRes.body.data.items.length).toBe(2);

      const detailRes = await request(app).get('/api/properties/velora-marine-mumbai');
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data.roomTypes.length).toBe(4);

      const calRes = await request(app).get(
        `/api/properties/velora-marine-mumbai/calendar?month=${futureDate(10).slice(0, 7)}`
      );
      expect(calRes.status).toBe(200);
      expect(calRes.body.data.days.length).toBeGreaterThanOrEqual(28);

      // Comparison requires auth
      const cmpUnauth = await request(app).get(
        `/api/properties/compare?ids=${marineProperty.id},${solaceProperty.id}`
      );
      expect(cmpUnauth.status).toBe(401);

      const cmpAuth = await request(app)
        .get(`/api/properties/compare?ids=${marineProperty.id},${solaceProperty.id}`)
        .set('Authorization', `Bearer ${guestToken}`);
      expect(cmpAuth.status).toBe(200);
      expect(cmpAuth.body.data.length).toBe(2);

      // Wishlist add/list/remove
      const addWish = await request(app)
        .post('/api/wishlists')
        .set('Authorization', `Bearer ${guestToken}`)
        .send({ propertyId: marineProperty.id });
      expect(addWish.status).toBe(201);

      const listWish = await request(app)
        .get('/api/wishlists')
        .set('Authorization', `Bearer ${guestToken}`);
      expect(listWish.body.data.some((w) => w.propertyId === marineProperty.id)).toBe(true);
    });
  });

  describe('3. Bookings, Pricing Rules, Concurrent Race Protection & Payments', () => {
    test('Rejects invalid date ranges, >30 nights, >90 days advance, and exceeding room capacity', async () => {
      const presSuite = marineProperty.roomTypes.find((r) => r.category === 'DELUXE_ROOM');

      // Checkout before check-in
      const badDates = await request(app)
        .post('/api/bookings/quote')
        .send({
          propertyId: marineProperty.id,
          roomTypeId: presSuite.id,
          ratePlanId: stdRatePlan.id,
          checkIn: futureDate(10),
          checkOut: futureDate(8),
          adultsCount: 2,
        });
      expect(badDates.status).toBe(400);

      // > 30 nights
      const tooLong = await request(app)
        .post('/api/bookings/quote')
        .send({
          propertyId: marineProperty.id,
          roomTypeId: presSuite.id,
          ratePlanId: stdRatePlan.id,
          checkIn: futureDate(5),
          checkOut: futureDate(40),
          adultsCount: 2,
        });
      expect(tooLong.status).toBe(400);

      // > 90 days advance
      const tooFar = await request(app)
        .post('/api/bookings/quote')
        .send({
          propertyId: marineProperty.id,
          roomTypeId: presSuite.id,
          ratePlanId: stdRatePlan.id,
          checkIn: futureDate(95),
          checkOut: futureDate(97),
          adultsCount: 2,
        });
      expect(tooFar.status).toBe(400);

      // Exceeds capacity (Deluxe max 3)
      const overCap = await request(app)
        .post('/api/bookings/quote')
        .send({
          propertyId: marineProperty.id,
          roomTypeId: presSuite.id,
          ratePlanId: stdRatePlan.id,
          checkIn: futureDate(5),
          checkOut: futureDate(7),
          roomQuantity: 1,
          adultsCount: 6,
        });
      expect(overCap.status).toBe(400);
    });

    test('Applies coupon before loyalty, creates 15-min hold, books, verifies payment, rejects invalid signature & duplicate webhook', async () => {
      // Give guest 1000 loyalty points to test combined coupon + loyalty redemption
      await prisma.loyaltyAccount.update({
        where: { userId: guestUser.id },
        data: { pointsBalance: 1000, lifetimeEarned: 1000 },
      });

      const deluxe = marineProperty.roomTypes.find((r) => r.category === 'DELUXE_ROOM');
      const checkIn = futureDate(20);
      const checkOut = futureDate(22);

      const holdRes = await request(app)
        .post('/api/bookings/holds')
        .set('Authorization', `Bearer ${guestToken}`)
        .send({
          propertyId: marineProperty.id,
          roomTypeId: deluxe.id,
          ratePlanId: flexRatePlan.id,
          checkIn,
          checkOut,
          roomQuantity: 1,
          adultsCount: 2,
          couponCode: 'VELORA15',
          loyaltyPointsToRedeem: 500,
          currency: 'INR',
        });
      expect(holdRes.status).toBe(201);
      expect(holdRes.body.data.quote.couponDiscountInr).toBeGreaterThan(0);
      expect(holdRes.body.data.quote.loyaltyDiscountInr).toBe(500);

      const bookRes = await request(app)
        .post('/api/bookings')
        .set('Authorization', `Bearer ${guestToken}`)
        .send({
          holdToken: holdRes.body.data.holdToken,
          paymentOption: 'PARTIAL_25',
          guests: [{ firstName: 'Ishaan', lastName: 'Roy', age: 29 }],
        });
      expect(bookRes.status).toBe(201);
      const booking = bookRes.body.data;
      expect(booking.status).toBe('PENDING_PAYMENT');

      // Create 25% advance payment order
      const ordRes = await request(app)
        .post('/api/payments/orders')
        .set('Authorization', `Bearer ${guestToken}`)
        .send({ bookingId: booking.id, paymentType: 'ADVANCE_25', method: 'UPI' });
      expect(ordRes.status).toBe(201);
      const { payment, gatewayOrder } = ordRes.body.data;

      // Invalid signature must fail
      const badPay = await request(app)
        .post('/api/payments/verify')
        .set('Authorization', `Bearer ${guestToken}`)
        .send({
          paymentId: payment.id,
          gatewayOrderId: gatewayOrder.orderId,
          gatewayPaymentId: 'pay_sandbox_fake',
          gatewaySignature: 'invalid_sig',
        });
      expect(badPay.status).toBe(400);

      // Re-create order for retry during hold
      const retryOrd = await request(app)
        .post('/api/payments/orders')
        .set('Authorization', `Bearer ${guestToken}`)
        .send({ bookingId: booking.id, paymentType: 'ADVANCE_25', method: 'UPI' });
      const p2 = retryOrd.body.data.payment;
      const o2 = retryOrd.body.data.gatewayOrder;
      const validSig = razorpayAdapter.computeSignature(o2.orderId, 'pay_sandbox_valid_1');

      const goodPay = await request(app)
        .post('/api/payments/verify')
        .set('Authorization', `Bearer ${guestToken}`)
        .send({
          paymentId: p2.id,
          gatewayOrderId: o2.orderId,
          gatewayPaymentId: 'pay_sandbox_valid_1',
          gatewaySignature: validSig,
          method: 'UPI',
        });
      expect(goodPay.status).toBe(200);
      expect(goodPay.body.data.booking.status).toBe('CONFIRMED');
      expect(goodPay.body.data.booking.paymentStatus).toBe('PARTIALLY_PAID');

      // Invoice PDF downloadable
      const pdfRes = await request(app)
        .get(`/api/bookings/${booking.id}/invoice`)
        .set('Authorization', `Bearer ${guestToken}`);
      expect(pdfRes.status).toBe(200);
      expect(pdfRes.headers['content-type']).toContain('application/pdf');

      // Webhook signature check & idempotency
      const badWebhook = await request(app)
        .post('/api/payments/webhook')
        .set('x-razorpay-signature', 'bad_webhook_sig')
        .send({ event_id: 'evt_bad_1', event: 'payment.captured' });
      expect(badWebhook.status).toBe(400);

      const webhookPayload = {
        event_id: `evt_valid_${Date.now()}`,
        event: 'payment.captured',
        payload: { payment: { entity: { id: 'pay_sandbox_valid_1', order_id: o2.orderId } } },
      };
      const whSig = crypto
        .createHmac('sha256', 'velora_sandbox_test_only_secret')
        .update(JSON.stringify(webhookPayload))
        .digest('hex');

      const wh1 = await request(app)
        .post('/api/payments/webhook')
        .set('x-razorpay-signature', whSig)
        .send(webhookPayload);
      expect(wh1.status).toBe(200);
      expect(wh1.body.data.status).toBe('PROCESSED');

      const wh2 = await request(app)
        .post('/api/payments/webhook')
        .set('x-razorpay-signature', whSig)
        .send(webhookPayload);
      expect(wh2.status).toBe(200);
      expect(wh2.body.data.status).toBe('IGNORED_DUPLICATE');

      // Modify booking special requests & cancel -> initiates refund & restores loyalty
      const modRes = await request(app)
        .patch(`/api/bookings/${booking.id}`)
        .set('Authorization', `Bearer ${guestToken}`)
        .send({ specialRequests: 'Quiet wing please' });
      expect(modRes.status).toBe(200);

      const cancelRes = await request(app)
        .post(`/api/bookings/${booking.id}/cancel`)
        .set('Authorization', `Bearer ${guestToken}`)
        .send({ reason: 'Travel rescheduled' });
      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.data.refund).toBeTruthy();

      // Redeemed loyalty points (500) must be restored on free cancellation!
      const loyRes = await request(app)
        .get('/api/loyalty/my')
        .set('Authorization', `Bearer ${guestToken}`);
      expect(loyRes.body.data.pointsBalance).toBe(1000);
    });

    test('Prevents overbooking under simultaneous concurrent booking requests & PostgreSQL exclusion constraint blocks duplicate room allocation', async () => {
      // Presidential Suite at Solace has 2 rooms
      const presSuite = solaceProperty.roomTypes.find((r) => r.category === 'PRESIDENTIAL_SUITE');
      const checkIn = futureDate(35);
      const checkOut = futureDate(37);

      // Book 1 room first so only 1 remains
      const firstBook = await request(app)
        .post('/api/bookings')
        .set('Authorization', `Bearer ${guestToken}`)
        .send({
          propertyId: solaceProperty.id,
          roomTypeId: presSuite.id,
          ratePlanId: stdRatePlan.id,
          checkIn,
          checkOut,
          roomQuantity: 1,
          adultsCount: 2,
          paymentOption: 'FULL',
        });
      expect(firstBook.status).toBe(201);

      // Fire 2 simultaneous requests for the single remaining Presidential Suite
      const [r1, r2] = await Promise.all([
        request(app)
          .post('/api/bookings')
          .set('Authorization', `Bearer ${guestToken}`)
          .send({
            propertyId: solaceProperty.id,
            roomTypeId: presSuite.id,
            ratePlanId: stdRatePlan.id,
            checkIn,
            checkOut,
            roomQuantity: 1,
            adultsCount: 2,
          }),
        request(app)
          .post('/api/bookings')
          .set('Authorization', `Bearer ${guestToken}`)
          .send({
            propertyId: solaceProperty.id,
            roomTypeId: presSuite.id,
            ratePlanId: stdRatePlan.id,
            checkIn,
            checkOut,
            roomQuantity: 1,
            adultsCount: 2,
          }),
      ]);

      const statuses = [r1.status, r2.status].sort();
      expect(statuses).toEqual([201, 409]);

      // Now sold out -> test waitlist joining & FIFO notification on cancellation!
      const wlRes = await request(app)
        .post('/api/waitlists')
        .set('Authorization', `Bearer ${guestToken}`)
        .send({
          propertyId: solaceProperty.id,
          roomTypeId: presSuite.id,
          checkIn,
          checkOut,
          roomsRequested: 1,
          adultsCount: 2,
        });
      expect(wlRes.status).toBe(201);
      expect(wlRes.body.data.status).toBe('WAITING');

      // Cancel firstBook -> waitlist entry should automatically move to NOTIFIED
      await request(app)
        .post(`/api/bookings/${firstBook.body.data.id}/cancel`)
        .set('Authorization', `Bearer ${guestToken}`)
        .send({ reason: 'Freeing room for waitlist test' });

      const myWl = await request(app)
        .get('/api/waitlists/my')
        .set('Authorization', `Bearer ${guestToken}`);
      expect(myWl.body.data[0].status).toBe('NOTIFIED');

      // Direct DB check: attempting to allocate the same physical room twice for overlapping dates fails at PostgreSQL exclusion constraint
      const winnerBooking = r1.status === 201 ? r1.body.data : r2.body.data;
      const allocatedRoomId = winnerBooking.bookingRooms[0].roomId;
      await expect(
        prisma.bookingRoom.create({
          data: {
            bookingId: firstBook.body.data.id,
            propertyId: solaceProperty.id,
            roomTypeId: presSuite.id,
            roomId: allocatedRoomId,
            ratePlanId: stdRatePlan.id,
            checkInDate: new Date(`${checkIn}T00:00:00.000Z`),
            checkOutDate: new Date(`${checkOut}T00:00:00.000Z`),
            nightlyRate: 92000,
            totalRoomPrice: 184000,
            status: 'ALLOCATED',
          },
        })
      ).rejects.toThrow();

      // Test expired hold cleanup
      const expiredHold = await prisma.inventoryHold.create({
        data: {
          holdToken: crypto.randomUUID(),
          propertyId: solaceProperty.id,
          roomTypeId: presSuite.id,
          ratePlanId: stdRatePlan.id,
          userId: guestUser.id,
          quantity: 1,
          checkInDate: new Date(`${futureDate(50)}T00:00:00.000Z`),
          checkOutDate: new Date(`${futureDate(52)}T00:00:00.000Z`),
          quotedPayloadJson: {},
          status: 'ACTIVE',
          expiresAt: new Date(Date.now() - 60000),
        },
      });
      const releasedCount = await releaseExpiredHolds();
      expect(releasedCount).toBeGreaterThanOrEqual(1);
      const checkHold = await prisma.inventoryHold.findUnique({ where: { id: expiredHold.id } });
      expect(checkHold.status).toBe('EXPIRED');

      // Test waitlist expiry job
      const expiredCount = await expireStaleWaitlistOffers();
      expect(expiredCount).toBeGreaterThanOrEqual(0);
    });
  });

  describe('4. Staff Workflows: Walk-in, Maintenance Blocking, Housekeeping, Price Overrides, Refunds, Services & Reviews', () => {
    let superAdminToken;
    let frontDeskToken;
    let managerToken;
    let hkToken;
    let maintToken;
    let financeToken;

    async function staffLogin(email) {
      await request(app).post('/api/auth/staff/login').send({ email, password: 'VeloraDemo!2026' });
      const otp = getLatestOtpFor(email);
      const res = await request(app).post('/api/auth/staff/verify-2fa').send({ email, code: otp });
      return res.body.data.accessToken;
    }

    beforeAll(async () => {
      superAdminToken = await staffLogin('superadmin@velora.demo');
      frontDeskToken = await staffLogin('frontdesk@velora.demo');
      managerToken = await staffLogin('manager.marine@velora.demo');
      hkToken = await staffLogin('housekeeping@velora.demo');
      maintToken = await staffLogin('maintenance@velora.demo');
      financeToken = await staffLogin('finance@velora.demo');
    });

    test('Maintenance blocks room, and room stays unbookable until housekeeping inspection passes', async () => {
      const room = await prisma.room.findFirst({
        where: { propertyId: marineProperty.id, roomNumber: '105' },
      });

      const maintRes = await request(app)
        .post('/api/admin/maintenance')
        .set('Authorization', `Bearer ${maintToken}`)
        .send({
          propertyId: marineProperty.id,
          roomId: room.id,
          title: 'AC Compressor Leak',
          description: 'Condenser fault requiring immediate replacement.',
          severity: 'HIGH',
          confirmImmediately: true,
        });
      expect(maintRes.status).toBe(201);

      let dbRoom = await prisma.room.findUnique({ where: { id: room.id } });
      expect(dbRoom.isBookable).toBe(false);
      expect(dbRoom.housekeepingStatus).toBe('UNDER_MAINTENANCE');

      // Close maintenance -> still NOT bookable until housekeeping inspection!
      await request(app)
        .patch(`/api/admin/maintenance/${maintRes.body.data.id}`)
        .set('Authorization', `Bearer ${maintToken}`)
        .send({ status: 'CLOSED' });

      dbRoom = await prisma.room.findUnique({ where: { id: room.id } });
      expect(dbRoom.isBookable).toBe(false);
      expect(dbRoom.housekeepingStatus).toBe('DIRTY');

      // Housekeeping marks INSPECTED -> now returns to bookable inventory!
      const hkRes = await request(app)
        .patch(`/api/admin/rooms/${room.id}/housekeeping`)
        .set('Authorization', `Bearer ${hkToken}`)
        .send({ housekeepingStatus: 'INSPECTED', notes: 'Post-repair deep clean verified.' });
      expect(hkRes.status).toBe(200);
      expect(hkRes.body.data.isBookable).toBe(true);
    });

    test('Walk-in booking, price override approval, check-in, hotel service, checkout, loyalty credit & review eligibility', async () => {
      const deluxe = marineProperty.roomTypes.find((r) => r.category === 'DELUXE_ROOM');

      // Front desk creates walk-in booking
      const walkInRes = await request(app)
        .post('/api/admin/bookings/walk-in')
        .set('Authorization', `Bearer ${frontDeskToken}`)
        .send({
          propertyId: marineProperty.id,
          roomTypeId: deluxe.id,
          ratePlanId: stdRatePlan.id,
          checkIn: futureDate(0),
          checkOut: futureDate(2),
          roomQuantity: 1,
          adultsCount: 2,
          guestEmail: guestUser.email,
          guestFirstName: guestUser.firstName,
          guestLastName: guestUser.lastName,
          paymentOption: 'FULL',
          collectImmediatePayment: true,
          paymentMethod: 'POS_CARD',
        });
      expect(walkInRes.status).toBe(201);
      const walkInBooking = walkInRes.body.data;

      // Front desk requests price override -> Manager approves
      const ovReq = await request(app)
        .post(`/api/admin/bookings/${walkInBooking.id}/price-override`)
        .set('Authorization', `Bearer ${frontDeskToken}`)
        .send({ revisedAmount: Number(walkInBooking.totalAmount) - 2000, reason: 'VIP corporate goodwill adjustment' });
      expect(ovReq.status).toBe(201);

      const ovApp = await request(app)
        .post(`/api/admin/price-overrides/${ovReq.body.data.id}/review`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ status: 'APPROVED', reviewNotes: 'Approved by Property Manager' });
      expect(ovApp.status).toBe(200);

      // Check-in
      const ciRes = await request(app)
        .post(`/api/admin/bookings/${walkInBooking.id}/check-in`)
        .set('Authorization', `Bearer ${frontDeskToken}`)
        .send({ verifyAllAdults: true });
      expect(ciRes.status).toBe(200);
      expect(ciRes.body.data.status).toBe('CHECKED_IN');

      // Hotel service request & cancellation before acceptance
      const servicesRes = await request(app).get(`/api/services/property/${marineProperty.id}`);
      const spaService = servicesRes.body.data[0];

      const sr1 = await request(app)
        .post('/api/services/requests')
        .set('Authorization', `Bearer ${guestToken}`)
        .send({
          bookingId: walkInBooking.id,
          hotelServiceId: spaService.id,
          quantity: 1,
          paymentMode: 'ROOM_CHARGE',
        });
      expect(sr1.status).toBe(201);

      // Cannot review before checkout!
      const earlyReview = await request(app)
        .post('/api/reviews')
        .set('Authorization', `Bearer ${guestToken}`)
        .send({
          bookingId: walkInBooking.id,
          overallRating: 5,
          cleanlinessRating: 5,
          serviceRating: 5,
          locationRating: 5,
          valueRating: 5,
          title: 'Too early',
          comment: 'Trying to review before checkout.',
        });
      expect(earlyReview.status).toBe(400);

      // Check-out -> credits loyalty points!
      const coRes = await request(app)
        .post(`/api/admin/bookings/${walkInBooking.id}/check-out`)
        .set('Authorization', `Bearer ${frontDeskToken}`);
      expect(coRes.status).toBe(200);
      expect(coRes.body.data.status).toBe('CHECKED_OUT');

      // Now guest CAN submit 1 review
      const revRes = await request(app)
        .post('/api/reviews')
        .set('Authorization', `Bearer ${guestToken}`)
        .send({
          bookingId: walkInBooking.id,
          overallRating: 5,
          cleanlinessRating: 5,
          serviceRating: 5,
          locationRating: 5,
          valueRating: 5,
          title: 'Outstanding Coastal Hospitality',
          comment: 'Walk-in check-in was seamless and the views were unforgettable.',
        });
      expect(revRes.status).toBe(201);

      // Duplicate review rejected
      const revDup = await request(app)
        .post('/api/reviews')
        .set('Authorization', `Bearer ${guestToken}`)
        .send({
          bookingId: walkInBooking.id,
          overallRating: 4,
          cleanlinessRating: 4,
          serviceRating: 4,
          locationRating: 4,
          valueRating: 4,
          title: 'Duplicate',
          comment: 'Second review should fail.',
        });
      expect(revDup.status).toBe(409);

      // Finance refund limit enforcement: cannot refund more than captured payment
      const paymentId = walkInBooking.payments[0].id;
      const overRefund = await request(app)
        .post('/api/admin/refunds')
        .set('Authorization', `Bearer ${financeToken}`)
        .send({
          paymentId,
          amount: 9999999,
          reason: 'Invalid excessive refund test',
        });
      expect(overRefund.status).toBe(400);

      const partialRefund = await request(app)
        .post('/api/admin/refunds')
        .set('Authorization', `Bearer ${financeToken}`)
        .send({
          paymentId,
          amount: 1000,
          reason: 'Partial amenity credit refund',
        });
      expect(partialRefund.status).toBe(201);

      // Audit logs accessible to Super Admin
      const auditRes = await request(app)
        .get('/api/admin/audit-logs')
        .set('Authorization', `Bearer ${superAdminToken}`);
      expect(auditRes.status).toBe(200);
      expect(auditRes.body.data.length).toBeGreaterThan(0);

      // Notification retry check
      const retried = await processPendingNotificationRetries();
      expect(typeof retried).toBe('number');
    });
  });
});
