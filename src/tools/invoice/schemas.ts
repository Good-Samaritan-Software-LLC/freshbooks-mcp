/**
 * Zod schemas for Invoice entity
 *
 * Invoice management schemas for FreshBooks API
 */

import { z } from 'zod';
import { createSortSchema, createIncludesSchema } from '../base-tool.js';

/**
 * Invoice sortable fields
 */
export const INVOICE_SORTABLE_FIELDS = [
  'create_date',
  'due_date',
  'updated',
  'amount',
  'outstanding',
] as const;

/**
 * Invoice sort field descriptions
 */
export const INVOICE_SORT_FIELD_DESCRIPTIONS: Record<typeof INVOICE_SORTABLE_FIELDS[number], string> = {
  create_date: 'Invoice creation date',
  due_date: 'Payment due date',
  updated: 'Last modification time',
  amount: 'Total invoice amount',
  outstanding: 'Remaining unpaid amount',
};

/**
 * Invoice include options
 */
export const INVOICE_INCLUDE_OPTIONS = [
  'lines',
  'presentation',
] as const;

/**
 * Invoice include option descriptions
 */
export const INVOICE_INCLUDE_DESCRIPTIONS: Record<typeof INVOICE_INCLUDE_OPTIONS[number], string> = {
  lines: 'Invoice line items with item details, quantities, and amounts',
  presentation: 'Invoice presentation/styling settings',
};

/**
 * Invoice sort schema
 */
export const InvoiceSortSchema = createSortSchema(
  INVOICE_SORTABLE_FIELDS,
  INVOICE_SORT_FIELD_DESCRIPTIONS
);

/**
 * Invoice includes schema
 */
export const InvoiceIncludesSchema = createIncludesSchema(
  INVOICE_INCLUDE_OPTIONS,
  INVOICE_INCLUDE_DESCRIPTIONS
);

/**
 * Invoice status enum
 */
// Mirrors the SDK InvoiceStatus enum exactly: 'auto-paid' is hyphenated and
// there is no 'overdue' (that value belongs to v3_status, not status).
export const InvoiceStatusEnum = z.enum([
  'draft',
  'sent',
  'viewed',
  'partial',
  'paid',
  'auto-paid',
  'retry',
  'failed',
  'disputed',
]);

/**
 * Invoice statuses settable via write — LIVE-VERIFIED (2026-06-03).
 *
 * The wire `status` field is NUMERIC on both read and write; the SDK's string
 * InvoiceStatus type does not match the wire. Sending a string 422s with
 * "The field 'status' must be a number." Only these four states may be set
 * directly — the rest (paid/auto-paid/retry/failed/partial) are payment-driven
 * and 422 with "Status must be one of 'draft', 'sent', 'viewed' or 'disputed'."
 */
export const InvoiceWriteStatusEnum = z.enum(['disputed', 'draft', 'sent', 'viewed']);

/**
 * String→numeric wire mapping for invoice status writes (0–3 live-verified;
 * full documented table: 0=disputed, 1=draft, 2=sent, 3=viewed, 4=paid,
 * 5=auto-paid, 6=retry, 7=failed, 8=partial).
 */
export const INVOICE_STATUS_TO_NUMBER: Record<z.infer<typeof InvoiceWriteStatusEnum>, number> = {
  disputed: 0,
  draft: 1,
  sent: 2,
  viewed: 3,
};

/**
 * Payment status enum
 */
export const PaymentStatusEnum = z.enum([
  'unpaid',
  'partial',
  'paid',
  'auto-paid',
]);

/**
 * Invoice v3_status enum — the values FreshBooks actually accepts on the
 * `search[v3_status]` list filter (live-verified). Distinct from InvoiceStatus
 * (e.g. v3 uses 'autopaid'/'overdue', not 'auto-paid').
 */
export const InvoiceV3StatusEnum = z.enum([
  'created',
  'draft',
  'sent',
  'viewed',
  'failed',
  'retry',
  'success',
  'autopaid',
  'paid',
  'partial',
  'disputed',
  'resolved',
  'overdue',
  'declined',
  'pending',
  'deposit-partial',
  'deposit-paid',
]);

/**
 * Visibility state enum
 */
