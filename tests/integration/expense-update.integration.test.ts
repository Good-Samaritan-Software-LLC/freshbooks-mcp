/**
 * Integration test for expense_update with real FreshBooks API
 *
 * SETUP:
 * 1. Copy .env.example to .env.local
 * 2. Fill in your real FreshBooks credentials:
 *    - FRESHBOOKS_CLIENT_ID
 *    - FRESHBOOKS_CLIENT_SECRET
 *    - FRESHBOOKS_ACCESS_TOKEN (get from OAuth flow or existing session)
 *    - FRESHBOOKS_REFRESH_TOKEN
 *    - FRESHBOOKS_ACCOUNT_ID (your account ID, e.g., "ABC123")
 *
 * 3. Set a real expense ID below for testing
 *
 * RUN:
 *   npx vitest run tests/integration/expense-update.integration.test.ts
 *
 * DEBUG:
 *   npx vitest run tests/integration/expense-update.integration.test.ts --reporter=verbose
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { Client } from '@freshbooks/api';

// ============================================================================
// CONFIGURATION - Set these values for your test
// ============================================================================
const TEST_CONFIG = {
  // Your FreshBooks account ID (get from user_me response or auth_status)
  accountId: process.env.FRESHBOOKS_ACCOUNT_ID || 'REPLACE_ME',

  // A real expense ID in your account to test updates on
  // Create a test expense first if needed
  expenseId: process.env.TEST_EXPENSE_ID || 'REPLACE_ME',

  // OAuth credentials
  clientId: process.env.FRESHBOOKS_CLIENT_ID || 'REPLACE_ME',
  clientSecret: process.env.FRESHBOOKS_CLIENT_SECRET || 'REPLACE_ME',
  accessToken: process.env.FRESHBOOKS_ACCESS_TOKEN || 'REPLACE_ME',
};

// Skip all tests if credentials not configured
const hasCredentials =
  TEST_CONFIG.accessToken !== 'REPLACE_ME' &&
  TEST_CONFIG.accountId !== 'REPLACE_ME' &&
  TEST_CONFIG.clientId !== 'REPLACE_ME';

describe.skipIf(!hasCredentials)('expense_update integration tests', () => {
  let fbClient: Client;

  beforeAll(() => {
    console.log('\n=== Integration Test Configuration ===');
    console.log('Account ID:', TEST_CONFIG.accountId);
    console.log('Expense ID:', TEST_CONFIG.expenseId);
    console.log('Has Access Token:', !!TEST_CONFIG.accessToken && TEST_CONFIG.accessToken !== 'REPLACE_ME');
    console.log('=====================================\n');

    // Create FreshBooks client directly (bypassing our wrapper for debugging)
    fbClient = new Client(TEST_CONFIG.clientId, {
      accessToken: TEST_CONFIG.accessToken,
    });
  });

  it('should fetch a single expense (diagnose API response structure)', async () => {
    console.log('\n--- Fetching single expense ---');

    const response = await fbClient.expenses.single(
      TEST_CONFIG.accountId,
      TEST_CONFIG.expenseId
    );

    console.log('Response OK:', response.ok);
    console.log('Response error:', response.error);
    console.log('Response data type:', typeof response.data);
    console.log('Response data keys:', response.data ? Object.keys(response.data) : 'N/A');

    if (response.data) {
      console.log('\n--- Full expense object ---');
      console.log(JSON.stringify(response.data, null, 2));
    }

    expect(response.ok).toBe(true);
    expect(response.data).toBeDefined();
  });

  it('should identify which fields cause the hang (incremental test)', async () => {
    console.log('\n--- Fetching expense for field analysis ---');

    const singleResponse = await fbClient.expenses.single(
      TEST_CONFIG.accountId,
      TEST_CONFIG.expenseId
    );

    if (!singleResponse.ok || !singleResponse.data) {
      throw new Error(`Failed to fetch expense: ${singleResponse.error}`);
    }

    const existing = singleResponse.data as Record<string, unknown>;
    console.log('\n--- All fields in expense response ---');
    for (const [key, value] of Object.entries(existing)) {
      const valueType = typeof value;
      const valuePreview = valueType === 'object'
        ? JSON.stringify(value).substring(0, 100)
        : String(value).substring(0, 50);
      console.log(`  ${key}: (${valueType}) ${valuePreview}`);
    }

    // Test with ONLY the minimal required fields
    console.log('\n--- Testing update with minimal fields ---');
    const minimalUpdate = {
      date: existing.date,
      amount: existing.amount,
    };
    console.log('Minimal update payload:', JSON.stringify(minimalUpdate, null, 2));

    const updateResponse = await fbClient.expenses.update(
      minimalUpdate as any,
      TEST_CONFIG.accountId,
      TEST_CONFIG.expenseId
    );

    console.log('Update response OK:', updateResponse.ok);
    console.log('Update response error:', updateResponse.error);

    expect(updateResponse.ok).toBe(true);
  }, 60000); // 60 second timeout

  it('should update expense with explicit field list (our fix)', async () => {
    console.log('\n--- Testing our fixed update approach ---');

    // Step 1: Fetch existing expense
    const singleResponse = await fbClient.expenses.single(
      TEST_CONFIG.accountId,
      TEST_CONFIG.expenseId
    );

    if (!singleResponse.ok || !singleResponse.data) {
      throw new Error(`Failed to fetch expense: ${singleResponse.error}`);
    }

    const existing = singleResponse.data as Record<string, unknown>;

    // Step 2: Build update with ONLY updatable fields (our fix)
    const expense: Record<string, unknown> = {
      categoryId: existing.categoryId,
      staffId: existing.staffId,
      date: existing.date,
      amount: existing.amount,
      vendor: existing.vendor,
      notes: existing.notes,
      clientId: existing.clientId,
      projectId: existing.projectId,
      markupPercent: existing.markupPercent,
      taxName1: existing.taxName1,
      taxPercent1: existing.taxPercent1,
      taxName2: existing.taxName2,
      taxPercent2: existing.taxPercent2,
      visState: existing.visState,
    };

    // Step 3: Make a small change to test
    expense.notes = `Integration test - ${new Date().toISOString()}`;

    console.log('Update payload:', JSON.stringify(expense, null, 2));

    // Step 4: Call update
    const updateResponse = await fbClient.expenses.update(
      expense as any,
      TEST_CONFIG.accountId,
      TEST_CONFIG.expenseId
    );

    console.log('Update response OK:', updateResponse.ok);
    console.log('Update response error:', updateResponse.error);
    if (updateResponse.data) {
      console.log('Updated expense notes:', (updateResponse.data as any).notes);
    }

    expect(updateResponse.ok).toBe(true);
  }, 60000); // 60 second timeout

  it('should update ONLY categoryId (the original bug scenario)', async () => {
    console.log('\n--- Testing categoryId-only update ---');

    // Step 1: Fetch existing expense
    const singleResponse = await fbClient.expenses.single(
      TEST_CONFIG.accountId,
      TEST_CONFIG.expenseId
    );

    if (!singleResponse.ok || !singleResponse.data) {
      throw new Error(`Failed to fetch expense: ${singleResponse.error}`);
    }

    const existing = singleResponse.data as Record<string, unknown>;
    console.log('Current categoryId:', existing.categoryId);

    // Step 2: Build update with explicit fields, changing only categoryId
    const expense: Record<string, unknown> = {
      categoryId: existing.categoryId, // Keep same category for now (change this to test)
      staffId: existing.staffId,
      date: existing.date,
      amount: existing.amount,
      vendor: existing.vendor,
      notes: existing.notes,
      clientId: existing.clientId,
      projectId: existing.projectId,
      markupPercent: existing.markupPercent,
      taxName1: existing.taxName1,
      taxPercent1: existing.taxPercent1,
      taxName2: existing.taxName2,
      taxPercent2: existing.taxPercent2,
      visState: existing.visState,
    };

    console.log('Update payload:', JSON.stringify(expense, null, 2));

    const updateResponse = await fbClient.expenses.update(
      expense as any,
      TEST_CONFIG.accountId,
      TEST_CONFIG.expenseId
    );

    console.log('Update response OK:', updateResponse.ok);
    console.log('Update response error:', updateResponse.error);

    expect(updateResponse.ok).toBe(true);
  }, 60000); // 60 second timeout

  it('DEBUG: test what happens with full object spread', async () => {
    console.log('\n--- DEBUG: Testing full object spread (may timeout) ---');

    const singleResponse = await fbClient.expenses.single(
      TEST_CONFIG.accountId,
      TEST_CONFIG.expenseId
    );

    if (!singleResponse.ok || !singleResponse.data) {
      throw new Error(`Failed to fetch expense: ${singleResponse.error}`);
    }

    // THIS IS THE PROBLEMATIC PATTERN - spreading the entire object
    const expense = { ...(singleResponse.data as Record<string, unknown>) };

    console.log('Full spread payload keys:', Object.keys(expense));
    console.log('WARNING: This may timeout if the issue is with extra fields');

    // Add a timeout wrapper to fail fast
    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => reject(new Error('Update timed out after 30 seconds')), 30000);
    });

    const updatePromise = fbClient.expenses.update(
      expense as any,
      TEST_CONFIG.accountId,
      TEST_CONFIG.expenseId
    );

    try {
      const updateResponse = await Promise.race([updatePromise, timeoutPromise]) as any;
      console.log('Update response OK:', updateResponse.ok);
      console.log('Update response error:', updateResponse.error);
      expect(updateResponse.ok).toBe(true);
    } catch (error) {
      console.log('CAUGHT ERROR:', error);
      // If this times out, it confirms the issue is with extra fields
      throw error;
    }
  }, 60000);
});

// Standalone test to just see what the expense object looks like
describe.skipIf(!hasCredentials)('expense structure inspection', () => {
  it('should print the full expense structure', async () => {
    const fbClient = new Client(TEST_CONFIG.clientId, {
      accessToken: TEST_CONFIG.accessToken,
    });

    const response = await fbClient.expenses.single(
      TEST_CONFIG.accountId,
      TEST_CONFIG.expenseId
    );

    console.log('\n========== FULL EXPENSE STRUCTURE ==========');
    console.log(JSON.stringify(response, null, 2));
    console.log('=============================================\n');

    expect(response.ok).toBe(true);
  });
});
