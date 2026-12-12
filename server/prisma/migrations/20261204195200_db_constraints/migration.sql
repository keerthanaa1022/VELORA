-- Enable btree_gist for exclusion constraints on room allocations
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Booking date & occupancy integrity constraints
ALTER TABLE "Booking"
  ADD CONSTRAINT "booking_checkout_after_checkin" CHECK ("checkOutDate" > "checkInDate"),
  ADD CONSTRAINT "booking_stay_1_to_30_nights" CHECK (("checkOutDate" - "checkInDate") BETWEEN 1 AND 30 AND "nights" BETWEEN 1 AND 30),
  ADD CONSTRAINT "booking_at_least_one_adult" CHECK ("adultsCount" >= 1),
  ADD CONSTRAINT "booking_non_negative_amounts" CHECK ("roomSubtotal" >= 0 AND "totalAmount" >= 0 AND "paidAmount" >= 0),
  ADD CONSTRAINT "booking_paid_not_exceeding_total" CHECK ("paidAmount" <= "totalAmount");

-- BookingRoom date integrity & overlap exclusion constraint (half-open [checkInDate, checkOutDate))
ALTER TABLE "BookingRoom"
  ADD CONSTRAINT "booking_room_checkout_after_checkin" CHECK ("checkOutDate" > "checkInDate"),
  ADD CONSTRAINT "booking_room_stay_1_to_30_nights" CHECK (("checkOutDate" - "checkInDate") BETWEEN 1 AND 30),
  ADD CONSTRAINT "booking_room_no_overlap" EXCLUDE USING gist (
    "roomId" WITH =,
    daterange("checkInDate", "checkOutDate", '[)') WITH &&
  ) WHERE ("roomId" IS NOT NULL AND "status" IN ('RESERVED', 'ALLOCATED', 'CHECKED_IN'));

-- InventoryHold date integrity
ALTER TABLE "InventoryHold"
  ADD CONSTRAINT "inventory_hold_checkout_after_checkin" CHECK ("checkOutDate" > "checkInDate"),
  ADD CONSTRAINT "inventory_hold_stay_1_to_30_nights" CHECK (("checkOutDate" - "checkInDate") BETWEEN 1 AND 30),
  ADD CONSTRAINT "inventory_hold_positive_qty" CHECK ("quantity" >= 1);

-- Waitlist date & adult integrity
ALTER TABLE "Waitlist"
  ADD CONSTRAINT "waitlist_checkout_after_checkin" CHECK ("checkOutDate" > "checkInDate"),
  ADD CONSTRAINT "waitlist_stay_1_to_30_nights" CHECK (("checkOutDate" - "checkInDate") BETWEEN 1 AND 30),
  ADD CONSTRAINT "waitlist_at_least_one_adult" CHECK ("adultsCount" >= 1);

-- RoomBlock date integrity
ALTER TABLE "RoomBlock"
  ADD CONSTRAINT "room_block_valid_dates" CHECK ("endDate" >= "startDate");

-- Payment & Refund positive amount constraints
ALTER TABLE "Payment"
  ADD CONSTRAINT "payment_positive_amount" CHECK ("amount" > 0);

ALTER TABLE "Refund"
  ADD CONSTRAINT "refund_positive_amount" CHECK ("amount" > 0);