export const VisStateEnum = z.union([z.literal(0), z.literal(1), z.literal(2)]).describe(
  'Visibility state: 0=active, 1=deleted, 2=archived'
);

/**
 * Money type (amount + currency code)
 */
export const MoneySchema = z.object({
  amount: z.string().describe('Decimal amount as string'),
  code: z.string().describe('Currency code (e.g., USD)'),
});

/**
 * Line Item schema - represents a single line on an invoice
 */
export const LineItemSchema = z.object({
  name: z.string().describe('Line item name/title'),
  description: z.string().optional().describe('Line item description'),
  qty: z.number().describe('Quantity'),
  amount: z.object({
    amount: z.string().describe('Unit price amount'),
    code: z.string().describe('Currency code'),
  }).describe('Unit price'),
  taxName1: z.string().nullable().optional().describe('First tax name'),
  taxAmount1: z.object({
    amount: z.string(),
    code: z.string(),
  }).nullable().optional().describe('First tax amount'),
  taxName2: z.string().nullable().optional().describe('Second tax name'),
  taxAmount2: z.object({
    amount: z.string(),
    code: z.string(),
  }).nullable().optional().describe('Second tax amount'),
  lineId: z.number().optional().describe('Line ID (read only)'),
  type: z.number().nullable().optional().describe('Line type: 0 = normal, 1 = rebilled expense'),
  expenseId: z.number().nullable().optional().describe('Linked expense ID on an expense line (0 or null on a normal line)'),
});

/**
 * Full Invoice schema with all properties
 */
export const InvoiceSchema = z.object({
  id: z.number().describe('Unique invoice identifier'),
  invoiceNumber: z.string().describe('Invoice number (auto-generated or custom)'),
  customerId: z.number().describe('Customer/client ID'),
  createDate: z.string().describe('Invoice creation date (YYYY-MM-DD)'),
  dueDate: z.string().nullable().optional().describe('Payment due date (YYYY-MM-DD)'),
  dueOffsetDays: z.number().optional().describe('Days after the invoice date the payment is due (the writable source of dueDate)'),
  amount: MoneySchema.describe('Total invoice amount'),
  outstanding: MoneySchema.describe('Outstanding (unpaid) amount'),
  paid: MoneySchema.describe('Amount paid'),
  // LIVE-VERIFIED: the API returns the NUMERIC status code (the SDK passes it
  // through verbatim); the string members are kept for back-compat with older
  // mocks/fixtures only.
  status: z.union([z.number().int(), InvoiceStatusEnum]).describe(
    'Invoice status (numeric wire code): 0=disputed, 1=draft, 2=sent, 3=viewed, 4=paid, 5=auto-paid, 6=retry, 7=failed, 8=partial'
  ),
  paymentStatus: PaymentStatusEnum.describe('Payment status'),
  currencyCode: z.string().describe('Currency code (e.g., USD)'),
  lines: z.array(LineItemSchema).describe('Invoice line items'),
  notes: z.string().optional().describe('Invoice notes/memo'),
  terms: z.string().nullable().optional().describe('Payment terms'),
  organization: z.string().optional().describe('Client organization name'),
  fName: z.string().optional().describe('Client first name'),
  lName: z.string().optional().describe('Client last name'),
  email: z.string().optional().describe('Client email address'),
  address: z.string().optional().describe('Billing address'),
  city: z.string().optional().describe('Billing city'),
  province: z.string().optional().describe('Billing province/state'),
  code: z.string().optional().describe('Billing postal/zip code'),
  country: z.string().optional().describe('Billing country'),
  visState: VisStateEnum.optional().describe('Visibility state'),
  createdAt: z.string().datetime().optional().describe('Creation timestamp (ISO 8601)'),
  updated: z.string().datetime().nullable().optional().describe('Last update timestamp (ISO 8601)'),
});

/**
 * Invoice line types (SDK LineType: normal = 0, billing = 1).
 * FreshBooks docs: "The invoice line type determines whether a line is an
 * amount or whether it refers to an unbilled expense." Type 1 is the
 * rebilled-expense line and must carry an expenseid.
 */
export const LINE_TYPE_NORMAL = 0;
export const LINE_TYPE_EXPENSE = 1;

/**
 * Input schema for creating a line item
 */
