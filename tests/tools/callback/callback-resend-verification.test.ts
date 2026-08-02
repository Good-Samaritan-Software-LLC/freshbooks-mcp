/**
 * Tests for callback_resend_verification tool
 *
 * callback_resend_verification bypasses the SDK and PUTs to the raw events API
 * directly via executeRawWithRetry (see src/tools/callback/raw-callback.ts).
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { callbackResendVerificationTool } from '../../../src/tools/callback/callback-resend-verification.js';
import { createMockClientWrapper } from '../../mocks/client.js';
import {
  mockCallbackSingleRawResponse,
  mockCallbackNotFoundError,
  mockCallbackAlreadyVerifiedError,
  mockCallbackUnreachableEndpointError,
} from '../../mocks/responses/callback.js';
import {
  mockUnauthorizedError,
  mockRateLimitError,
  mockServerError,
  mockNetworkTimeoutError,
  mockInvalidAccountError,
  mockForbiddenError,
  mockBadRequestError,
} from '../../mocks/errors/freshbooks-errors.js';

describe('callback_resend_verification tool', () => {
  let mockClient: ReturnType<typeof createMockClientWrapper>;

  beforeEach(() => {
    mockClient = createMockClientWrapper();
    vi.clearAllMocks();
  });

  describe('successful operations', () => {
    it('should resend verification successfully', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({ callbackid: 12345, verified: false })
      );

      const result = await callbackResendVerificationTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 12345,
        },
        mockClient as any
      );

      expect(result.id).toBe(12345);
      expect(result.verified).toBe(false);
    });

    it('should send the resend flag to the raw events API', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({ callbackid: 12345, verified: false })
      );

      await callbackResendVerificationTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 12345,
        },
        mockClient as any
      );

      const [method, path, body, operation] = mockClient.executeRawWithRetry.mock.calls[0];
      expect(method).toBe('PUT');
      expect(path).toBe('/events/account/ABC123/events/callbacks/12345');
      expect(body).toEqual({ callback: { resend: true } });
      expect(operation).toBe('callback_resend_verification');
    });

    it('should return unverified callback after resend', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({ callbackid: 67890, verified: false })
      );

      const result = await callbackResendVerificationTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 67890,
        },
        mockClient as any
      );

      expect(result).toHaveProperty('id');
      expect(result).toHaveProperty('verified');
      expect(result).toHaveProperty('event');
      expect(result).toHaveProperty('uri');
      expect(result.verified).toBe(false);
    });

    it('should handle resend for different callback IDs', async () => {
      const callbackIds = [12345, 67890, 11111, 99999];

      for (const callbackId of callbackIds) {
        mockClient.executeRawWithRetry.mockResolvedValue(
          mockCallbackSingleRawResponse({ callbackid: callbackId, verified: false })
        );

        const result = await callbackResendVerificationTool.execute(
          {
            accountId: 'ABC123',
            callbackId,
          },
          mockClient as any
        );

        expect(result.id).toBe(callbackId);
        expect(result.verified).toBe(false);
      }
    });

    it('should update callback timestamp after resend', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({
          callbackid: 12345,
          verified: false,
          updated_at: '2024-02-01 08:15:00',
        })
      );

      const result = await callbackResendVerificationTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 12345,
        },
        mockClient as any
      );

      expect(result.updatedAt).toBe('2024-02-01T08:15:00.000Z');
    });

    it('should handle resend across different accounts', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({ callbackid: 12345, verified: false })
      );

      const result1 = await callbackResendVerificationTool.execute(
        {
          accountId: 'ACCOUNT1',
          callbackId: 12345,
        },
        mockClient as any
      );

      expect(result1.id).toBe(12345);

      const result2 = await callbackResendVerificationTool.execute(
        {
          accountId: 'ACCOUNT2',
          callbackId: 12345,
        },
        mockClient as any
      );

      expect(result2.id).toBe(12345);

      const paths = mockClient.executeRawWithRetry.mock.calls.map((call) => call[1]);
      expect(paths).toEqual([
        '/events/account/ACCOUNT1/events/callbacks/12345',
        '/events/account/ACCOUNT2/events/callbacks/12345',
      ]);
    });
  });

  describe('error handling', () => {
    it('should handle callback not found error', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: false,
        status: 404,
        error: mockCallbackNotFoundError(99999).error,
      });

      await expect(
        callbackResendVerificationTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 99999,
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should handle already verified callback error', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: false,
        status: 400,
        error: mockCallbackAlreadyVerifiedError(12345).error,
      });

      await expect(
        callbackResendVerificationTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should handle unreachable endpoint error', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: false,
        status: 400,
        error: mockCallbackUnreachableEndpointError('https://example.com/webhooks').error,
      });

      await expect(
        callbackResendVerificationTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
          },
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
        callbackResendVerificationTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should handle forbidden error', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: false,
        status: 403,
        error: mockForbiddenError('callback').error,
      });

      await expect(
        callbackResendVerificationTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
          },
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
        callbackResendVerificationTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
          },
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
        callbackResendVerificationTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should handle network timeout', async () => {
      mockClient.executeRawWithRetry.mockRejectedValueOnce(mockNetworkTimeoutError());

      await expect(
        callbackResendVerificationTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should handle invalid account error', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: false,
        status: 403,
        error: mockInvalidAccountError('ABC123').error,
      });

      await expect(
        callbackResendVerificationTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should handle endpoint temporarily unavailable error', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: false,
        status: 400,
        error: mockBadRequestError('Endpoint temporarily unavailable').error,
      });

      await expect(
        callbackResendVerificationTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });
  });

  describe('input validation', () => {
    it('should require accountId', async () => {
      await expect(
        callbackResendVerificationTool.execute(
          {
            callbackId: 12345,
          } as any,
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should require callbackId', async () => {
      await expect(
        callbackResendVerificationTool.execute(
          {
            accountId: 'ABC123',
          } as any,
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should require numeric callbackId', async () => {
      await expect(
        callbackResendVerificationTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 'not-a-number' as any,
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should reject negative callbackId', async () => {
      await expect(
        callbackResendVerificationTool.execute(
          {
            accountId: 'ABC123',
            callbackId: -1,
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });
  });

  describe('edge cases', () => {
    it('should handle very large callback IDs', async () => {
      const largeId = 999999999;
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({ callbackid: largeId, verified: false })
      );

      const result = await callbackResendVerificationTool.execute(
        {
          accountId: 'ABC123',
          callbackId: largeId,
        },
        mockClient as any
      );

      expect(result.id).toBe(largeId);
    });

    it('should handle minimum callback ID', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({ callbackid: 1, verified: false })
      );

      const result = await callbackResendVerificationTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 1,
        },
        mockClient as any
      );

      expect(result.id).toBe(1);
    });

    it('should handle multiple consecutive resend requests', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({ callbackid: 12345, verified: false })
      );

      // First resend
      const result1 = await callbackResendVerificationTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 12345,
        },
        mockClient as any
      );

      expect(result1.verified).toBe(false);

      // Second resend
      const result2 = await callbackResendVerificationTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 12345,
        },
        mockClient as any
      );

      expect(result2.verified).toBe(false);
    });

    it('should handle resend for callbacks with various event types', async () => {
      const eventTypes = [
        'invoice.create',
        'payment.update',
        'time_entry.delete',
        'client.create',
        'expense_category.update',
      ];

      for (const event of eventTypes) {
        mockClient.executeRawWithRetry.mockResolvedValue(
          mockCallbackSingleRawResponse({ callbackid: 12345, event, verified: false })
        );

        const result = await callbackResendVerificationTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
          },
          mockClient as any
        );

        expect(result.event).toBe(event);
      }
    });

    it('should preserve callback URI and event after resend', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({
          callbackid: 12345,
          uri: 'https://example.com/webhooks',
          event: 'invoice.create',
          verified: false,
        })
      );

      const result = await callbackResendVerificationTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 12345,
        },
        mockClient as any
      );

      expect(result.uri).toBe('https://example.com/webhooks');
      expect(result.event).toBe('invoice.create');
    });
  });
});
