import type { AppSettings, Customer, Invoice, Payment } from '../types';
import { invoiceReceivableAmount } from './invoiceCharges';
import { getInvoicePaymentEffect, getPendingAmount } from './paymentUtils';
import { getEffectiveInvoiceDueDate } from './settings';

/** Canonical Collections balances: also exported to Salesapp by the CISapp worker. */
export function buildCollectionRows(customers: Customer[], invoices: Invoice[], payments: Payment[], settings: AppSettings, today: string) {
    const paymentsByInvoiceId = payments.reduce((totals, payment) => {
      totals.set(payment.invoiceId, (totals.get(payment.invoiceId) ?? 0) + getInvoicePaymentEffect(payment));
      return totals;
    }, new Map<string, number>());
    return customers
      .map((customer) => {
        const paymentDates = payments
          .filter((payment) => payment.customerId === customer.id && Boolean(payment.date))
          .map((payment) => payment.date)
          .sort();
        const lastPaymentDate = paymentDates[paymentDates.length - 1];
        const notYetDueAmount = invoices
          .filter((invoice) => invoice.customerId === customer.id)
          .filter((invoice) => getEffectiveInvoiceDueDate(invoice.date, invoice.dueDate, customer.tier, settings) >= today)
          .reduce((sum, invoice) => sum + getPendingAmount(invoiceReceivableAmount(invoice), paymentsByInvoiceId.get(invoice.id) ?? 0), 0);
        return {
          customer,
          outstandingAmount: Math.max(0, (customer.totalOutstandingAmount ?? 0) - notYetDueAmount),
          lastPaymentDate,
          lastPaymentDays: lastPaymentDate ? Math.max(0, Math.floor((Date.parse(today + 'T00:00:00Z') - Date.parse(lastPaymentDate + 'T00:00:00Z')) / 86400000)) : undefined
        };
      })
      .filter((row) => row.outstandingAmount > 0)
      .sort((left, right) => right.outstandingAmount - left.outstandingAmount || left.customer.name.localeCompare(right.customer.name));
}
