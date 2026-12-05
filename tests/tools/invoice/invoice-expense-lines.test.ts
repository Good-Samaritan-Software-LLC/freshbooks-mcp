/**
 * Tests for billing expenses on invoices (expense lines) in invoice_create and
 * invoice_update, plus the invoice_update addLines append mode.
 *
 * FreshBooks: an expense line is `type: 1` with `expenseid` set
 * (https://www.freshbooks.com/api/invoices, "Create Invoice With An Unbilled
 * Expense"), and a PUT replaces every line ("the request payload must contain
 * all the lines of the invoice that you wish to remain").
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { transformInvoiceRequest } from '@freshbooks/api/dist/models/Invoices.js';
import { invoiceCreateTool } from '../../../src/tools/invoice/invoice-create.js';
import { invoiceUpdateTool } from '../../../src/tools/invoice/invoice-update.js';
import {
  LineItemCreateSchema,
  InvoiceUpdateInputSchema,
} from '../../../src/tools/invoice/schemas.js';
import { createMockClientWrapper } from '../../mocks/client.js';
import {
  mockInvoiceCreateResponse,
  mockInvoiceUpdateResponse,
} from '../../mocks/responses/invoice.js';

const expenseLine = {
  name: 'ABZ Creatives',
  description: 'Jul 5, 2021 - Paid social media campaign',
  qty: 1,
  unitCost: { amount: '200.00', code: 'CAD' },
  expenseId: 567,
};

describe('invoice expense lines', () => {
  let mockClient: ReturnType<typeof createMockClientWrapper>;

  beforeEach(() => {
    mockClient = createMockClientWrapper();
    vi.clearAllMocks();
  });

  describe('LineItemCreateSchema', () => {
    it('accepts an expense line with expenseId and no type', () => {
      const parsed = LineItemCreateSchema.parse(expenseLine);
      expect(parsed.expenseId).toBe(567);
      expect(parsed.type).toBeUndefined();
    });

    it('accepts an expense line with type 1 and expenseId', () => {
      expect(LineItemCreateSchema.safeParse({ ...expenseLine, type: 1 }).success).toBe(true);
    });

    it('accepts a normal line with type 0 and no expenseId', () => {
      const { expenseId: _omit, ...normal } = expenseLine;
      expect(LineItemCreateSchema.safeParse({ ...normal, type: 0 }).success).toBe(true);
    });

    it('rejects type 1 without expenseId', () => {
      const { expenseId: _omit, ...normal } = expenseLine;
      const result = LineItemCreateSchema.safeParse({ ...normal, type: 1 });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0].path).toEqual(['expenseId']);
    });

    it('rejects expenseId on a type 0 line', () => {
      const result = LineItemCreateSchema.safeParse({ ...expenseLine, type: 0 });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0].path).toEqual(['type']);
    });

    it('rejects other type values', () => {
      expect(LineItemCreateSchema.safeParse({ ...expenseLine, type: 2 }).success).toBe(false);
    });

    it.each([0, -1, 1.5])('rejects expenseId %s', (expenseId) => {
      expect(LineItemCreateSchema.safeParse({ ...expenseLine, expenseId }).success).toBe(false);
    });

    it('still requires name and unitCost on an expense line', () => {
      expect(LineItemCreateSchema.safeParse({ expenseId: 567 }).success).toBe(false);
      expect(
        LineItemCreateSchema.safeParse({ expenseId: 567, unitCost: { amount: '1' } }).success
      ).toBe(false);
    });

    it('keeps the update input schema a plain object (hosted bridge reads .shape)', () => {
      expect(Object.keys(InvoiceUpdateInputSchema.shape)).toContain('addLines');
    });
  });

  describe('invoice_create', () => {
    function captureCreate() {
      const captured: { payload?: any } = {};
      mockClient.executeWithRetry.mockImplementation(async (_operation, apiCall) => {
        const client = {
          invoices: {
            create: vi.fn((payload: any) => {
              captured.payload = payload;
              return Promise.resolve(mockInvoiceCreateResponse({ customerId: 806 }));
            }),
          },
        };
        return apiCall(client);
      });
      return captured;
    }

    it('sends type 1 and expenseId for an expense line', async () => {
      const captured = captureCreate();

      await invoiceCreateTool.execute(
        { accountId: 'ABC123', customerId: 806, currencyCode: 'CAD', lines: [expenseLine] },
        mockClient as any
      );

      expect(captured.payload.lines[0]).toMatchObject({
        name: 'ABZ Creatives',
        type: 1,
        expenseId: 567,
        unitCost: { amount: '200.00', code: 'CAD' },
      });
    });

    it('maps to the documented wire shape (type 1, expenseid) through the SDK transform', async () => {
      const captured = captureCreate();

      await invoiceCreateTool.execute(
        {
          accountId: 'ABC123',
          customerId: 806,
          currencyCode: 'CAD',
          lines: [
            { name: 'Item1', qty: 1, unitCost: { amount: '100' } },
            expenseLine,
          ],
        },
        mockClient as any
      );

      const wire = JSON.parse(transformInvoiceRequest(captured.payload));
      expect(wire.invoice.lines[1]).toMatchObject({
        type: 1,
        expenseid: 567,
        name: 'ABZ Creatives',
        unit_cost: { amount: '200.00', code: 'CAD' },
      });
      // A normal line carries neither field (JSON drops undefined).
      expect(wire.invoice.lines[0]).not.toHaveProperty('type');
      expect(wire.invoice.lines[0]).not.toHaveProperty('expenseid');
    });

    it('passes an explicit type 0 through on a normal line', async () => {
      const captured = captureCreate();

      await invoiceCreateTool.execute(
        {
          accountId: 'ABC123',
          customerId: 806,
          lines: [{ name: 'Consulting', qty: 2, unitCost: { amount: '50' }, type: 0 }],
        },
        mockClient as any
      );

      expect(captured.payload.lines[0].type).toBe(0);
      expect(captured.payload.lines[0]).not.toHaveProperty('expenseId');
    });

    it('rejects an expense line missing expenseId before calling the API', async () => {
      const captured = captureCreate();

      await expect(
        invoiceCreateTool.execute(
          {
            accountId: 'ABC123',
            customerId: 806,
            lines: [{ name: 'X', qty: 1, unitCost: { amount: '1' }, type: 1 }],
          } as any,
          mockClient as any
        )
      ).rejects.toThrow();
      expect(captured.payload).toBeUndefined();
    });
  });

  describe('invoice_update', () => {
    const existingLines = [
      {
        lineId: 1,
        name: 'Consulting',
        description: 'June',
        qty: '2',
        unitCost: { amount: '150.00', code: 'USD' },
        taxName1: 'GST',
        taxAmount1: '5',
        taxName2: null,
        taxAmount2: null,
        type: 0,
        expenseId: 0,
      },
      {
        lineId: 2,
        name: 'Old vendor',
        description: 'Earlier expense',
        qty: '1',
        unitCost: { amount: '40.00', code: 'USD' },
        taxName1: null,
        taxAmount1: null,
        taxName2: null,
        taxAmount2: null,
        type: 1,
        expenseId: 444,
      },
    ];

    function captureUpdate(current: Record<string, unknown> = { lines: existingLines, currencyCode: 'USD' }) {
      const captured: { payload?: any; singleCalls: any[][]; updateCalls: number } = {
        singleCalls: [],
        updateCalls: 0,
      };
      mockClient.executeWithRetry.mockImplementation(async (_operation, apiCall) => {
        const client = {
          invoices: {
            single: vi.fn((...args: any[]) => {
              captured.singleCalls.push(args);
              return Promise.resolve({
                ok: true,
                data: { invoice: { id: 12345, createDate: new Date(2024, 5, 15), ...current } },
              });
            }),
            update: vi.fn((_accountId: string, _invoiceId: string, payload: any) => {
              captured.updateCalls += 1;
              captured.payload = payload;
              return Promise.resolve(mockInvoiceUpdateResponse(12345, {}));
            }),
          },
        };
        return apiCall(client);
      });
      return captured;
    }

    it('lines replaces: sends only the given lines, without reading the invoice', async () => {
      const captured = captureUpdate();

      await invoiceUpdateTool.execute(
        { accountId: 'ABC123', invoiceId: 12345, lines: [expenseLine] },
        mockClient as any
      );

      expect(captured.singleCalls).toHaveLength(0);
      expect(captured.payload.lines).toHaveLength(1);
      expect(captured.payload.lines[0]).toMatchObject({ type: 1, expenseId: 567 });
    });

    it('addLines keeps every existing line and appends the new ones', async () => {
      const captured = captureUpdate();

      await invoiceUpdateTool.execute(
        { accountId: 'ABC123', invoiceId: 12345, addLines: [expenseLine] },
        mockClient as any
      );

      expect(captured.singleCalls).toHaveLength(1);
      expect(captured.payload.lines).toHaveLength(3);
      expect(captured.payload.lines[0]).toEqual({
        name: 'Consulting',
        description: 'June',
        qty: 2,
        unitCost: { amount: '150.00', code: 'USD' },
        taxName1: 'GST',
        taxAmount1: '5',
        taxName2: null,
        taxAmount2: null,
        type: 0,
      });
      // The existing expense line keeps its link.
      expect(captured.payload.lines[1]).toMatchObject({ type: 1, expenseId: 444, name: 'Old vendor' });
      expect(captured.payload.lines[2]).toMatchObject({ type: 1, expenseId: 567, name: 'ABZ Creatives' });
    });

    it('addLines asks FreshBooks to include lines when reading the invoice', async () => {
      const captured = captureUpdate();

      await invoiceUpdateTool.execute(
        { accountId: 'ABC123', invoiceId: 12345, addLines: [expenseLine] },
        mockClient as any
      );

      const [accountId, invoiceId, queryBuilders] = captured.singleCalls[0];
      expect(accountId).toBe('ABC123');
      expect(invoiceId).toBe('12345');
      expect(queryBuilders).toHaveLength(1);
      expect(queryBuilders[0].build()).toContain('include[]=lines');
    });

    it('addLines produces the full line list on the wire', async () => {
      const captured = captureUpdate();

      await invoiceUpdateTool.execute(
        { accountId: 'ABC123', invoiceId: 12345, addLines: [expenseLine] },
        mockClient as any
      );

      const wire = JSON.parse(transformInvoiceRequest(captured.payload));
      expect(wire.invoice.lines.map((l: any) => l.expenseid)).toEqual([undefined, 444, 567]);
      expect(wire.invoice.lines.map((l: any) => l.type)).toEqual([0, 1, 1]);
    });

    it('addLines uses the invoice currency for lines without a code', async () => {
      const captured = captureUpdate({ lines: [], currencyCode: 'CAD' });

      await invoiceUpdateTool.execute(
        {
          accountId: 'ABC123',
          invoiceId: 12345,
          addLines: [{ ...expenseLine, unitCost: { amount: '200.00' } }],
        },
        mockClient as any
      );

      expect(captured.payload.lines).toHaveLength(1);
      expect(captured.payload.lines[0].unitCost).toEqual({ amount: '200.00', code: 'CAD' });
    });

    it('addLines refuses to update when the current lines cannot be read', async () => {
      const captured = captureUpdate({ currencyCode: 'USD' }); // no lines key

      await expect(
        invoiceUpdateTool.execute(
          { accountId: 'ABC123', invoiceId: 12345, addLines: [expenseLine] },
          mockClient as any
        )
      ).rejects.toThrow(/current lines/);
      expect(captured.updateCalls).toBe(0);
    });

    it('rejects lines and addLines together', async () => {
      const captured = captureUpdate();

      await expect(
        invoiceUpdateTool.execute(
          { accountId: 'ABC123', invoiceId: 12345, lines: [expenseLine], addLines: [expenseLine] },
          mockClient as any
        )
      ).rejects.toThrow(/not both/);
      expect(captured.updateCalls).toBe(0);
    });

    it('reads the invoice once when addLines and dueDate are both given', async () => {
      const captured = captureUpdate();

      await invoiceUpdateTool.execute(
        { accountId: 'ABC123', invoiceId: 12345, dueDate: '2024-07-15', addLines: [expenseLine] },
        mockClient as any
      );

      expect(captured.singleCalls).toHaveLength(1);
      expect(captured.payload.dueOffsetDays).toBe(30);
      expect(captured.payload.lines).toHaveLength(3);
    });

    it('does not read the invoice or touch lines when neither is given', async () => {
      const captured = captureUpdate();

      await invoiceUpdateTool.execute(
        { accountId: 'ABC123', invoiceId: 12345, notes: 'hi' },
        mockClient as any
      );

      expect(captured.singleCalls).toHaveLength(0);
      expect(captured.payload).not.toHaveProperty('lines');
    });

    it('defaults missing fields on an existing line defensively', async () => {
      const captured = captureUpdate({
        lines: [{ name: null, qty: null, unitCost: null, type: null, expenseId: null }],
      });

      await invoiceUpdateTool.execute(
        { accountId: 'ABC123', invoiceId: 12345, addLines: [expenseLine] },
        mockClient as any
      );

      expect(captured.payload.lines[0]).toEqual({
        name: '',
        description: '',
        qty: 1,
        unitCost: { amount: '0', code: 'USD' },
        taxName1: null,
        taxAmount1: null,
        taxName2: null,
        taxAmount2: null,
      });
    });

    it('falls back to qty 1 when an existing qty is not numeric', async () => {
      const captured = captureUpdate({
        lines: [{ ...existingLines[0], qty: 'abc' }],
        currencyCode: 'USD',
      });

      await invoiceUpdateTool.execute(
        { accountId: 'ABC123', invoiceId: 12345, addLines: [expenseLine] },
        mockClient as any
      );

      expect(captured.payload.lines[0].qty).toBe(1);
    });
  });
});
