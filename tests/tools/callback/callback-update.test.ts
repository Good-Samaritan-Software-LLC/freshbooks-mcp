/**
 * Tests for callback_update tool
 *
 * callback_update bypasses the SDK and PUTs to the raw events API directly via
 * executeRawWithRetry (see src/tools/callback/raw-callback.ts for why).
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { callbackUpdateTool } from '../../../src/tools/callback/callback-update.js';
import { createMockClientWrapper } from '../../mocks/client.js';
import {
  mockCallbackSingleRawResponse,
  mockCallbackNotFoundError,
} from '../../mocks/responses/callback.js';
import {
  mockUnauthorizedError,
  mockRateLimitError,
  mockServerError,
  mockNetworkTimeoutError,
  mockInvalidAccountError,
  mockForbiddenError,
} from '../../mocks/errors/freshbooks-errors.js';

describe('callback_update tool', () => {
  let mockClient: ReturnType<typeof createMockClientWrapper>;

  beforeEach(() => {
    mockClient = createMockClientWrapper();
    vi.clearAllMocks();
  });

  describe('successful operations', () => {
    it('should update callback event', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({
          callbackid: 12345,
          event: 'payment.create',
        })
      );

      const result = await callbackUpdateTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 12345,
          event: 'payment.create',
        },
        mockClient as any
      );

      expect(result.id).toBe(12345);
      expect(result.event).toBe('payment.create');
    });

    it('should send only the provided fields to the raw events API', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({
          callbackid: 12345,
          event: 'payment.create',
        })
      );

      await callbackUpdateTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 12345,
          event: 'payment.create',
        },
        mockClient as any
      );

      const [method, path, body, operation] = mockClient.executeRawWithRetry.mock.calls[0];
      expect(method).toBe('PUT');
      expect(path).toBe('/events/account/ABC123/events/callbacks/12345');
      expect(body).toEqual({ callback: { event: 'payment.create' } });
      expect(operation).toBe('callback_update');
    });

    it('should update callback URI', async () => {
      const newUri = 'https://newapp.com/webhooks';
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({
          callbackid: 12345,
          uri: newUri,
          verified: false, // URI change resets verification
        })
      );

      const result = await callbackUpdateTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 12345,
          uri: newUri,
        },
        mockClient as any
      );

      expect(result.uri).toBe(newUri);
      expect(result.verified).toBe(false);

      const [, , body] = mockClient.executeRawWithRetry.mock.calls[0];
      expect(body).toEqual({ callback: { uri: newUri } });
    });

    it('should update both event and URI', async () => {
      const newUri = 'https://updated.com/webhooks';
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({
          callbackid: 12345,
          event: 'invoice.update',
          uri: newUri,
        })
      );

      const result = await callbackUpdateTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 12345,
          event: 'invoice.update',
          uri: newUri,
        },
        mockClient as any
      );

      expect(result.event).toBe('invoice.update');
      expect(result.uri).toBe(newUri);

      const [, , body] = mockClient.executeRawWithRetry.mock.calls[0];
      expect(body).toEqual({ callback: { event: 'invoice.update', uri: newUri } });
    });

    it('should update event without affecting URI', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({
          callbackid: 12345,
          event: 'client.create',
          uri: 'https://example.com/webhooks', // Original URI
          verified: true, // Event change doesn't reset verification
        })
      );

      const result = await callbackUpdateTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 12345,
          event: 'client.create',
        },
        mockClient as any
      );

      expect(result.event).toBe('client.create');
      expect(result.verified).toBe(true);
    });

    it('should preserve other fields when updating', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({
          callbackid: 12345,
          event: 'payment.update',
          created_at: '2024-01-01 00:00:00',
        })
      );

      const result = await callbackUpdateTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 12345,
          event: 'payment.update',
        },
        mockClient as any
      );

      expect(result.createdAt).toBe('2024-01-01T00:00:00.000Z');
      expect(result.updatedAt).toBeDefined();
    });
  });

  describe('validation errors', () => {
    it('should reject non-HTTPS URIs', async () => {
      await expect(
        callbackUpdateTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
            uri: 'http://example.com/webhooks', // HTTP instead of HTTPS
          },
          mockClient as any
        )
      ).rejects.toThrow();

      expect(mockClient.executeRawWithRetry).not.toHaveBeenCalled();
    });

    it('should reject invalid URI format', async () => {
      await expect(
        callbackUpdateTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
            uri: 'not-a-valid-url',
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should reject empty event string', async () => {
      await expect(
        callbackUpdateTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
            event: '',
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should require accountId', async () => {
      await expect(
        callbackUpdateTool.execute(
          {
            callbackId: 12345,
            event: 'invoice.create',
          } as any,
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should require callbackId', async () => {
      await expect(
        callbackUpdateTool.execute(
          {
            accountId: 'ABC123',
            event: 'invoice.create',
          } as any,
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should require at least one update field', async () => {
      await expect(
        callbackUpdateTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
          },
          mockClient as any
        )
      ).rejects.toThrow('At least one of event or uri must be provided');

      expect(mockClient.executeRawWithRetry).not.toHaveBeenCalled();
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
        callbackUpdateTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 99999,
            event: 'invoice.create',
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
        callbackUpdateTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
            event: 'invoice.create',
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
        callbackUpdateTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
            event: 'invoice.create',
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
        callbackUpdateTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
            event: 'invoice.create',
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
        callbackUpdateTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
            event: 'invoice.create',
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should handle network timeout', async () => {
      mockClient.executeRawWithRetry.mockRejectedValueOnce(mockNetworkTimeoutError());

      await expect(
        callbackUpdateTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
            event: 'invoice.create',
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
        callbackUpdateTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
            event: 'invoice.create',
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });
  });

  describe('edge cases', () => {
    it('should handle updating to complex event names', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({
          callbackid: 12345,
          event: 'expense_category.update',
        })
      );

      const result = await callbackUpdateTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 12345,
          event: 'expense_category.update',
        },
        mockClient as any
      );

      expect(result.event).toBe('expense_category.update');
    });

    it('should handle URIs with query parameters', async () => {
      const uri = 'https://example.com/webhooks?token=xyz789';
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({ callbackid: 12345, uri })
      );

      const result = await callbackUpdateTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 12345,
          uri,
        },
        mockClient as any
      );

      expect(result.uri).toBe(uri);
    });

    it('should handle URIs with port numbers', async () => {
      const uri = 'https://example.com:9443/webhooks';
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({ callbackid: 12345, uri })
      );

      const result = await callbackUpdateTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 12345,
          uri,
        },
        mockClient as any
      );

      expect(result.uri).toBe(uri);
    });

    it('should handle very large callback IDs', async () => {
      const largeId = 999999999;
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({
          callbackid: largeId,
          event: 'invoice.create',
        })
      );

      const result = await callbackUpdateTool.execute(
        {
          accountId: 'ABC123',
          callbackId: largeId,
          event: 'invoice.create',
        },
        mockClient as any
      );

      expect(result.id).toBe(largeId);
    });
  });
});