export const LineItemCreateSchema = z
  .object({
    name: z.string().min(1).describe('Line item name (required). For an expense line, use the expense vendor or a short label'),
    description: z.string().optional().describe('Line item description'),
    qty: z.number().min(0).default(1).describe('Quantity'),
    unitCost: z.object({
      amount: z.string().describe('Unit price amount'),
      code: z.string().optional().describe('Currency code'),
    }).describe('Unit cost/price. For an expense line, the amount to bill for the expense (normally the expense amount, plus any markup)'),
    taxName1: z.string().optional().describe('First tax name'),
    taxAmount1: z.string().optional().describe('First tax percentage'),
    taxName2: z.string().optional().describe('Second tax name'),
    taxAmount2: z.string().optional().describe('Second tax percentage'),
    expenseId: z
      .number()
      .int()
      .positive()
      .optional()
      .describe('ID of an unbilled expense to bill on this line (from expense_list). Links the expense to the invoice; type is set to 1 automatically'),
    type: z
      .union([z.literal(LINE_TYPE_NORMAL), z.literal(LINE_TYPE_EXPENSE)])
      .optional()
      .describe('Line type: 0 = normal line, 1 = rebilled expense line (requires expenseId). Usually omit it: it defaults to 1 when expenseId is given, otherwise a normal line'),
  })
  .superRefine((line, ctx) => {
    if (line.type === LINE_TYPE_EXPENSE && line.expenseId === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['expenseId'],
        message: 'An expense line (type 1) requires expenseId. Find unbilled expenses with expense_list',
      });
    }
    if (line.type === LINE_TYPE_NORMAL && line.expenseId !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['type'],
        message: 'expenseId can only be used on an expense line (type 1). Omit type or set it to 1',
      });
    }
  });

/**
 * Input schema for creating an invoice
 */
export const InvoiceCreateInputSchema = z.object({
  accountId: z.string().describe('FreshBooks account ID'),
  customerId: z.number().describe('Customer/client ID (required)'),
  createDate: z.string().optional().describe('Invoice date (YYYY-MM-DD, defaults to today)'),
  dueDate: z.string().optional().describe('Payment due date (YYYY-MM-DD). The API stores due dates as due_offset_days relative to the invoice date; the offset is derived automatically (due_date itself is read-only on the wire)'),
  dueOffsetDays: z.number().int().min(0).optional().describe('Days after the invoice date the payment is due (alternative to dueDate; wins if both are given)'),
  currencyCode: z.string().default('USD').optional().describe('Currency code'),
  lines: z.array(LineItemCreateSchema).min(1).describe('Invoice line items (at least one required). A line with expenseId bills that unbilled expense'),
  notes: z.string().optional().describe('Invoice notes/memo'),
  terms: z.string().optional().describe('Payment terms'),
  // LIVE-VERIFIED (2026-06-04): the API's discount_value is a PERCENTAGE of the
  // subtotal, NOT a money amount ('10.00' on a $1000 invoice deducts $100, not
  // $10). The old `discount: { amount, code }` shape implied dollars and would
  // silently produce wrong totals — renamed to make the percent semantics
  // explicit. BREAKING: callers using `discount` must switch to discountPercentage.
  discountPercentage: z
    .number()
    .min(0)
    .max(100)
    .optional()
    .describe('Discount as a PERCENTAGE of the invoice subtotal (e.g. 10 = 10% off). Note: this is not a dollar amount'),
});

/**
 * Input schema for updating an invoice
 */
