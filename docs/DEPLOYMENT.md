# VELORA Hotels & Resorts — Deployment Guide

## 1. Architecture Targets
- **Frontend:** Vercel (`client/`, configured via `client/vercel.json`)
- **Backend API:** Render Node.js Web Service (`server/`, configured via `render.yaml`)
- **Database:** Managed PostgreSQL 16+ (with `btree_gist` extension enabled)

## 2. Required Environment Variables (Production)
Copy `.env.example` as reference and configure these in Render / your host secret manager (never commit `.env` files):
- `NODE_ENV=production`
- `PORT=5000`
- `CLIENT_URL=https://<your-vercel-domain>`
- `DATABASE_URL=postgresql://<user>:<password>@<host>:5432/<db>?sslmode=require`
- `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET` (64+ char cryptographically random secrets)
- `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=none` (for cross-origin Vercel -> Render cookies)
- `SEED_DEMO_DATA=false` (NEVER ship demo passwords in production)
- `ENABLE_CRON_JOBS=true`
- **External Integrations (Supply real credentials before enabling):**
  - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (required for live INR & international payments; verify Razorpay international card activation in merchant dashboard)
  - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
  - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`
  - `SMS_PROVIDER`, `SMS_API_KEY`, `WHATSAPP_PROVIDER`, `WHATSAPP_API_KEY`

## 3. Database Migration & Initial Seed
```bash
cd server
npx prisma generate
npx prisma migrate deploy
SEED_DEMO_DATA=false node prisma/seed.js
```
Then create the initial production Super Admin securely via CLI or controlled bootstrap script and invite operational staff via the Admin Portal.
