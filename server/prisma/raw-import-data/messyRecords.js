const MESSY_BOOKING_ROWS = [
  // Valid INR with non-standard label
  {
    sourceRef: 'IMP-BK-001',
    propertyCode: 'VLR-BOM-MAR',
    roomCategory: 'Delux Rm',
    checkInDate: '2026-11-01',
    checkOutDate: '2026-11-04',
    currency: 'Rs.',
    rateAmount: 18500,
    guestEmail: 'arjun.kapoor@demo.velora.test',
    guestName: 'Arjun Kapoor',
    adultsCount: 2,
    childrenCount: 0,
    status: 'confirmed',
  },
  // Valid USD rate
  {
    sourceRef: 'IMP-BK-002',
    propertyCode: 'VLR-GOI-SOL',
    roomCategory: 'Exec Suite',
    checkInDate: '2026-11-10',
    checkOutDate: '2026-11-14',
    currency: '$',
    rateAmount: 520,
    guestEmail: 'elena.vance@demo.velora.test',
    guestName: 'Elena Vance',
    adultsCount: 2,
    childrenCount: 1,
    status: 'CHECKED_OUT',
  },
  // Messy case: checkout date EARLIER than check-in date (MUST BE QUARANTINED, NEVER SILENTLY FIXED)
  {
    sourceRef: 'IMP-BK-003',
    propertyCode: 'VLR-JAI-HAV',
    roomCategory: 'Maharaja Suite',
    checkInDate: '2026-11-18',
    checkOutDate: '2026-11-15',
    currency: 'INR',
    rateAmount: 88000,
    guestEmail: 'vikram.rathore@demo.velora.test',
    guestName: 'Vikram Rathore',
    adultsCount: 2,
    status: 'CONFIRMED',
  },
  // Messy case: incomplete record (missing guestEmail and negative rate)
  {
    sourceRef: 'IMP-BK-004',
    propertyCode: 'VLR-DEL-IMP',
    roomCategory: 'Premiere',
    checkInDate: '2026-11-20',
    checkOutDate: '2026-11-22',
    currency: 'INR',
    rateAmount: -1200,
    guestEmail: '',
    guestName: 'Incomplete Guest',
    adultsCount: 1,
  },
  // Messy case: duplicate sourceRef
  {
    sourceRef: 'IMP-BK-001',
    propertyCode: 'VLR-BOM-MAR',
    roomCategory: 'Deluxe Room',
    checkInDate: '2026-11-01',
    checkOutDate: '2026-11-04',
    currency: 'INR',
    rateAmount: 18500,
    guestEmail: 'arjun.kapoor@demo.velora.test',
    guestName: 'Arjun Kapoor',
    adultsCount: 2,
  },
  // Messy case: unknown property code + unknown category label
  {
    sourceRef: 'IMP-BK-005',
    propertyCode: 'VLR-UNKNOWN',
    roomCategory: 'attic-loft',
    checkInDate: '2026-11-05',
    checkOutDate: '2026-11-07',
    currency: 'USD',
    rateAmount: 300,
    guestEmail: 'test.guest@demo.velora.test',
    adultsCount: 0,
  },
  // Valid across remaining properties
  {
    sourceRef: 'IMP-BK-006',
    propertyCode: 'VLR-UDR-ARV',
    roomCategory: 'Royal Presidential',
    checkInDate: '2026-11-08',
    checkOutDate: '2026-11-11',
    currency: '₹',
    rateAmount: 105000,
    guestEmail: 'meera.singhania@demo.velora.test',
    guestName: 'Meera Singhania',
    adultsCount: 2,
    status: 'CHECKED_OUT',
  },
];

const MESSY_ROOM_INVENTORY_ROWS = [
  { sourceRef: 'IMP-RM-001', propertyCode: 'VLR-BOM-FRT', roomCategory: 'heritage premium', roomNumber: '101', floor: 1, housekeepingStatus: 'clean' },
  { sourceRef: 'IMP-RM-002', propertyCode: 'VLR-BOM-JHU', roomCategory: 'Deluxe', roomNumber: '201', floor: 2, housekeepingStatus: 'ready for occupancy' },
  { sourceRef: 'IMP-RM-003', propertyCode: 'VLR-BLR-IND', roomCategory: 'grand suite', roomNumber: '301', floor: 3, housekeepingStatus: 'dirty' },
  // Duplicate room inventory
  { sourceRef: 'IMP-RM-004', propertyCode: 'VLR-BLR-IND', roomCategory: 'Executive Suite', roomNumber: '301', floor: 3, housekeepingStatus: 'clean' },
  // Incomplete room inventory
  { sourceRef: 'IMP-RM-005', propertyCode: 'VLR-MAA-MRN', roomCategory: 'Unknown Wing', roomNumber: '', floor: -1 },
];

const MESSY_GUEST_STAY_ROWS = [
  {
    sourceRef: 'IMP-STY-001',
    propertyCode: 'VLR-COK-BCK',
    roomCategory: 'Courtyard Deluxe',
    checkInDate: '2026-10-10',
    checkOutDate: '2026-10-13',
    currency: 'INR',
    rateAmount: 17000,
    guestEmail: 'rohan.menon@demo.velora.test',
    guestName: 'Rohan Menon',
    adultsCount: 2,
    status: 'CHECKED_OUT',
  },
  {
    sourceRef: 'IMP-STY-002',
    propertyCode: 'VLR-HYD-DEC',
    roomCategory: 'Exec Suite',
    checkInDate: '2026-10-15',
    checkOutDate: '2026-10-18',
    currency: 'USD',
    rateAmount: 380,
    guestEmail: 'claire.dubois@demo.velora.test',
    guestName: 'Claire Dubois',
    adultsCount: 1,
    status: 'CHECKED_OUT',
  },
  // Invalid stay > 30 nights (quarantined)
  {
    sourceRef: 'IMP-STY-003',
    propertyCode: 'VLR-PNQ-PAV',
    roomCategory: 'Deluxe Room',
    checkInDate: '2026-10-01',
    checkOutDate: '2026-11-15',
    currency: 'INR',
    rateAmount: 12500,
    guestEmail: 'long.stay@demo.velora.test',
    adultsCount: 1,
  },
];

const MESSY_GUEST_REVIEW_ROWS = [
  {
    sourceRef: 'IMP-REV-001',
    propertyCode: 'VLR-BOM-MAR',
    guestEmail: 'arjun.kapoor@demo.velora.test',
    bookingRef: 'VLR-SEED-001',
    overallRating: 5,
    title: 'Sunset over Marine Drive',
    comment: 'Impeccable Art Deco restoration and deeply attentive concierge service.',
  },
  {
    sourceRef: 'IMP-REV-002',
    propertyCode: 'VLR-GOI-PLM',
    guestEmail: 'elena.vance@demo.velora.test',
    bookingRef: 'VLR-SEED-002',
    overallRating: 5,
    title: 'Botanical tranquility',
    comment: 'Laterite courtyards and morning yoga felt effortlessly restorative.',
  },
  // Invalid rating > 5 (quarantined)
  {
    sourceRef: 'IMP-REV-003',
    propertyCode: 'VLR-DEL-CTR',
    guestEmail: 'invalid.review@demo.velora.test',
    overallRating: 9,
    title: 'Bad rating scale',
    comment: 'Imported with invalid 10-point scale.',
  },
];

module.exports = {
  MESSY_BOOKING_ROWS,
  MESSY_ROOM_INVENTORY_ROWS,
  MESSY_GUEST_STAY_ROWS,
  MESSY_GUEST_REVIEW_ROWS,
};