export const InvoiceUpdateInputSchema = z.object({
  accountId: z.string().describe('FreshBooks account ID'),
  invoiceId: z.number().describe('Invoice ID to update'),
  customerId: z.number().optional().describe('Customer/client ID'),
  createDate: z.string().optional().describe('Invoice date (YYYY-MM-DD)'),
  dueDate: z.string().optional().describe('Payment due date (YYYY-MM-DD). Stored by the API as due_offset_days relative to the invoice date; the offset is derived automatically (reads the invoice first when createDate is not also provided)'),
  dueOffsetDays: z.number().int().min(0).optional().describe('Days after the invoice date the payment is due (alternative to dueDate; wins if both are given)'),
  currencyCode: z.string().optional().describe('Currency code'),
  lines: z
    .array(LineItemCreateSchema)
    .optional()
    .describe('REPLACES every existing line on the invoice with this list. Lines left out are deleted (expense lines left out are unlinked). To add lines and keep the existing ones, use addLines instead'),
  addLines: z
    .array(LineItemCreateSchema)
    .min(1)
    .optional()
    .describe('Lines to APPEND. The invoice\'s current lines are read and re-sent with these added, so nothing is lost. Use this to bill an expense on an existing invoice. Cannot be combined with lines'),
  notes: z.string().optional().describe('Invoice notes/memo'),
  terms: z.string().optional().describe('Payment terms'),
  status: InvoiceWriteStatusEnum.optional().describe(
    "Invoice status to set. Only 'draft', 'sent', 'viewed', 'disputed' are settable (others are payment-driven); converted to the numeric wire code automatically"
  ),
  // See the create-schema note: discount_value is a PERCENT on the wire.
  discountPercentage: z
    .number()
    .min(0)
    .max(100)
    .optional()
    .describe('Discount as a PERCENTAGE of the invoice subtotal (e.g. 10 = 10% off). Note: this is not a dollar amount'),
});

/**
 * Input schema for listing invoices
 */
export const InvoiceListInputSchema = z.object({
  accountId: z.string().describe('FreshBooks account ID'),
  page: z.number().int().min(1).default(1).optional().describe('Page number (1-indexed)'),
  perPage: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(30)
    .optional()
    .describe('Number of results per page (max 100)'),
  // Search filters
  customerId: z.number().optional().describe('Filter by customer/client ID'),
  status: InvoiceV3StatusEnum.optional().describe('Filter by invoice status (v3_status values, e.g. draft/sent/paid/overdue)'),
  paymentStatus: PaymentStatusEnum.optional().describe('Filter by payment status (mapped to paid/outstanding)'),
  dateMin: z.string().optional().describe('Filter invoices created after this date (YYYY-MM-DD)'),
  dateMax: z.string().optional().describe('Filter invoices created before this date (YYYY-MM-DD)'),
  updatedSince: z.string().datetime().optional().describe('Filter invoices updated since this time in UTC (e.g., 2024-01-01T00:00:00Z)'),
})
  .merge(InvoiceSortSchema)
  .merge(InvoiceIncludesSchema);

/**
 * Input schema for getting a single invoice
 */
export const InvoiceSingleInputSchema = z.object({
  accountId: z.string().describe('FreshBooks account ID'),
  invoiceId: z.number().describe('Invoice ID to retrieve'),
});

/**
 * Input schema for deleting an invoice
 */
export const InvoiceDeleteInputSchema = z.object({
  accountId: z.string().describe('FreshBooks account ID'),
  invoiceId: z.number().describe('Invoice ID to delete'),
  confirmed: z.boolean().optional().describe('Set to true to confirm deletion of this invoice'),
  confirmationId: z.string().optional().describe('Confirmation token from the initial delete request (required with confirmed: true)'),
});

/**
 * Input schema for generating a share link
 */
export const InvoiceShareLinkInputSchema = z.object({
  accountId: z.string().describe('FreshBooks account ID'),
  invoiceId: z.number().describe('Invoice ID to share'),
});

/**
 * Pagination metadata schema
 */
export const PaginationMetadataSchema = z.object({
  page: z.number().describe('Current page number'),
  pages: z.number().describe('Total number of pages'),
  perPage: z.number().describe('Results per page'),
  total: z.number().describe('Total number of results'),
});

/**
 * Output schema for invoice list
 */
export const InvoiceListOutputSchema = z.object({
  invoices: z.array(InvoiceSchema).describe('Array of invoices'),
  pagination: PaginationMetadataSchema.describe('Pagination information'),
});

/**
 * Output schema for single invoice operations
 */
export const InvoiceSingleOutputSchema = InvoiceSchema;

/**
 * Output schema for invoice deletion
 */
export const InvoiceDeleteOutputSchema = z.object({
  success: z.boolean().describe('Whether deletion was successful'),
  invoiceId: z.number().describe('ID of deleted invoice'),
});

/**
 * Output schema for share link generation
 */
export const InvoiceShareLinkOutputSchema = z.object({
  shareLink: z.string().describe('Shareable invoice URL'),
  invoiceId: z.number().describe('Invoice ID'),
});
