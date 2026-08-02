/**
 * Callback Resend Verification Tool
 *
 * Resend the verification request to a webhook endpoint.
 */

import { z } from "zod";
import { CallbackResendVerificationInputSchema, CallbackSingleOutputSchema } from "./schemas.js";
import { ErrorHandler } from "../../errors/error-handler.js";
import { ToolContext } from "../../errors/types.js";
import { FreshBooksClientWrapper } from "../../client/index.js";
import { extractRawCallback, mapRawCallback } from "./raw-callback.js";

/**
 * Tool definition for callback_resend_verification
 */
export const callbackResendVerificationTool = {
  name: "callback_resend_verification",
  description: `Resend the verification request to a webhook endpoint.

WHEN TO USE:
- User didn't receive the initial verification code
- Verification code expired or was lost
- User says "resend webhook verification", "send verification again"
- Webhook endpoint was temporarily down during initial verification

REQUIRED INFO:
- Callback ID to resend verification for
- Account ID

WHAT HAPPENS:
- FreshBooks sends a new POST request to the webhook URL
- Request contains a fresh verifier code
- User can then use callback_verify with the new code

VERIFICATION REQUEST FORMAT:
FreshBooks will POST to the webhook URL:
{
  "object": "callback",
  "action": "verify",
  "verifier": "new_abc123xyz..."
}

EXAMPLE PROMPTS:
- "Resend verification for webhook 123"
- "Send webhook verification again"
- "I didn't get the verification code, send it again"

RETURNS:
Callback object: id, event, uri, verified (bool), createdAt, updatedAt.
Still unverified until callback_verify is called with the new code.`,

  inputSchema: CallbackResendVerificationInputSchema,
  outputSchema: CallbackSingleOutputSchema,

  async execute(
    input: z.infer<typeof CallbackResendVerificationInputSchema>,
    client: FreshBooksClientWrapper
  ): Promise<z.infer<typeof CallbackSingleOutputSchema>> {
    const handler = ErrorHandler.wrapHandler(
      'callback_resend_verification',
      CallbackResendVerificationInputSchema,
      async (input: z.infer<typeof CallbackResendVerificationInputSchema>, _context: ToolContext) => {
        const { accountId, callbackId } = input;

        // Raw fetch — see raw-callback.ts for why the SDK path is bypassed.
        // The events API triggers a re-send via PUT { callback: { resend: true } }.
        const result = await client.executeRawWithRetry(
          'PUT',
          `/events/account/${accountId}/events/callbacks/${callbackId}`,
          { callback: { resend: true } },
          'callback_resend_verification'
        );

        if (!result.ok) {
          throw result.error ?? new Error('Callback verification resend failed');
        }

        return mapRawCallback(extractRawCallback(result.data, 'callback_resend_verification'));
      }
    );

    return handler(input, { accountId: input.accountId });
  },
};
