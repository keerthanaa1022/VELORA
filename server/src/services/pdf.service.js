const PDFDocument = require('pdfkit');
const { toMoneyString, subMoney } = require('../utils/money');

function generateBookingInvoicePdf(booking) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 48 });
      const chunks = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // Header
      doc.fillColor('#183D35').fontSize(22).text('VELORA HOTELS & RESORTS');
      doc.fillColor('#78917B').fontSize(10).text('Where Every Stay Becomes a Story.');
      doc.moveDown(0.5);
      doc.fillColor('#35423B').fontSize(14).text('TAX INVOICE & PAYMENT RECEIPT', { align: 'right' });
      doc.fontSize(10).text(`Booking Ref: ${booking.bookingReference}`, { align: 'right' });
      doc.text(`Issued: ${new Date().toISOString().slice(0, 10)}`, { align: 'right' });
      doc.moveDown();

      doc.moveTo(48, doc.y).lineTo(547, doc.y).strokeColor('#D8DCCB').stroke();
      doc.moveDown();

      // Property & Guest info
      doc.fillColor('#183D35').fontSize(11).text(booking.property.name);
      doc.fillColor('#35423B').fontSize(9.5).text(`${booking.property.address}, ${booking.property.city}, ${booking.property.state}`);
      doc.text(`Phone: ${booking.property.phone} | Email: ${booking.property.email}`);
      doc.moveDown(0.8);

      doc.fillColor('#183D35').fontSize(11).text('Guest Details');
      doc.fillColor('#35423B').fontSize(9.5).text(`Name: ${booking.guest.firstName} ${booking.guest.lastName}`);
      doc.text(`Email: ${booking.guest.email}`);
      doc.text(
        `Stay: ${new Date(booking.checkInDate).toISOString().slice(0, 10)} (Check-in 2:00 PM) to ${new Date(
          booking.checkOutDate
        )
          .toISOString()
          .slice(0, 10)} (Checkout 11:00 AM) · ${booking.nights} night(s)`
      );
      doc.text(`Guests: ${booking.adultsCount} Adult(s), ${booking.childrenCount} Child(ren), ${booking.infantsCount} Infant(s)`);
      doc.moveDown();

      // Rooms table
      doc.fillColor('#183D35').fontSize(11).text('Accommodation Breakdown');
      doc.moveDown(0.3);
      for (const br of booking.bookingRooms || []) {
        const roomLabel = br.room?.roomNumber ? `Room ${br.room.roomNumber}` : 'Pending Allocation';
        doc
          .fillColor('#35423B')
          .fontSize(9.5)
          .text(
            `${br.roomType?.displayName || 'Room'} (${br.ratePlan?.name || 'Standard'}) · ${roomLabel}`,
            { continued: true }
          )
          .text(`${booking.currency} ${toMoneyString(br.totalRoomPrice)}`, { align: 'right' });
      }
      doc.moveDown();

      // Financials
      doc.moveTo(48, doc.y).lineTo(547, doc.y).strokeColor('#D8DCCB').stroke();
      doc.moveDown(0.5);
      const line = (label, amount, bold = false) => {
        doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(10).fillColor('#35423B');
        doc.text(label, { continued: true }).text(`${booking.currency} ${toMoneyString(amount)}`, { align: 'right' });
      };

      line('Room Subtotal', booking.roomSubtotal);
      if (Number(booking.extraGuestCharges) > 0) line('Extra Guest / Bed Charges', booking.extraGuestCharges);
      if (Number(booking.couponDiscount) > 0) line('Coupon Discount', `-${toMoneyString(booking.couponDiscount)}`);
      if (Number(booking.loyaltyDiscount) > 0) line('VELORA Rewards Redemption', `-${toMoneyString(booking.loyaltyDiscount)}`);
      line('Applicable GST & Taxes', booking.taxAmount);
      if (Number(booking.feesAmount) > 0) line('Service & Municipal Fees', booking.feesAmount);
      doc.moveDown(0.3);
      line('Total Payable Amount', booking.totalAmount, true);
      line('Total Paid', booking.paidAmount, true);
      const balance = subMoney(booking.totalAmount, booking.paidAmount);
      line('Balance Due at Property', balance.lt(0) ? 0 : balance, true);

      if (booking.payments && booking.payments.length > 0) {
        doc.moveDown();
        doc.font('Helvetica-Bold').fillColor('#183D35').fontSize(11).text('Payment Transactions');
        doc.font('Helvetica').fontSize(9).fillColor('#35423B');
        for (const p of booking.payments) {
          doc.text(
            `${p.createdAt.toISOString().slice(0, 10)} · ${p.gateway} (${p.method || p.paymentType}) · ${p.status} · ${p.currency} ${toMoneyString(
              p.amount
            )}`
          );
        }
      }

      doc.moveDown(2);
      doc.fontSize(8.5).fillColor('#78917B').text('VELORA Hotels & Resorts · Corporate Headquarters: Mumbai, Maharashtra, India', { align: 'center' });
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

module.exports = {
  generateBookingInvoicePdf,
};
