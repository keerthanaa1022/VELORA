# VELORA Hotels & Resorts

**"Where Every Stay Becomes a Story."**

A full-stack luxury hotel booking and multi-property hospitality operations platform spanning 14 properties across India. Built with React, Vite, Tailwind CSS, Node.js, Express, Prisma ORM, and PostgreSQL.

## Quick Start (Local Development)
1. **Prerequisites:** Node.js 20+, PostgreSQL 16+ (tested with PostgreSQL 19).
2. **Environment:**
   ```bash
   cp .env.example server/.env
   # Update DATABASE_URL / TEST_DATABASE_URL in server/.env
   ```
3. **Database Setup & Seed:**
   ```bash
   cd server
   npm install
   npx prisma generate
   npx prisma migrate deploy
   node prisma/seed.js
   ```
4. **Run Backend & Frontend:**
   ```bash
   # Terminal 1 (API on :5000 + Swagger UI at /api/docs)
   cd server && npm run dev

   # Terminal 2 (React Vite on :5173)
   cd client && npm install && npm run dev
   ```

## Development Demo Credentials (`SEED_DEMO_DATA=true` only)
Password for all seeded demo accounts: **`VeloraDemo!2026`**
- **Guest:** `guest@velora.demo` (GOLD tier, seeded completed & upcoming stays)
- **Super Admin:** `superadmin@velora.demo` (Staff login uses Password + 2FA Email OTP)
- **Central Management:** `central@velora.demo`
- **Property Manager (Marine):** `manager.marine@velora.demo`
- **Front Desk:** `frontdesk@velora.demo`
- **Housekeeping:** `housekeeping@velora.demo`
- **Maintenance:** `maintenance@velora.demo`
- **Finance:** `finance@velora.demo`
- **Reservations:** `reservations@velora.demo`
- **Service Staff:** `services@velora.demo`

> **Note on External Providers:** When `RAZORPAY_*`, `CLOUDINARY_*`, `SMTP_*`, or `SMS_*` keys are unset in local dev, VELORA runs via documented sandbox/dev adapters (writing emails to `server/.dev-mailbox.json` without logging OTPs). Never deploy with `SEED_DEMO_DATA=true` or sandbox mode.

## Documentation
- [System Architecture](docs/ARCHITECTURE.md)
- [Database & Normalization](docs/DATABASE.md)
- [API Reference](docs/API.md)
- [Security](docs/SECURITY.md)
- [Business Rules](docs/BUSINESS_RULES.md)
- [Testing Guide](docs/TESTING.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
