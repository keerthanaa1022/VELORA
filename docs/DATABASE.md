# VELORA Hotels & Resorts — Database Architecture

## 1. Schema Summary (`server/prisma/schema.prisma`)
PostgreSQL 19 + Prisma ORM with 45+ normalized models across 8 domains:
- **Identity & RBAC:** `User`, `Role`, `Permission`, `RolePermission`, `UserRole`, `StaffAssignment`, `RefreshToken`, `OtpVerification`, `StaffInvitation`, `AccountDeletionRequest`
- **Portfolio & Inventory:** `Property`, `PropertyImage`, `ContentApproval`, `Amenity`, `PropertyAmenity`, `RoomType`, `Room`, `RoomBlock`, `RatePlan`, `RatePlanPrice`
- **Bookings & Holds:** `Booking`, `BookingRoom`, `BookingGuest`, `InventoryHold`, `PriceOverrideRequest`
- **Payments & FX:** `Payment`, `Refund`, `PaymentWebhookEvent`, `ExchangeRate`
- **Operations:** `HousekeepingTask`, `MaintenanceRequest`
- **Engagement & Loyalty:** `Review`, `ReviewHelpfulnessVote`, `Wishlist`, `LoyaltyAccount`, `LoyaltyTransaction`, `CouponCampaign`, `Coupon`, `CouponRedemption`, `Waitlist`, `WaitlistNotificationHistory`
- **Services, Support & Notifications:** `HotelService`, `ServiceRequest`, `ServiceCharge`, `Enquiry`, `ComplaintTicket`, `ComplaintEscalationHistory`, `GuestCommunicationPreference`, `Notification`, `NotificationDeliveryAttempt`
- **Audit & Imports:** `AuditLog`, `ImportBatch`, `ImportRecord`

## 2. Database-Level Integrity Constraints (`20261204195200_db_constraints`)
- `booking_checkout_after_checkin`: `CHECK ("checkOutDate" > "checkInDate")`
- `booking_stay_1_to_30_nights`: `CHECK (("checkOutDate" - "checkInDate") BETWEEN 1 AND 30 AND "nights" BETWEEN 1 AND 30)`
- `booking_at_least_one_adult`: `CHECK ("adultsCount" >= 1)`
- `booking_paid_not_exceeding_total`: `CHECK ("paidAmount" <= "totalAmount")`
- `booking_room_no_overlap`: PostgreSQL `EXCLUDE USING gist ("roomId" WITH =, daterange("checkInDate", "checkOutDate", '[)') WITH &&) WHERE ("roomId" IS NOT NULL AND "status" IN ('RESERVED', 'ALLOCATED', 'CHECKED_IN'))` — uses half-open intervals `[checkIn, checkOut)` so same-day turnover is permitted while overlapping physical allocations are impossible even under concurrent transactions.
- `payment_positive_amount` & `refund_positive_amount`: `CHECK ("amount" > 0)`.

## 3. Messy Import & Quarantine Pipeline (`server/src/services/import.service.js`)
- Covers all 4 required sources: `BOOKINGS`, `ROOM_INVENTORY`, `GUEST_STAYS`, `GUEST_REVIEWS` across all 14 properties.
- Preserves raw payload in `ImportRecord.rawPayloadJson`.
- Normalizes category aliases (`"Delux Rm"` -> `DELUXE_ROOM`, `"Exec Suite"` -> `EXECUTIVE_SUITE`, `"Maharaja Suite"` -> `PRESIDENTIAL_SUITE`) and currencies (`"Rs."`/`"₹"` -> `INR`, `"$"` -> `USD`).
- Quarantines (`QUARANTINED`) invalid dates (`checkOut <= checkIn`, stay > 30 nights), missing required fields, and negative amounts **without silently modifying invalid dates**.
- Flags duplicate source records (`DUPLICATE_FLAGGED`).
