# VELORA Hotels & Resorts — Testing Documentation

## 1. Test Suites
| Suite | Framework | Location | Scope |
| --- | --- | --- | --- |
| Backend Unit | Jest | `server/tests/unit/businessRules.test.js` | GST slabs, age classification, cancellation penalties, messy import normalization & quarantine, log redaction |
| Backend Integration | Jest + Supertest + PostgreSQL | `server/tests/integration/velora.api.test.js` | Auth, OTP, refresh rotation & reuse detection, RBAC, property scope, 14 properties, concurrent booking race protection, `btree_gist` exclusion, Razorpay HMAC & webhooks, maintenance blocking + HK inspection gate, price overrides, refunds, loyalty, waitlist, services, reviews, audit logs |
| Frontend Component | Vitest + React Testing Library | `client/src/test/GuestUi.test.jsx` | PropertyCard, currency formatting, Feedback alerts & empty states |
| End-to-End | Playwright | `client/e2e/velora.spec.js` | Full Guest registration -> OTP -> profile -> discovery -> booking -> sandbox payment -> cancellation; Staff 2FA login -> Admin dashboard -> Bookings |

## 2. Running Tests Locally
1. Ensure PostgreSQL is running and `server/.env` has `DATABASE_URL` and `TEST_DATABASE_URL` configured.
2. Backend unit & integration tests:
   ```bash
   cd server
   npm run test:unit
   npm run test:integration
   ```
3. Frontend component tests & production build:
   ```bash
   cd client
   npm test
   npm run build
   ```
4. End-to-End Playwright tests (with API server on `:5000` and Vite client on `:5173`):
   ```bash
   cd client
   npx playwright install chromium
   npm run test:e2e
   ```
