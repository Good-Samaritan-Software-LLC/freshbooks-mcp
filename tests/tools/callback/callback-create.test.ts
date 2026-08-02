/**
 * Tests for callback_create tool
 *
 * callback_create bypasses the SDK and posts to the raw events API directly via
 * executeRawWithRetry (see src/tools/callback/raw-callback.ts for why).
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { callbackCreateTool } from '../../../src/tools/callback/callback-create.js';
import { createMockClientWrapper } from '../../mocks/client.js';
import {
  mockCallbackSingleRawResponse,
  mockCallbackDuplicateError,
  mockCallbackUnreachableEndpointError,
} from '../../mocks/responses/callback.js';
import {
  mockUnauthorizedError,
  mockRateLimitError,
  mockServerError,
  mockNetworkTimeoutError,
  mockInvalidAccountError,
  mockValidationError,
} from '../../mocks/errors/freshbooks-errors.js';

describe('callback_create tool', () => {
  let mockClient: ReturnType<typeof createMockClientWrapper>;

  beforeEach(() => {
    mockClient = createMockClientWrapper();
    vi.clearAllMocks();
  });

  describe('successful operations', () => {
    it('should create a callback with required fields', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({
          callbackid: 99999,
          event: 'invoice.create',
          uri: 'https://example.com/webhooks',
          verified: false,
        })
      );

      const result = await callbackCreateTool.execute(
        {
          accountId: 'ABC123',
          event: 'invoice.create',
          uri: 'https://example.com/webhooks',
        },
        mockClient as any
      );

      expect(result.id).toBeDefined();
      expect(result.event).toBe('invoice.create');
      expect(result.uri).toBe('https://example.com/webhooks');
      expect(result.verified).toBe(false); // New callbacks start unverified
    });

    it('should call the raw events API with the correct request', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({
          callbackid: 99999,
          event: 'invoice.create',
          uri: 'https://example.com/webhooks',
        })
      );

      await callbackCreateTool.execute(
        {
          accountId: 'ABC123',
          event: 'invoice.create',
          uri: 'https://example.com/webhooks',
        },
        mockClient as any
      );

      const [method, path, body, operation] = mockClient.executeRawWithRetry.mock.calls[0];
      expect(method).toBe('POST');
      expect(path).toBe('/events/account/ABC123/events/callbacks');
      expect(body).toEqual({
        callback: { event: 'invoice.create', uri: 'https://example.com/webhooks' },
      });
      expect(operation).toBe('callback_create');
    });

    it('should create callback for payment events', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({
          event: 'payment.create',
          uri: 'https://myapp.com/webhooks',
        })
      );

      const result = await callbackCreateTool.execute(
        {
          accountId: 'ABC123',
          event: 'payment.create',
          uri: 'https://myapp.com/webhooks',
        },
        mockClient as any
      );

      expect(result.event).toBe('payment.create');
    });

    it('should create callback for time_entry events', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({
          event: 'time_entry.update',
          uri: 'https://timetracker.com/webhooks',
        })
      );

      const result = await callbackCreateTool.execute(
        {
          accountId: 'ABC123',
          event: 'time_entry.update',
          uri: 'https://timetracker.com/webhooks',
        },
        mockClient as any
      );

      expect(result.event).toBe('time_entry.update');
    });

    it('should create callback for client events', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({
          event: 'client.create',
          uri: 'https://crm.com/webhooks',
        })
      );

      const result = await callbackCreateTool.execute(
        {
          accountId: 'ABC123',
          event: 'client.create',
          uri: 'https://crm.com/webhooks',
        },
        mockClient as any
      );

      expect(result.event).toBe('client.create');
    });

    it('should accept URIs with query parameters', async () => {
      const uri = 'https://example.com/webhooks?token=abc123';
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({ uri })
      );

      const result = await callbackCreateTool.execute(
        {
          accountId: 'ABC123',
          event: 'invoice.create',
          uri,
        },
        mockClient as any
      );

      expect(result.uri).toBe(uri);
    });

    it('should accept URIs with port numbers', async () => {
      const uri = 'https://example.com:8443/webhooks';
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({ uri })
      );

      const result = await callbackCreateTool.execute(
        {
          accountId: 'ABC123',
          event: 'invoice.create',
          uri,
        },
        mockClient as any
      );

      expect(result.uri).toBe(uri);
    });
  });

  describe('validation errors', () => {
    it('should reject non-HTTPS URIs', async () => {
      await expect(
        callbackCreateTool.execute(
          {
            accountId: 'ABC123',
            event: 'invoice.create',
            uri: 'http://example.com/webhooks', // HTTP instead of HTTPS
          },
          mockClient as any
        )
      ).rejects.toThrow();

      // Validation happens before any API call
      expect(mockClient.executeRawWithRetry).not.toHaveBeenCalled();
    });

    it('should reject URIs without protocol', async () => {
      await expect(
        callbackCreateTool.execute(
          {
            accountId: 'ABC123',
            event: 'invoice.create',
            uri: 'example.com/webhooks',
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should require event field', async () => {
      await expect(
        callbackCreateTool.execute(
          {
            accountId: 'ABC123',
            uri: 'https://example.com/webhooks',
          } as any,
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should require uri field', async () => {
      await expect(
        callbackCreateTool.execute(
          {
            accountId: 'ABC123',
            event: 'invoice.create',
          } as any,
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should require accountId', async () => {
      await expect(
        callbackCreateTool.execute(
          {
            event: 'invoice.create',
            uri: 'https://example.com/webhooks',
          } as any,
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should reject empty event string', async () => {
      await expect(
        callbackCreateTool.execute(
          {
            accountId: 'ABC123',
            event: '',
            uri: 'https://example.com/webhooks',
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should reject invalid URI format', async () => {
      await expect(
        callbackCreateTool.execute(
          {
            accountId: 'ABC123',
            event: 'invoice.create',
            uri: 'not-a-valid-url',
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });
  });

  describe('error handling', () => {
    it('should handle duplicate callback error', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: false,
        status: 409,
        error: mockCallbackDuplicateError('invoice.create').error,
      });

      await expect(
        callbackCreateTool.execute(
          {
            accountId: 'ABC123',
            event: 'invoice.create',
            uri: 'https://example.com/webhooks',
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should handle unreachable endpoint error', async () => {
      const uri = 'https://unreachable.example.com/webhooks';
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: false,
        status: 400,
        error: mockCallbackUnreachableEndpointError(uri).error,
      });

      await expect(
        callbackCreateTool.execute(
          {
            accountId: 'ABC123',
            event: 'invoice.create',
            uri,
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
        callbackCreateTool.execute(
          {
            accountId: 'ABC123',
            event: 'invoice.create',
            uri: 'https://example.com/webhooks',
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
        callbackCreateTool.execute(
          {
            accountId: 'ABC123',
            event: 'invoice.create',
            uri: 'https://example.com/webhooks',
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
        callbackCreateTool.execute(
          {
            accountId: 'ABC123',
            event: 'invoice.create',
            uri: 'https://example.com/webhooks',
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should handle network timeout', async () => {
      mockClient.executeRawWithRetry.mockRejectedValueOnce(mockNetworkTimeoutError());

      await expect(
        callbackCreateTool.execute(
          {
            accountId: 'ABC123',
            event: 'invoice.create',
            uri: 'https://example.com/webhooks',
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
        callbackCreateTool.execute(
          {
            accountId: 'ABC123',
            event: 'invoice.create',
            uri: 'https://example.com/webhooks',
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should handle invalid event type error', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: false,
        status: 422,
        error: mockValidationError('event', 'Invalid event type').error,
      });

      await expect(
        callbackCreateTool.execute(
          {
            accountId: 'ABC123',
            event: 'invalid.event',
            uri: 'https://example.com/webhooks',
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });
  });

  describe('edge cases', () => {
    it('should handle URIs with subdomains', async () => {
      const uri = 'https://webhooks.api.example.com/callbacks';
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({ uri })
      );

      const result = await callbackCreateTool.execute(
        {
          accountId: 'ABC123',
          event: 'invoice.create',
          uri,
        },
        mockClient as any
      );

      expect(result.uri).toBe(uri);
    });

    it('should handle URIs with deep paths', async () => {
      const uri = 'https://example.com/api/v2/integrations/freshbooks/webhooks';
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({ uri })
      );

      const result = await callbackCreateTool.execute(
        {
          accountId: 'ABC123',
          event: 'invoice.create',
          uri,
        },
        mockClient as any
      );

      expect(result.uri).toBe(uri);
    });

    it('should handle complex event names with underscores', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({
          event: 'expense_category.delete',
        })
      );

      const result = await callbackCreateTool.execute(
        {
          accountId: 'ABC123',
          event: 'expense_category.delete',
          uri: 'https://example.com/webhooks',
        },
        mockClient as any
      );

      expect(result.event).toBe('expense_category.delete');
    });
  });
});
