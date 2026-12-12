import fs from 'fs';
import path from 'path';
import { test, expect } from '@playwright/test';

const MAILBOX_PATH = path.resolve(process.cwd(), '../server/.dev-mailbox.json');

function getLatestOtpFromDevMailbox(email) {
  const raw = fs.readFileSync(MAILBOX_PATH, 'utf8');
  const entries = JSON.parse(raw);
  const matching = entries.filter((e) => e.to.toLowerCase() === email.toLowerCase());
  const last = matching[matching.length - 1];
  return last?.meta?.code;
}

function futureDate(days) {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

test.describe('VELORA End-to-End Guest & Staff Workflows', () => {
  test('1. Guest registers, verifies OTP, browses 14 properties, books & pays via Sandbox, views booking, updates profile & cancels', async ({
    page,
  }) => {
    const email = `pw.guest.${Date.now()}@velora.test`;

    // Register
    await page.goto('/register');
    await page.fill('#reg-first', 'Diya');
    await page.fill('#reg-last', 'Sen');
    await page.fill('#reg-email', email);
    await page.fill('#reg-phone', '+91-98765-43210');
    await page.fill('#reg-pass', 'VeloraE2E!2026');
    await page.click('button[type="submit"]');

    await expect(page.locator('#reg-otp')).toBeVisible();
    const otp = getLatestOtpFromDevMailbox(email);
    expect(otp).toMatch(/^\d{6}$/);

    await page.fill('#reg-otp', otp);
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/\/account/);

    // Update guest profile name
    await page.fill('#prof-last', 'Sen-Chatterjee');
    await page.click('button:has-text("Save Personal Details")');
    await expect(page.getByText('Profile details updated.')).toBeVisible();

    // Browse properties & open VELORA Marine
    await page.goto('/properties');
    await expect(page.getByText('VELORA Marine')).toBeVisible();
    await expect(page.getByText('VELORA Aravalli')).toBeVisible();

    await page.click('a:has-text("VELORA Marine")');
    await expect(page).toHaveURL(/\/properties\/velora-marine-mumbai/);
    await expect(page.getByText('Interactive Availability Calendar')).toBeVisible();

    // Reserve first available rate plan
    await page.locator('button:has-text("Reserve")').first().click();
    await expect(page).toHaveURL(/\/book\/velora-marine-mumbai/);

    await page.fill('#bk-checkin', futureDate(14));
    await page.fill('#bk-checkout', futureDate(16));
    await expect(page.getByText('Total Payable')).toBeVisible();
    await expect(page.locator('button:has-text("Lock 15-Minute Hold")')).toBeEnabled();
    await page.click('button:has-text("Lock 15-Minute Hold")');

    await expect(page.getByText('15-Minute Inventory Hold Active')).toBeVisible();
    await page.click('button:has-text("Authorize & Verify Payment")');

    await expect(page.getByText('Reservation Confirmed')).toBeVisible();

    // View in My Stays & Cancel
    await page.click('a:has-text("View My Reservations")');
    await expect(page).toHaveURL(/\/account\/bookings/);
    await expect(page.getByText('VELORA Marine')).toBeVisible();

    await page.locator('button:has-text("Cancel Booking")').first().click();
    await page.click('button:has-text("Confirm Cancellation")');
    await expect(page.getByText('CANCELLED', { exact: true }).first()).toBeVisible();
  });

  test('2. Staff signs in with mandatory 2FA OTP, views KPIs, manages bookings & rooms', async ({ page }) => {
    await page.goto('/staff/login');
    await page.fill('#staff-email', 'manager.marine@velora.demo');
    await page.fill('#staff-pass', 'VeloraDemo!2026');
    await page.click('button[type="submit"]');

    await expect(page.locator('#staff-otp')).toBeVisible();
    const staffOtp = getLatestOtpFromDevMailbox('manager.marine@velora.demo');
    expect(staffOtp).toMatch(/^\d{6}$/);

    await page.fill('#staff-otp', staffOtp);
    await page.click('button[type="submit"]');

    await expect(page).toHaveURL(/\/admin/);
    await expect(page.getByText('Executive Operations Dashboard')).toBeVisible();
    await expect(page.getByText('Occupancy Rate')).toBeVisible();

    await page.goto('/admin/bookings');
    await expect(page.getByText('Booking Administration & Front Desk')).toBeVisible();
    await expect(page.getByText('VLR-SEED-001')).toBeVisible();
  });
});
