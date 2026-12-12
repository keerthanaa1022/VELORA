# VELORA Hotels & Resorts — API Reference

Interactive OpenAPI / Swagger UI is served live at `/api/docs` (raw spec at `/api/docs.json`).

## Endpoint Groups
- `GET /api/health` — API & PostgreSQL connectivity health check.
- `/api/auth/*` — Guest registration, Email OTP verification, Guest login (with new-device OTP check), Staff 2-step login (`POST /staff/login` + `POST /staff/verify-2fa`), Refresh token rotation (`/refresh`), Logout (`/logout`), Staff invitation acceptance (`/staff/accept-invitation`).
- `/api/profile/*` — Authenticated guest profile, name/phone edits, verified email change, communication preferences, JSON data export (`/export`), and PII anonymization deletion request (`/deletion-request`).
- `/api/properties/*` — Search/filter/sort all 14 properties, property detail, interactive monthly availability calendar (`/:slugOrId/calendar`), authenticated property comparison (`/compare?ids=...`).
- `/api/wishlists/*` — Authenticated cross-device guest wishlist CRUD.
- `/api/bookings/*` — Authoritative quote engine (`POST /quote`), 15-min inventory holds (`POST /holds`), booking creation (`POST /`), booking details, modification (`PATCH /:id`), cancellation (`POST /:id/cancel`), and downloadable PDF tax invoice (`GET /:id/invoice`).
- `/api/payments/*` — Create Razorpay/Sandbox order (`POST /orders`), HMAC signature verification & capture (`POST /verify`), idempotent Razorpay webhook (`POST /webhook`).
- `/api/waitlists/*` — FIFO waitlist join, view, and cancel.
- `/api/reviews/*` — Property reviews (`GET /property/:propertyId`), completed-stay review submission (`POST /`), helpfulness voting (`POST /:id/helpful`), staff moderation (`PATCH /:id/moderate`).
- `/api/services/*` — Property hotel services catalog, guest service requests (`ROOM_CHARGE` / `PAY_NOW`), pre-acceptance guest cancellation, and staff fulfillment workflow.
- `/api/support/*` — Public/guest enquiries (general, property, transport pickup/drop/local, group bookings), authenticated complaint tickets with automatic CRITICAL escalation to Property Manager.
- `/api/loyalty/*` — VELORA Rewards balance, tier, ledger (`/my`), and coupon validation (`/validate-coupon`).
- `/api/notifications/*` — Authenticated guest notification history & delivery attempts (`/my`).
- `/api/admin/*` — Role- and property-scoped endpoints for Executive Dashboard KPIs, Property & Content Approvals, Rooms & Blocks, Housekeeping, Maintenance, Bookings & Walk-ins, Price Overrides, Finance & Refunds, Coupons, Staff Invitations & Deactivation, Audit Logs, and Messy Data Imports.
