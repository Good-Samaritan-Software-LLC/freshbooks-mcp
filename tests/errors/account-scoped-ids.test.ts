/**
 * Account-scoped ID errors.
 *
 * Regression cover for a real customer report: a user belonging to two
 * businesses had reads working correctly against business A while every write
 * failed with a bare "Invalid value '373234' for field 'staffid'." The staff ID
 * was valid — just for business B. FreshBooks doesn't say that, and we passed
 * the message straight through, so there was nothing actionable to debug.
 */

import { describe, it, expect } from 'vitest';
import {
  ErrorMapper,
  extractFieldFromMessage,
  getAccountScopedIdSuggestion,
} from '../../src/errors/error-mapper.js';

describe('extractFieldFromMessage', () => {
  it('recovers the field from the exact message FreshBooks sent', () => {
    expect(extractFieldFromMessage("Invalid value '373234' for field 'staffid'.")).toBe('staffid');
  });

  it('handles double quotes and mixed case', () => {
    expect(extractFieldFromMessage('Invalid value "12" for field "ClientId"')).toBe('clientid');
  });

  it('handles an unquoted field name', () => {
    expect(extractFieldFromMessage('Invalid value 9 for field projectid')).toBe('projectid');
  });

  it('returns undefined when no field is named', () => {
    expect(extractFieldFromMessage('Something went wrong')).toBeUndefined();
    expect(extractFieldFromMessage('')).toBeUndefined();
    expect(extractFieldFromMessage(undefined)).toBeUndefined();
  });
});

describe('getAccountScopedIdSuggestion', () => {
  it('explains the wrong-business case for staffid and says how to find the right one', () => {
    const suggestion = getAccountScopedIdSuggestion('staffid');
    expect(suggestion).toBeDefined();
    expect(suggestion).toContain('per-business');
    expect(suggestion).toContain('user_me');
    // Names the exact field, so the caller doesn't have to guess between the
    // per-account user id and the global identity id.
    expect(suggestion).toContain('roles[].userId');
    expect(suggestion).toContain('not interchangeable');
  });

  it('points each field at the tool that lists it', () => {
    expect(getAccountScopedIdSuggestion('clientid')).toContain('client_list');
    expect(getAccountScopedIdSuggestion('projectid')).toContain('project_list');
    expect(getAccountScopedIdSuggestion('categoryid')).toContain('expensecategory_list');
    expect(getAccountScopedIdSuggestion('vendorid')).toContain('billvendor_list');
  });

  it('is case-insensitive', () => {
    expect(getAccountScopedIdSuggestion('StaffId')).toBe(getAccountScopedIdSuggestion('staffid'));
  });

  it('stays out of the way for fields it knows nothing about', () => {
    expect(getAccountScopedIdSuggestion('amount')).toBeUndefined();
    expect(getAccountScopedIdSuggestion(undefined)).toBeUndefined();
  });
});

describe('ErrorMapper.mapFreshBooksError', () => {
  it('attaches the actionable suggestion for the reported staffid failure', () => {
    const mapped = ErrorMapper.mapFreshBooksError({
      error: {
        // No `code` and no `field` — exactly how this arrived, which is why it
        // previously fell through to "Unexpected error".
        message: "Invalid value '373234' for field 'staffid'.",
      },
    } as never);

    const data = mapped.data as { suggestion?: string; freshbooksError?: { field?: string } };
    expect(data.freshbooksError?.field).toBe('staffid');
    expect(data.suggestion).toContain('per-business');
    expect(data.suggestion).not.toContain('Please try again');
  });

  it('prefers the structured field when FreshBooks provides one', () => {
    const mapped = ErrorMapper.mapFreshBooksError({
      error: { field: 'clientid', message: 'Invalid value for field staffid' },
    } as never);

    const data = mapped.data as { freshbooksError?: { field?: string }; suggestion?: string };
    expect(data.freshbooksError?.field).toBe('clientid');
    expect(data.suggestion).toContain('client_list');
  });

  it('leaves unrelated errors with their original suggestion', () => {
    const mapped = ErrorMapper.mapFreshBooksError({
      error: { message: 'Something unrelated happened' },
    } as never);

    const data = mapped.data as { suggestion?: string };
    expect(data.suggestion).toContain('Please try again');
  });
});
