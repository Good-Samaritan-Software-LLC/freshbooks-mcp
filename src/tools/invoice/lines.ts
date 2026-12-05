/**
 * Invoice line helpers shared by invoice_create and invoice_update.
 *
 * Expense lines: FreshBooks bills an unbilled expense by adding an
 * invoice line with `type: 1` and `expenseid: <expense id>`. The official
 * "Create Invoice With An Unbilled Expense" example
 * (https://www.freshbooks.com/api/invoices) still sends name, description and
 * unit_cost on that line, so they stay required here — nothing in the docs says
 * the API fills them in from the expense.
 */

import { z } from 'zod';
import { LineItemCreateSchema, LINE_TYPE_EXPENSE } from './schemas.js';

type LineInput = z.infer<typeof LineItemCreateSchema>;

/**
 * Build the camelCase line payload the SDK's transformLineParsedRequest()
 * turns into the wire shape (`expenseId` → `expenseid`, `unitCost` → `unit_cost`).
 */
export function toSdkLine(line: LineInput, currencyCode: string): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    name: line.name,
    description: line.description || '',
    qty: line.qty || 1,
    unitCost: {
      amount: line.unitCost.amount,
      code: line.unitCost.code || currencyCode,
    },
    taxName1: line.taxName1 || null,
    taxAmount1: line.taxAmount1 || null,
    taxName2: line.taxName2 || null,
    taxAmount2: line.taxAmount2 || null,
  };

  if (line.expenseId !== undefined) {
    // An expense line is type 1 (SDK LineType.billing, "rebilling expense").
    // The schema already rejects an explicit type 0 alongside an expenseId.
    payload.type = LINE_TYPE_EXPENSE;
    payload.expenseId = line.expenseId;
  } else if (line.type !== undefined) {
    payload.type = line.type;
  }

  return payload;
}

/**
 * Shape of a line as the SDK returns it (transformLineParsedResponse).
 * Wire values can come back as strings, so everything is loosely typed.
 */
interface ExistingLine {
  name?: string | null;
  description?: string | null;
  qty?: number | string | null;
  unitCost?: { amount?: string | number; code?: string } | null;
  taxName1?: string | null;
  taxAmount1?: string | number | null;
  taxName2?: string | null;
  taxAmount2?: string | number | null;
  type?: number | null;
  expenseId?: number | null;
}

/**
 * Convert a line read from FreshBooks back into a request line, so it can be
 * re-sent on a PUT. FreshBooks replaces ALL lines on update ("the request
 * payload must contain all the lines of the invoice that you wish to remain"),
 * so appending means sending the existing lines again plus the new ones.
 *
 * Expense lines keep their type and expenseid so the expense stays linked.
 * Normal lines come back with expenseid 0, which is not sent.
 */
export function existingLineToSdkLine(line: ExistingLine, currencyCode: string): Record<string, unknown> {
  const qty = line.qty === null || line.qty === undefined ? 1 : Number(line.qty);
  const payload: Record<string, unknown> = {
    name: line.name ?? '',
    description: line.description ?? '',
    qty: Number.isFinite(qty) ? qty : 1,
    unitCost: {
      amount: String(line.unitCost?.amount ?? '0'),
      code: line.unitCost?.code || currencyCode,
    },
    taxName1: line.taxName1 || null,
    taxAmount1: line.taxAmount1 ?? null,
    taxName2: line.taxName2 || null,
    taxAmount2: line.taxAmount2 ?? null,
  };

  if (line.expenseId) {
    payload.type = LINE_TYPE_EXPENSE;
    payload.expenseId = line.expenseId;
  } else if (line.type !== undefined && line.type !== null) {
    payload.type = line.type;
  }

  return payload;
}
