const swaggerJsdoc = require('swagger-jsdoc');

const options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'VELORA Hotels & Resorts API',
      version: '1.0.0',
      description:
        'Modular monolithic REST API for VELORA Hotels & Resorts — Guest Discovery, Reservations, Razorpay Payments, Loyalty, Services, and Staff Administration across 14 luxury properties in India.',
    },
    servers: [{ url: '/api', description: 'VELORA REST API Base' }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
    paths: {
      '/health': { get: { summary: 'API & Database Health Check', tags: ['System'], responses: { 200: { description: 'Healthy' } } } },
      '/auth/register': { post: { summary: 'Register Guest Account (dispatches Email OTP)', tags: ['Auth'], responses: { 201: { description: 'Registered' } } } },
      '/auth/verify-otp': { post: { summary: 'Verify OTP & Establish Session', tags: ['Auth'], responses: { 200: { description: 'Authenticated' } } } },
      '/auth/login': { post: { summary: 'Guest Login', tags: ['Auth'], responses: { 200: { description: 'Authenticated' } } } },
      '/auth/staff/login': { post: { summary: 'Staff Login Step 1 (Password + 2FA OTP challenge)', tags: ['Auth'], responses: { 200: { description: 'OTP Sent' } } } },
      '/auth/staff/verify-2fa': { post: { summary: 'Staff Login Step 2 (2FA OTP verification)', tags: ['Auth'], responses: { 200: { description: 'Authenticated' } } } },
      '/auth/refresh': { post: { summary: 'Rotate Refresh Token & Issue Access Token', tags: ['Auth'], responses: { 200: { description: 'Rotated' } } } },
      '/properties': { get: { summary: 'Search & Filter all 14 VELORA Properties', tags: ['Properties'], responses: { 200: { description: 'Property list' } } } },
      '/properties/{slugOrId}': { get: { summary: 'Property Details, Room Categories & Availability', tags: ['Properties'], responses: { 200: { description: 'Property detail' } } } },
      '/properties/{slugOrId}/calendar': { get: { summary: 'Interactive Monthly Availability Calendar', tags: ['Properties'], responses: { 200: { description: 'Calendar days' } } } },
      '/bookings/quote': { post: { summary: 'Compute Authoritative Booking Price Breakdown (Coupons, Loyalty, GST)', tags: ['Bookings'], responses: { 200: { description: 'Quote' } } } },
      '/bookings/holds': { post: { summary: 'Create 15-Minute Room Inventory Hold', tags: ['Bookings'], security: [{ bearerAuth: [] }], responses: { 201: { description: 'Hold created' } } } },
      '/bookings': { post: { summary: 'Create Booking (from Hold or Direct)', tags: ['Bookings'], security: [{ bearerAuth: [] }], responses: { 201: { description: 'Booking created' } } } },
      '/bookings/{id}/invoice': { get: { summary: 'Download PDF Tax Invoice & Receipt', tags: ['Bookings'], security: [{ bearerAuth: [] }], responses: { 200: { description: 'PDF file' } } } },
      '/payments/orders': { post: { summary: 'Create Razorpay / Sandbox Payment Order (100% or 25%)', tags: ['Payments'], security: [{ bearerAuth: [] }], responses: { 201: { description: 'Order created' } } } },
      '/payments/verify': { post: { summary: 'Verify Gateway HMAC Signature & Capture Payment', tags: ['Payments'], security: [{ bearerAuth: [] }], responses: { 200: { description: 'Payment captured' } } } },
      '/payments/webhook': { post: { summary: 'Razorpay Idempotent Webhook Handler', tags: ['Payments'], responses: { 200: { description: 'Webhook processed' } } } },
      '/admin/dashboard': { get: { summary: 'Admin KPIs (Occupancy, ADR, RevPAR, Trends)', tags: ['Admin'], security: [{ bearerAuth: [] }], responses: { 200: { description: 'Analytics' } } } },
    },
  },
  apis: [],
};

module.exports = swaggerJsdoc(options);
