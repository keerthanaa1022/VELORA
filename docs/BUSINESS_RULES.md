# VELORA Hotels & Resorts — Finalized Business Rules

## 1. Stay & Occupancy Rules
- **Stay Window:** Minimum 1 night, maximum 30 nights, advance booking window up to 90 days (same-day bookings permitted).
- **Times:** Standard Check-in 2:00 PM; Standard Checkout 11:00 AM; Reception operates 24/7.
- **Occupancy:** At least 1 adult (12+) required per booking. Age categories: Infants (0–2), Children (3–11), Adults (12+). Complimentary child age & extra adult/child charges are configurable per property.
- **Inventory Protection:** 15-minute `InventoryHold` locks quoted prices & discounts. Concurrent bookings serialize on `RoomType` row lock + PostgreSQL `btree_gist` exclusion constraint (`booking_room_no_overlap`).

## 2. Pricing, Taxes, Coupons & VELORA Rewards
- **Order of Operations:** `Room Subtotal + Extra Guest Charges` -> apply `Coupon` -> apply `VELORA Rewards` -> compute property-configured Indian GST slabs (0% <= ₹1,000, 12% <= ₹7,500, 18% > ₹7,500) + Service Charge & Municipal Fees.
- **Decimal Safety:** All server-side monetary computations use `decimal.js` and persist in PostgreSQL `DECIMAL(12,2)` / `DECIMAL(12,6)`.
- **Multi-Currency:** Supports `INR` and `USD`, preserving original currency, original amount, stored exchange rate, and `INR` reporting total so historical transactions never mutate on FX updates.
- **VELORA Rewards:** 1 point per ₹200 eligible pre-tax/post-discount spend; 1 point = ₹1 redemption capped at 25% of eligible discounted value; non-expiring; credited after `CHECKED_OUT` + settled payment; reversed/restored idempotently on refunds.

## 3. Rate Plans, Cancellations, No-Show & Refunds
- **Flexible:** Free cancellation >= 48 hours before 2:00 PM check-in; late cancellation = 1 night room charge.
- **Standard:** Free cancellation >= 24 hours before 2:00 PM check-in; late cancellation = 1 night room charge.
- **Non-Refundable:** No refund.
- **No-Show:** Forfeits only the 25% advance; remaining 75% is not charged.
- **Refunds:** Initiated within 3 business days; never exceeds captured amount; partial refunds supported.

## 4. Operations, KPIs & Support
- **KPI Formulas:**
  - `Occupancy Rate = Occupied room nights / Available room nights × 100` (excludes cancelled/no-show from occupied; subtracts blocked/maintenance rooms from available).
  - `ADR = Room revenue (excl. taxes & complimentary stays) / Paid rooms sold`.
  - `RevPAR = Room revenue (excl. taxes & complimentary stays) / Available room nights`.
- **Maintenance Gate:** Confirmed maintenance automatically blocks the room (`isBookable = false`, `UNDER_MAINTENANCE`). After repair closure, the room moves to `DIRTY` and returns to bookable inventory **only after housekeeping inspection completes**.
- **Support SLA:** 24-hour response target; `CRITICAL` complaints auto-escalate immediately to Property Manager.
