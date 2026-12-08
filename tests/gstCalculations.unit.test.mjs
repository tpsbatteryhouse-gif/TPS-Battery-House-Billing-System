import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  roundToTwoDecimals,
  calculateLineItem,
  calculateInvoiceTotals,
  validateInvoiceFinancials,
  validateInvoiceBeforePrint,
  verifyInvoiceFinancialConsistency,
} from '../src/utils/gstCalculations.js';
import { normalizeInvoiceItem, PRODUCT_CATEGORIES } from '../src/utils/categories.js';

describe('GST & Money Calculations Unit Tests', () => {
  describe('Tax-Exclusive Default & Pricing', () => {
    it('defaults isTaxInclusive to false in normalizeInvoiceItem', () => {
      const normalized = normalizeInvoiceItem({
        name: 'Exide 150Ah Battery',
        rate: 10000,
        qty: 1,
        gstRate: 28,
      });
      assert.equal(normalized.isTaxInclusive, false);
    });

    it('calculates tax-exclusive intra-state GST correctly', () => {
      const line = calculateLineItem(
        { name: 'Battery', rate: 10000, qty: 1, gstRate: 28, isTaxInclusive: false },
        false
      );
      assert.equal(line.taxableValue, 10000);
      assert.equal(line.cgstRate, 14);
      assert.equal(line.sgstRate, 14);
      assert.equal(line.cgstAmount, 1400);
      assert.equal(line.sgstAmount, 1400);
      assert.equal(line.igstAmount, 0);
      assert.equal(line.totalGstAmount, 2800);
      assert.equal(line.lineTotal, 12800);
    });

    it('calculates tax-inclusive reverse GST when isTaxInclusive is true', () => {
      const line = calculateLineItem(
        { name: 'Inverter', rate: 1180, qty: 1, gstRate: 18, isTaxInclusive: true },
        false
      );
      assert.equal(line.taxableValue, 1000);
      assert.equal(line.cgstAmount, 90);
      assert.equal(line.sgstAmount, 90);
      assert.equal(line.totalGstAmount, 180);
      assert.equal(line.lineTotal, 1180);
    });
  });

  describe('Pre-tax additionalDiscount & Post-tax scrapDiscount', () => {
    it('applies additionalDiscount proportionally BEFORE tax and updates hsnSummary consistently', () => {
      const invoice = {
        customer: { name: 'Test Buyer', stateCode: '32' },
        items: [
          {
            name: 'Battery A',
            category: PRODUCT_CATEGORIES.BATTERY,
            hsn: '8507',
            qty: 1,
            rate: 1000,
            gstRate: 28,
            isTaxInclusive: false,
          },
          {
            name: 'Inverter B',
            category: PRODUCT_CATEGORIES.INVERTER,
            hsn: '8504',
            qty: 1,
            rate: 1000,
            gstRate: 18,
            isTaxInclusive: false,
          },
        ],
        additionalDiscount: 200,
        scrapExchange: { enabled: false, amount: 0 },
      };

      const totals = calculateInvoiceTotals(invoice, '32');

      // 1000 and 1000 -> 100 discount each -> 900 taxable each
      assert.equal(totals.extraDiscount, 200);
      assert.equal(totals.totalTaxableValue, 1800);

      // Battery: 900 * 14% = 126 CGST + 126 SGST = 252
      // Inverter: 900 * 9% = 81 CGST + 81 SGST = 162
      assert.equal(totals.totalCgst, 207);
      assert.equal(totals.totalSgst, 207);
      assert.equal(totals.totalTax, 414);
      assert.equal(totals.totalGross, 2214);
      assert.equal(totals.subtotalAfterDeductions, 2214);
      assert.equal(totals.netPayable, 2214);

      const hsnTaxSum = roundToTwoDecimals(
        totals.hsnSummary.reduce((sum, h) => sum + h.totalTax, 0)
      );
      assert.equal(hsnTaxSum, totals.totalTax);
      const hsnTaxableSum = roundToTwoDecimals(
        totals.hsnSummary.reduce((sum, h) => sum + h.taxableValue, 0)
      );
      assert.equal(hsnTaxableSum, totals.totalTaxableValue);
    });

    it('caps additionalDiscount at pre-discount taxable total', () => {
      const invoice = {
        customer: { name: 'Test Buyer', stateCode: '32' },
        items: [
          { name: 'Item', qty: 1, rate: 500, gstRate: 18, isTaxInclusive: false },
        ],
        additionalDiscount: 9999,
      };
      const totals = calculateInvoiceTotals(invoice, '32');
      assert.equal(totals.extraDiscount, 500);
      assert.equal(totals.totalTaxableValue, 0);
      assert.equal(totals.totalTax, 0);
      assert.equal(totals.totalGross, 0);
      assert.equal(totals.netPayable, 0);
    });

    it('deducts scrapDiscount AFTER tax without reducing taxable value or GST', () => {
      const invoice = {
        customer: { name: 'Test Buyer', stateCode: '32' },
        items: [
          { name: 'Battery', qty: 1, rate: 10000, gstRate: 28, isTaxInclusive: false },
        ],
        additionalDiscount: 0,
        scrapExchange: { enabled: true, amount: 2500 },
      };

      const totals = calculateInvoiceTotals(invoice, '32');
      assert.equal(totals.totalTaxableValue, 10000);
      assert.equal(totals.totalTax, 2800);
      assert.equal(totals.totalGross, 12800);
      assert.equal(totals.scrapDiscount, 2500);
      assert.equal(totals.subtotalAfterDeductions, 10300);
      assert.equal(totals.netPayable, 10300);
    });
  });

  describe('Per-line 2-decimal rounding & HSN consistency', () => {
    it('guarantees taxableValue + cgst + sgst === lineTotal and hsnSummary.totalTax === totals.totalTax', () => {
      const invoice = {
        customer: { name: 'Buyer', stateCode: '32' },
        items: [
          { name: 'A', hsn: '8507', qty: 3, rate: 333.33, gstRate: 28, isTaxInclusive: true },
          { name: 'B', hsn: '8507', qty: 2, rate: 777.77, gstRate: 28, isTaxInclusive: false },
          { name: 'C', hsn: '8504', qty: 1, rate: 123.45, gstRate: 18, isTaxInclusive: true },
        ],
        additionalDiscount: 77.77,
      };

      const totals = calculateInvoiceTotals(invoice, '32');
      for (const item of totals.computedItems) {
        const componentSum = roundToTwoDecimals(
          item.taxableValue + item.cgstAmount + item.sgstAmount + item.igstAmount
        );
        assert.equal(componentSum, item.lineTotal);
        assert.equal(
          roundToTwoDecimals(item.cgstAmount + item.sgstAmount + item.igstAmount),
          item.totalGstAmount
        );
      }

      const hsnTaxSum = roundToTwoDecimals(
        totals.hsnSummary.reduce((sum, h) => sum + h.totalTax, 0)
      );
      assert.equal(hsnTaxSum, totals.totalTax);
    });
  });

  describe('Floating-point drift & rupee round-off', () => {
    it('avoids IEEE 754 drift on 0.70 - 0.20 = 0.50 and rounds to 1', () => {
      const invoice = {
        customer: { name: 'Buyer', stateCode: '32' },
        items: [
          { name: 'Item', qty: 1, rate: 0.70, gstRate: 0, isTaxInclusive: false },
        ],
        scrapExchange: { enabled: true, amount: 0.20 },
      };

      const totals = calculateInvoiceTotals(invoice, '32');
      assert.equal(totals.subtotalAfterDeductions, 0.5);
      assert.equal(totals.roundOff, 0.5);
      assert.equal(totals.netPayable, 1);
    });

    it('computes auto integer rupee round-off and roundOff display sign', () => {
      const invoiceDown = {
        customer: { name: 'Buyer', stateCode: '32' },
        items: [{ name: 'Item', qty: 1, rate: 100.40, gstRate: 0, isTaxInclusive: false }],
      };
      const tDown = calculateInvoiceTotals(invoiceDown, '32');
      assert.equal(tDown.roundOff, -0.4);
      assert.equal(tDown.netPayable, 100);

      const invoiceUp = {
        customer: { name: 'Buyer', stateCode: '32' },
        items: [{ name: 'Item', qty: 1, rate: 100.60, gstRate: 0, isTaxInclusive: false }],
      };
      const tUp = calculateInvoiceTotals(invoiceUp, '32');
      assert.equal(tUp.roundOff, 0.4);
      assert.equal(tUp.netPayable, 101);
    });

    it('clamps manual roundOff to -subtotalAfterDeductions when net would go negative', () => {
      const invoice = {
        customer: { name: 'Buyer', stateCode: '32' },
        items: [{ name: 'Item', qty: 1, rate: 50, gstRate: 0, isTaxInclusive: false }],
        roundOffManual: -100,
      };
      const totals = calculateInvoiceTotals(invoice, '32');
      assert.equal(totals.subtotalAfterDeductions, 50);
      assert.equal(totals.roundOff, -50);
      assert.equal(totals.netPayable, 0);
      assert.equal(roundToTwoDecimals(totals.subtotalAfterDeductions + totals.roundOff), totals.netPayable);
    });
  });

  describe('Zero gstRate & zero qty handling', () => {
    it('preserves gstRate = 0 without falling back to default slab', () => {
      const normalized = normalizeInvoiceItem({
        name: 'Exempt Item',
        qty: 2,
        rate: 500,
        gstRate: 0,
      });
      assert.equal(normalized.gstRate, 0);

      const line = calculateLineItem(normalized, false);
      assert.equal(line.gstRate, 0);
      assert.equal(line.totalGstAmount, 0);
      assert.equal(line.lineTotal, 1000);
    });

    it('preserves qty = 0 in normalizeInvoiceItem without turning it into 1', () => {
      const normalized = normalizeInvoiceItem({
        name: 'Zero Qty Item',
        qty: 0,
        rate: 500,
        gstRate: 18,
      });
      assert.equal(normalized.qty, 0);

      const line = calculateLineItem(normalized, false);
      assert.equal(line.qty, 0);
      assert.equal(line.taxableValue, 0);
      assert.equal(line.lineTotal, 0);
    });
  });

  describe('Validation & Edge Cases (negative, >100% discount, large amounts)', () => {
    it('clamps negative scrapDiscount and additionalDiscount to 0 in calculateInvoiceTotals', () => {
      const invoice = {
        customer: { name: 'Buyer', stateCode: '32' },
        items: [{ name: 'Item', qty: 1, rate: 1000, gstRate: 18, isTaxInclusive: false }],
        additionalDiscount: -500,
        scrapExchange: { enabled: true, amount: -200 },
      };
      const totals = calculateInvoiceTotals(invoice, '32');
      assert.equal(totals.extraDiscount, 0);
      assert.equal(totals.scrapDiscount, 0);
      assert.equal(totals.netPayable, 1180);
    });

    it('rejects item discount > line gross even when rate === 0', () => {
      const invalidInvoice = {
        customer: { name: 'Buyer', stateCode: '32' },
        items: [{ name: 'Free Service', qty: 1, rate: 0, discount: 10, gstRate: 18 }],
      };
      assert.throws(() => validateInvoiceFinancials(invalidInvoice), /cannot exceed line subtotal/i);

      const printCheck = validateInvoiceBeforePrint(invalidInvoice);
      assert.equal(printCheck.isValid, false);
      assert.ok(printCheck.errors.some((e) => /discount/i.test(e)));
    });

    it('rejects additionalDiscount exceeding pre-discount taxable total', () => {
      const invalidInvoice = {
        customer: { name: 'Buyer', stateCode: '32' },
        items: [{ name: 'Item', qty: 1, rate: 1000, gstRate: 18, isTaxInclusive: false }],
        additionalDiscount: 1001,
      };
      assert.throws(() => validateInvoiceFinancials(invalidInvoice), /cannot exceed total taxable value/i);

      const printCheck = validateInvoiceBeforePrint(invalidInvoice);
      assert.equal(printCheck.isValid, false);
      assert.ok(printCheck.errors.some((e) => /discount/i.test(e)));
    });

    it('handles large amounts (1e7 * 1e5) without NaN or precision failure', () => {
      const invoice = {
        customer: { name: 'Enterprise', stateCode: '32' },
        items: [{ name: 'Mega Order', qty: 1e5, rate: 1e7, gstRate: 18, isTaxInclusive: false }],
      };
      const totals = calculateInvoiceTotals(invoice, '32');
      assert.equal(Number.isFinite(totals.totalTaxableValue), true);
      assert.equal(totals.totalTaxableValue, 1e12);
      assert.equal(totals.totalCgst, 9e10);
      assert.equal(totals.totalSgst, 9e10);
      assert.equal(totals.netPayable, 1.18e12);
    });
  });

  describe('Inter-state IGST vs Intra-state CGST/SGST', () => {
    it('computes IGST for inter-state and CGST+SGST for intra-state', () => {
      const baseInvoice = {
        customer: { name: 'Buyer', stateCode: '29' }, // Karnataka
        items: [{ name: 'Solar Panel', hsn: '8541', qty: 2, rate: 10000, gstRate: 12, isTaxInclusive: false }],
      };

      const interTotals = calculateInvoiceTotals(baseInvoice, '32'); // Business in Kerala (32)
      assert.equal(interTotals.isInterstate, true);
      assert.equal(interTotals.totalIgst, 2400);
      assert.equal(interTotals.totalCgst, 0);
      assert.equal(interTotals.totalSgst, 0);
      assert.equal(interTotals.totalTax, 2400);
      assert.equal(interTotals.netPayable, 22400);

      const intraInvoice = { ...baseInvoice, customer: { name: 'Buyer', stateCode: '32' } };
      const intraTotals = calculateInvoiceTotals(intraInvoice, '32');
      assert.equal(intraTotals.isInterstate, false);
      assert.equal(intraTotals.totalIgst, 0);
      assert.equal(intraTotals.totalCgst, 1200);
      assert.equal(intraTotals.totalSgst, 1200);
      assert.equal(intraTotals.totalTax, 2400);
      assert.equal(intraTotals.netPayable, 22400);

      const consistency = verifyInvoiceFinancialConsistency(interTotals ? baseInvoice : intraInvoice, '32');
      assert.equal(consistency.isValid, true);
      assert.equal(consistency.authoritativeNetPayable, 22400);
    });
  });
});
