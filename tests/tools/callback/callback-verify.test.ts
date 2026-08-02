/**
 * Tests for callback_verify tool
 *
 * callback_verify bypasses the SDK and PUTs the verifier to the raw events API
 * directly via executeRawWithRetry (see src/tools/callback/raw-callback.ts).
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { callbackVerifyTool } from '../../../src/tools/callback/callback-verify.js';
import { createMockClientWrapper } from '../../mocks/client.js';
import {
  mockCallbackSingleRawResponse,
  mockCallbackNotFoundError,
  mockCallbackInvalidVerifierError,
  mockCallbackAlreadyVerifiedError,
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

describe('callback_verify tool', () => {
  let mockClient: ReturnType<typeof createMockClientWrapper>;

  beforeEach(() => {
    mockClient = createMockClientWrapper();
    vi.clearAllMocks();
  });

  describe('successful operations', () => {
    it('should verify a callback successfully', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({ callbackid: 12345, verified: true })
      );

      const result = await callbackVerifyTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 12345,
          verifier: 'abc123xyz789',
        },
        mockClient as any
      );

      expect(result.success).toBe(true);
      expect(result.verified).toBe(true);
      expect(result.callbackId).toBe(12345);
    });

    it('should send the verifier to the raw events API', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({ callbackid: 12345, verified: true })
      );

      await callbackVerifyTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 12345,
          verifier: 'abc123xyz789',
        },
        mockClient as any
      );

      const [method, path, body, operation] = mockClient.executeRawWithRetry.mock.calls[0];
      expect(method).toBe('PUT');
      expect(path).toBe('/events/account/ABC123/events/callbacks/12345');
      expect(body).toEqual({ callback: { verifier: 'abc123xyz789' } });
      expect(operation).toBe('callback_verify');
    });

    it('should handle verification with different verifier formats', async () => {
      const verifiers = [
        'abc123xyz',
        'ABC123XYZ',
        '123456789',
        'abc-123-xyz',
        'abc_123_xyz',
        'abcdefghijklmnopqrstuvwxyz0123456789',
      ];

      for (const verifier of verifiers) {
        mockClient.executeRawWithRetry.mockResolvedValue(
          mockCallbackSingleRawResponse({ callbackid: 12345, verified: true })
        );

        const result = await callbackVerifyTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
            verifier,
          },
          mockClient as any
        );

        expect(result.success).toBe(true);
        expect(result.verified).toBe(true);
      }
    });

    it('should return verified status after successful verification', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({ callbackid: 67890, verified: true })
      );

      const result = await callbackVerifyTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 67890,
          verifier: 'valid-verifier-code',
        },
        mockClient as any
      );

      expect(result).toHaveProperty('success');
      expect(result).toHaveProperty('verified');
      expect(result).toHaveProperty('callbackId');
      expect(result.verified).toBe(true);
    });

    it('should handle verification for different callback IDs', async () => {
      const callbackIds = [12345, 67890, 11111, 99999];

      for (const callbackId of callbackIds) {
        mockClient.executeRawWithRetry.mockResolvedValue(
          mockCallbackSingleRawResponse({ callbackid: callbackId, verified: true })
        );

        const result = await callbackVerifyTool.execute(
          {
            accountId: 'ABC123',
            callbackId,
            verifier: 'valid-code',
          },
          mockClient as any
        );

        expect(result.callbackId).toBe(callbackId);
        expect(result.verified).toBe(true);
      }
    });
  });

  describe('verification errors', () => {
    it('should handle invalid verifier error', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: false,
        status: 400,
        error: mockCallbackInvalidVerifierError().error,
      });

      await expect(
        callbackVerifyTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
            verifier: 'invalid-verifier',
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
        callbackVerifyTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
            verifier: 'any-verifier',
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should handle callback not found error', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: false,
        status: 404,
        error: mockCallbackNotFoundError(99999).error,
      });

      await expect(
        callbackVerifyTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 99999,
            verifier: 'valid-code',
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should handle expired verifier error', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: false,
        status: 400,
        error: mockBadRequestError('Verification code has expired').error,
      });

      await expect(
        callbackVerifyTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
            verifier: 'expired-code',
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });
  });

  describe('error handling', () => {
    it('should handle unauthorized error', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue({
        ok: false,
        status: 401,
        error: mockUnauthorizedError().error,
      });

      await expect(
        callbackVerifyTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
            verifier: 'valid-code',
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
        callbackVerifyTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
            verifier: 'valid-code',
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
        callbackVerifyTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
            verifier: 'valid-code',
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
        callbackVerifyTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
            verifier: 'valid-code',
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should handle network timeout', async () => {
      mockClient.executeRawWithRetry.mockRejectedValueOnce(mockNetworkTimeoutError());

      await expect(
        callbackVerifyTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
            verifier: 'valid-code',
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
        callbackVerifyTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
            verifier: 'valid-code',
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });
  });

  describe('input validation', () => {
    it('should require accountId', async () => {
      await expect(
        callbackVerifyTool.execute(
          {
            callbackId: 12345,
            verifier: 'valid-code',
          } as any,
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should require callbackId', async () => {
      await expect(
        callbackVerifyTool.execute(
          {
            accountId: 'ABC123',
            verifier: 'valid-code',
          } as any,
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should require verifier', async () => {
      await expect(
        callbackVerifyTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
          } as any,
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should require numeric callbackId', async () => {
      await expect(
        callbackVerifyTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 'not-a-number' as any,
            verifier: 'valid-code',
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });

    it('should reject empty verifier string', async () => {
      await expect(
        callbackVerifyTool.execute(
          {
            accountId: 'ABC123',
            callbackId: 12345,
            verifier: '',
          },
          mockClient as any
        )
      ).rejects.toThrow();
    });
  });

  describe('edge cases', () => {
    it('should handle very long verifier codes', async () => {
      const longVerifier = 'a'.repeat(256);
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({ callbackid: 12345, verified: true })
      );

      const result = await callbackVerifyTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 12345,
          verifier: longVerifier,
        },
        mockClient as any
      );

      expect(result.success).toBe(true);
    });

    it('should handle verifiers with special characters', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({ callbackid: 12345, verified: true })
      );

      const result = await callbackVerifyTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 12345,
          verifier: 'abc-123_xyz.789',
        },
        mockClient as any
      );

      expect(result.success).toBe(true);
    });

    it('should handle very large callback IDs', async () => {
      const largeId = 999999999;
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({ callbackid: largeId, verified: true })
      );

      const result = await callbackVerifyTool.execute(
        {
          accountId: 'ABC123',
          callbackId: largeId,
          verifier: 'valid-code',
        },
        mockClient as any
      );

      expect(result.callbackId).toBe(largeId);
    });

    it('should handle case-sensitive verifier codes', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({ callbackid: 12345, verified: true })
      );

      const result = await callbackVerifyTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 12345,
          verifier: 'AbC123XyZ',
        },
        mockClient as any
      );

      expect(result.success).toBe(true);
    });

    it('should report unverified when the API says verification did not take', async () => {
      mockClient.executeRawWithRetry.mockResolvedValue(
        mockCallbackSingleRawResponse({ callbackid: 12345, verified: false })
      );

      const result = await callbackVerifyTool.execute(
        {
          accountId: 'ABC123',
          callbackId: 12345,
          verifier: 'valid-code',
        },
        mockClient as any
      );

      expect(result.success).toBe(true);
      expect(result.verified).toBe(false);
    });
  });
});
