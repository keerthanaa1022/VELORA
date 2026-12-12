# VELORA Hotels & Resorts — System Architecture

## 1. Architectural Overview
VELORA is built as a **modular monolith** backed by a centralized PostgreSQL database, serving both the Guest-Facing Website and the Enterprise Staff & Administration Portal through one unified REST API.

```mermaid
flowchart TB
  Guest["Guest Browser (React + Vite + Tailwind)"] -->|HTTPS / REST + Cookies| API["Express.js Modular Monolith"]
  Staff["Staff Portal (React + Admin Layout)"] -->|HTTPS / REST + 2FA JWT| API

  subgraph Backend["VELORA Express Server"]
    Auth["Auth, RBAC & 2FA Module"]
    Prop["Properties, Availability & Wishlist"]
    Book["Booking, Holds & Pricing Engine (Decimal.js)"]
    Pay["Payments, Refunds & Webhook Verification"]
    Ops["Admin, Housekeeping, Maintenance & Imports"]
    Cron["Background Jobs (Holds, Waitlists, 24h Reminders, Retries)"]
  end

  API --> Auth
  API --> Prop
  API --> Book
  API --> Pay
  API --> Ops

  Backend --> Prisma["Prisma ORM + PostgreSQL Transactions"]
  Prisma --> DB[("PostgreSQL 19 (btree_gist + CHECK constraints)")]
  Pay -->|HMAC-SHA256| RZP["Razorpay Adapter / Sandbox"]
  Ops -->|Adapter| CLD["Cloudinary / Local Disk"]
  Backend -->|Async Safe| NOTIF["Notification Service (Email / SMS / WhatsApp)"]
```

## 2. Weakest Architectural Area & Scaling Roadmap
- **Weakest Area Under High Concurrency:**
  1. **Database Row-Lock Serialization on Hot Room Categories:** During flash sales, `SELECT ... FOR UPDATE` on `RoomType` serializes concurrent inventory checks on PostgreSQL primary, and background jobs (hold expiration, notification retries, reminder sweeps) run in-process via `node-cron` inside the Express web process.
  2. **Dynamic Monthly Calendar Availability Scans:** Computing 30-day availability per day performs multiple queries per calendar render.

- **Production Scaling Path (When Justified by Load):**
  1. **Redis Caching & Distributed Locks:** Cache property catalog, amenities, and short-TTL availability snapshots in Redis; invalidate keys on booking/cancellation/block events.
  2. **Dedicated Background Workers (BullMQ + Redis):** Move `releaseExpiredHolds`, `expireStaleWaitlistOffers`, `processPendingNotificationRetries`, PDF invoice generation, and 24-hour reminder dispatches out of the API process into horizontally scaled worker dynos.
  3. **PostgreSQL Read Replicas:** Route guest property discovery, search, reviews, and admin analytics dashboards to read replicas while keeping transactional bookings and payments on the primary writer.
  4. **CDN & Object Storage:** Serve Vite static assets via Vercel Edge CDN and property imagery via Cloudinary/Cloudflare CDN with responsive WebP/AVIF transforms.
  5. **Database Partitioning:** Range-partition high-growth append-only tables (`AuditLog` with 7-year retention, `NotificationDeliveryAttempt`, `ImportRecord`) by year/month.
  6. **Selective Service Extraction:** Extract Notifications/PDF Generation and Analytics Reporting first if traffic demands independent scaling, keeping core Inventory + Booking + Payment ACID transactions together.
