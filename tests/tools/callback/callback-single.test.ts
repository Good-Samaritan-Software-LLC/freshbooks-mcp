/**
 * Tests for callback_single tool
 *
 * callback_single bypasses the SDK and reads the raw events API directly via
 * executeRawWithRetry (see src/tools/callback/raw-callback.ts for why).
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { callbackSingleTool } from '../../../src/tools/callback/callback-single.js';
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

describe('callback_single tool', () => {
  let mockClient: ReturnType<typeof createMockClientWrapper>;

  beforeEach(() => {
    mockClient = createMockClientWrapper();
    vi.clearAllMocks();
  });

  describe('successful operations', () => {
    it('should return a single callback', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({
          callbackid: 12345,
          event: 'invoice.create',
          uri: 'https://example.com/webhooks',
          verified: true,
        })
      );

      const result = await callbackSingleTool.execute(
        { accountId: 'ABC123', callbackId: 12345 },
        mockClient as any
      );

      expect(result.id).toBe(12345);
      expect(result.event).toBe('invoice.create');
      expect(result.uri).toBe('https://example.com/webhooks');
      expect(result.verified).toBe(true);
    });

    it('should call the raw events API with the correct request', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({ callbackid: 12345 })
      );

      await callbackSingleTool.execute(
        { accountId: 'ABC123', callbackId: 12345 },
        mockClient as any
      );

      const [method, path, body, operation] = mockClient.executeRawWithRetry.mock.calls[0];
      expect(method).toBe('GET');
      expect(path).toBe('/events/account/ABC123/events/callbacks/12345');
      expect(body).toBeUndefined();
      expect(operation).toBe('callback_single');
    });

    it('should return unverified callback', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({
          callbackid: 67890,
          verified: false,
        })
      );

      const result = await callbackSingleTool.execute(
        { accountId: 'ABC123', callbackId: 67890 },
        mockClient as any
      );

      expect(result.id).toBe(67890);
      expect(result.verified).toBe(false);
    });

    it('should return callback with all properties', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({
          callbackid: 99999,
          event: 'payment.create',
          uri: 'https://myapp.com/webhooks',
          verified: true,
          created_at: '2024-01-01 00:00:00',
          updated_at: '2024-01-15 12:30:00',
        })
      );

      const result = await callbackSingleTool.execute(
        { accountId: 'ABC123', callbackId: 99999 },
        mockClient as any
      );

      expect(result).toHaveProperty('id');
      expect(result).toHaveProperty('event');
      expect(result).toHaveProperty('uri');
      expect(result).toHaveProperty('verified');
      expect(result.createdAt).toBe('2024-01-01T00:00:00.000Z');
      expect(result.updatedAt).toBe('2024-01-15T12:30:00.000Z');
    });

    it('should handle various event types', async () => {
      const eventTypes = [
        'invoice.create',
        'payment.update',
        'time_entry.delete',
        'client.create',
        'project.update',
      ];

      for (const event of eventTypes) {
        mockClient.executeRawWithRetry.mockResolvedValue(
          mockCallbackSingleRawResponse({ event })
        );

        const result = await callbackSingleTool.execute(
          { accountId: 'ABC123', callbackId: 12345 },
          mockClient as any
        );

        expect(result.event).toBe(event);
      }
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
        callbackSingleTool.execute({ accountId: 'ABC123', callbackId: 99999 }, mockClient as any)
      ).rejects.toThrow();
    });

    it('should handle unauthorized error', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: false,
        status: 401,
        error: mockUnauthorizedError().error,
      });

      await expect(
        callbackSingleTool.execute({ accountId: 'ABC123', callbackId: 12345 }, mockClient as any)
      ).rejects.toThrow();
    });

    it('should handle forbidden error', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: false,
        status: 403,
        error: mockForbiddenError('callback').error,
      });

      await expect(
        callbackSingleTool.execute({ accountId: 'ABC123', callbackId: 12345 }, mockClient as any)
      ).rejects.toThrow();
    });

    it('should handle rate limit error', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: false,
        status: 429,
        error: mockRateLimitError(60).error,
      });

      await expect(
        callbackSingleTool.execute({ accountId: 'ABC123', callbackId: 12345 }, mockClient as any)
      ).rejects.toThrow();
    });

    it('should handle server error', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: false,
        status: 500,
        error: mockServerError().error,
      });

      await expect(
        callbackSingleTool.execute({ accountId: 'ABC123', callbackId: 12345 }, mockClient as any)
      ).rejects.toThrow();
    });

    it('should throw a default error when no error is provided', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({ ok: false, status: 500 });

      await expect(
        callbackSingleTool.execute({ accountId: 'ABC123', callbackId: 12345 }, mockClient as any)
      ).rejects.toThrow();
    });

    it('should handle network timeout', async () => {
      mockClient.executeRawWithRetry.mockRejectedValueOnce(mockNetworkTimeoutError());

      await expect(
        callbackSingleTool.execute({ accountId: 'ABC123', callbackId: 12345 }, mockClient as any)
      ).rejects.toThrow();
    });

    it('should handle invalid account error', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: false,
        status: 403,
        error: mockInvalidAccountError('ABC123').error,
      });

      await expect(
        callbackSingleTool.execute({ accountId: 'ABC123', callbackId: 12345 }, mockClient as any)
      ).rejects.toThrow();
    });
  });

  describe('input validation', () => {
    it('should require accountId', async () => {
      await expect(
        callbackSingleTool.execute({ callbackId: 12345 } as any, mockClient as any)
      ).rejects.toThrow();
    });

    it('should require callbackId', async () => {
      await expect(
        callbackSingleTool.execute({ accountId: 'ABC123' } as any, mockClient as any)
      ).rejects.toThrow();
    });

    it('should require numeric callbackId', async () => {
      await expect(
        callbackSingleTool.execute(
          { accountId: 'ABC123', callbackId: 'invalid' as any },
          mockClient as any
        )
      ).rejects.toThrow();
    });
  });

  describe('edge cases', () => {
    it('should handle callback with special characters in URI', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({
          uri: 'https://example.com/webhooks?token=abc123&id=xyz',
        })
      );

      const result = await callbackSingleTool.execute(
        { accountId: 'ABC123', callbackId: 12345 },
        mockClient as any
      );

      expect(result.uri).toContain('?token=');
      expect(result.uri).toContain('&id=');
    });

    it('should handle callback with complex event names', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({
          event: 'expense_category.update',
        })
      );

      const result = await callbackSingleTool.execute(
        { accountId: 'ABC123', callbackId: 12345 },
        mockClient as any
      );

      expect(result.event).toBe('expense_category.update');
    });

    it('should handle very large callback IDs', async () => {
      const largeId = 999999999;
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({ callbackid: largeId })
      );

      const result = await callbackSingleTool.execute(
        { accountId: 'ABC123', callbackId: largeId },
        mockClient as any
      );

      expect(result.id).toBe(largeId);
    });

    it('should throw when the response carries no callback object', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: true,
        status: 200,
        data: { response: { result: {} } },
      });

      await expect(
        callbackSingleTool.execute({ accountId: 'ABC123', callbackId: 12345 }, mockClient as any)
      ).rejects.toThrow();
    });
  });
});
