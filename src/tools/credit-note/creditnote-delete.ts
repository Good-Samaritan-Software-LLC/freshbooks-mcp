/**
 * CreditNote Delete Tool
 *
 * Delete a credit note from FreshBooks.
 */

import { z } from "zod";
import { CreditNoteDeleteInputSchema, CreditNoteDeleteOutputSchema } from "./schemas.js";
import { ErrorHandler } from "../../errors/error-handler.js";
import { ToolContext } from "../../errors/types.js";
import { FreshBooksClientWrapper } from "../../client/index.js";

/**
 * Tool definition for creditnote_delete
 */
export const creditnoteDeleteTool = {
  name: "creditnote_delete",
  description: `Delete a credit note from FreshBooks.

WHEN TO USE:
- User created credit note in error
- User says "delete credit note", "remove credit note", "cancel credit"
- User needs to void a credit note

REQUIRED INFO:
- creditNoteId: Credit note to delete
- accountId: FreshBooks account (get from context)

IMPORTANT NOTES:
- Can only delete credit notes that haven't been applied
- This cannot be undone - use with caution
- Applied credits should be voided instead of deleted
- Consider updating instead of deleting if just correcting details

EXAMPLE PROMPTS:
- "Delete credit note #12345"
- "Remove credit note 67890 - it was created by mistake"
- "Cancel credit note ID 555"

RETURNS:
{success: true, creditNoteId: number}.`,

  inputSchema: CreditNoteDeleteInputSchema,
  outputSchema: CreditNoteDeleteOutputSchema,

  async execute(
    input: z.infer<typeof CreditNoteDeleteInputSchema>,
    client: FreshBooksClientWrapper
  ): Promise<z.infer<typeof CreditNoteDeleteOutputSchema>> {
    const handler = ErrorHandler.wrapHandler(
      'creditnote_delete',
      CreditNoteDeleteInputSchema,
      async (input: z.infer<typeof CreditNoteDeleteInputSchema>, _context: ToolContext) => {
        const { accountId, creditNoteId } = input;

        // The SDK's creditNotes.delete crashes: its response transform reads
        // `result.credit_notes.id`, but the delete-style PUT response doesn't
        // carry a `credit_notes` object ("Cannot read properties of undefined
        // (reading 'id')", live-reproduced). Issue the vis_state delete
        // directly, matching creditnote_update's raw PUT (singular
        // `credit_note` wrapper, live-verified).
        const result = await client.executeRawWithRetry(
          'PUT',
          `/accounting/account/${accountId}/credit_notes/credit_notes/${creditNoteId}`,
          { credit_note: { vis_state: 1 } },
          'creditnote_delete'
        );

        if (!result.ok) {
          throw result.error ?? new Error('Credit note deletion failed');
        }

        return {
          success: true,
          creditNoteId,
        };
      }
    );

    return handler(input, { accountId: input.accountId });
  },
};
