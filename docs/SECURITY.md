# VELORA Hotels & Resorts — Security Architecture

- **Password Hashing:** `bcryptjs` with configurable work factor (`BCRYPT_ROUNDS=10`). Strong password policy enforced via Zod (min 8 chars, uppercase, lowercase, digit, special character).
- **JWT & Refresh Token Rotation:** Short-lived access tokens (`15m`) kept in memory on the frontend (never trusted from `localStorage`), paired with `httpOnly`, `SameSite` refresh cookies (`7d`) stored as SHA-256 hashes in `RefreshToken` with `familyId`. Reuse of any already-rotated refresh token immediately revokes the entire token family.
- **Staff 2FA & Invitation-Only Onboarding:** No public staff registration. Only `SUPER_ADMIN` can invite staff (`POST /api/admin/staff/invite`); invited staff set their own password. Every staff login requires password verification plus a 6-digit Email OTP (`STAFF_2FA`).
- **Immediate Session Revocation:** Deactivating a staff account sets `isActive=false` and revokes all active `RefreshToken` rows immediately; `authenticate` middleware verifies live DB `isActive` status on every protected request.
- **RBAC & Property-Level Authorization:** 10 roles (9 staff + Guest) mapped to 23 granular permissions enforced on every backend route via `requirePermission(...)` and `assertPropertyAccess(...)`.
- **Payment Security:** Never stores card numbers or CVVs; verifies Razorpay payment and webhook signatures with `crypto.timingSafeEqual` over HMAC-SHA256 digests.
- **Zero Secret/OTP Logging:** `logger.redactObject` strips `password`, `otp`, `code`, `token`, `secret`, `cardNumber`, and `cvv` from logs and audit snapshots.
- **HTTP Hardening:** Helmet security headers, strict CORS allowlist in production, Zod input validation, parameterized Prisma queries (SQL injection safe), and route-specific rate limiters.
