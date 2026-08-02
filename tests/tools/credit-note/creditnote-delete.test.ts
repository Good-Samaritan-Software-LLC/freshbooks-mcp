/**
 * Tests for creditnote_delete tool
 *
 * creditnote_delete bypasses the SDK (whose delete transform crashes on the
 * delete-style PUT response) and issues the vis_state PUT directly via
 * executeRawWithRetry.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { creditnoteDeleteTool } from '../../../src/tools/credit-note/creditnote-delete.js';
import { createMockClientWrapper } from '../../mocks/client.js';
import {
  mockCreditNoteNotFoundError,
  mockCreditNoteAlreadyAppliedError,
} from '../../mocks/responses/credit-note.js';
import {
  mockUnauthorizedError,
  mockRateLimitError,
  mockServerError,
  mockNetworkTimeoutError,
} from '../../mocks/errors/freshbooks-errors.js';

/** Raw response for a successful vis_state delete PUT. */
function rawDeleteResponse() {
  return {
    ok: true,
    status: 200,
    data: { response: { result: {} } },
  };
}

describe('creditnote_delete tool', () => {
  let mockClient: ReturnType<typeof createMockClientWrapper>;

  beforeEach(() => {
    mockClient = createMockClientWrapper();
    vi.clearAllMocks();
  });

  describe('successful operations', () => {
    it('should delete a credit note by ID', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(rawDeleteResponse());

      const result = await creditnoteDeleteTool.execute(
        { accountId: 'ABC123', creditNoteId: 12345 },
        mockClient as any
      );

      expect(result.success).toBe(true);
      expect(result.creditNoteId).toBe(12345);
    });

    it('should return success with the correct credit note ID', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(rawDeleteResponse());

      const result = await creditnoteDeleteTool.execute(
        { accountId: 'XYZ789', creditNoteId: 67890 },
        mockClient as any
      );

      expect(result.success).toBe(true);
      expect(result.creditNoteId).toBe(67890);
    });

    it('should call API with correct parameters', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(rawDeleteResponse());

      await creditnoteDeleteTool.execute(
        { accountId: 'ABC123', creditNoteId: 12345 },
        mockClient as any
      );

      const [method, path, body, operation] = mockClient.executeRawWithRetry.mock.calls[0];
      expect(method).toBe('PUT');
      expect(path).toBe('/accounting/account/ABC123/credit_notes/credit_notes/12345');
      expect(body).toEqual({ credit_note: { vis_state: 1 } });
      expect(operation).toBe('creditnote_delete');
    });
  });

  describe('error handling', () => {
    it('should handle not found error', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: false,
        status: 404,
        error: mockCreditNoteNotFoundError(99999).error,
      });

      await expect(
        creditnoteDeleteTool.execute(
          { accountId: 'ABC123', creditNoteId: 99999 },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should handle unauthorized error', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: false,
        status: 401,
        error: mockUnauthorizedError().error,
      });

      await expect(
        creditnoteDeleteTool.execute(
          { accountId: 'ABC123', creditNoteId: 12345 },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should handle rate limit error', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: false,
        status: 429,
        error: mockRateLimitError(60).error,
      });

      await expect(
        creditnoteDeleteTool.execute(
          { accountId: 'ABC123', creditNoteId: 12345 },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should handle server error', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: false,
        status: 500,
        error: mockServerError().error,
      });

      await expect(
        creditnoteDeleteTool.execute(
          { accountId: 'ABC123', creditNoteId: 12345 },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should throw a default error when no error is provided', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({ ok: false, status: 500 });

      await expect(
        creditnoteDeleteTool.execute(
          { accountId: 'ABC123', creditNoteId: 12345 },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should handle network timeout', async () => {
      mockClient.executeRawWithRetry.mockRejectedValueOnce(mockNetworkTimeoutError());

      await expect(
        creditnoteDeleteTool.execute(
          { accountId: 'ABC123', creditNoteId: 12345 },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should handle already applied credit note error', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: false,
        status: 400,
        error: mockCreditNoteAlreadyAppliedError(12345).error,
      });

      await expect(
        creditnoteDeleteTool.execute(
          { accountId: 'ABC123', creditNoteId: 12345 },
          mockClient as any
        )
      ).rejects.toThrow();
    });
  });

  describe('input validation', () => {
    it('should require accountId', async () => {
      await expect(
        creditnoteDeleteTool.execute({ creditNoteId: 12345 } as any, mockClient as any)
      ).rejects.toThrow();
    });

    it('should require creditNoteId', async () => {
      await expect(
        creditnoteDeleteTool.execute({ accountId: 'ABC123' } as any, mockClient as any)
      ).rejects.toThrow();
    });

    it('should reject non-numeric creditNoteId', async () => {
      await expect(
        creditnoteDeleteTool.execute(
          { accountId: 'ABC123', creditNoteId: 'invalid' } as any,
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should reject empty accountId', async () => {
      await expect(
        creditnoteDeleteTool.execute(
          { accountId: '', creditNoteId: 12345 } as any,
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should reject negative creditNoteId', async () => {
      await expect(
        creditnoteDeleteTool.execute(
          { accountId: 'ABC123', creditNoteId: -1 } as any,
          mockClient as any
        )
      ).rejects.toThrow();
    });
  });
});
