import type { Customer, CustomerTier, Invoice, Payment } from "../types";
import { isShopId } from "./shops";
import { getPaymentTermsLabel } from "./settings";
const numberOrZero = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};
const wholeAmount = (value: unknown) => Math.ceil(numberOrZero(value));
const MEDICAL_PAYMENT_TERMS = "15 day credit";
const getPaymentTermsForTier = (tier: CustomerTier) =>
  getPaymentTermsLabel(tier);

export const mapCustomerDoc = (
  id: string,
  data: Record<string, unknown>,
): Customer => {
  const tier = (data.tier as CustomerTier) || "Tier 4";

  return {
    id,
    name: String(data.name || ""),
    deliveryLocation: data.deliveryLocation as Customer['deliveryLocation'],
    mobile: String(data.mobile || ""),
    area: String(data.area || ""),
    customerType: data.customerType === "medical" ? "medical" : "customer",
    branchId:
      data.branchId === "MASKI" || data.branchId === "SINDHANUR"
        ? data.branchId
        : undefined,
    tier,
    // Old balance from before this ERP started. Missing legacy documents safely read as zero.
    previousOutstandingAmount: Math.max(0, wholeAmount(data.previousOutstandingAmount)),
    advanceBalance: Math.max(0, wholeAmount(data.advanceBalance)),
    totalOutstandingAmount:
      data.totalOutstandingAmount === undefined
        ? undefined
        : wholeAmount(data.totalOutstandingAmount),
    invoiceOutstandingAmount:
      data.invoiceOutstandingAmount === undefined
        ? undefined
        : wholeAmount(data.invoiceOutstandingAmount),
    openingBalanceOutstandingAmount:
      data.openingBalanceOutstandingAmount === undefined
        ? undefined
        : wholeAmount(data.openingBalanceOutstandingAmount),
    latestOutstandingInvoiceId: data.latestOutstandingInvoiceId
      ? String(data.latestOutstandingInvoiceId)
      : undefined,
    overdueAmount:
      data.overdueAmount === undefined
        ? undefined
        : wholeAmount(data.overdueAmount),
    financialSummaryUpdatedAt: data.financialSummaryUpdatedAt
      ? String(data.financialSummaryUpdatedAt)
      : undefined,
    paymentTerms: String(
      data.paymentTerms ||
        (data.customerType === "medical"
          ? MEDICAL_PAYMENT_TERMS
          : getPaymentTermsLabel(tier)),
    ),
    notes: String(data.notes || ""),
    status: data.status ? String(data.status) : "",
    createdAt: String(data.createdAt || ""),
    updatedAt: data.updatedAt ? String(data.updatedAt) : undefined,
  };
};

export const mapInvoiceDoc = (
  id: string,
  data: Record<string, unknown>,
): Invoice => {
  const salesAmount = wholeAmount(data.salesAmount ?? data.totalSales);
  const costAmount = wholeAmount(data.costAmount);
  const transportAmount = wholeAmount(data.transportAmount);
  const totalCost = wholeAmount(
    data.totalCost ?? costAmount + transportAmount,
  );
  const totalProfit = wholeAmount(data.totalProfit ?? salesAmount - totalCost);
  const lateChargeEvents = Array.isArray(data.lateChargeEvents)
    ? (data.lateChargeEvents as NonNullable<Invoice['lateChargeEvents']>).map((event) => ({
      ...event,
      baseAmount: wholeAmount(event.baseAmount),
      amount: wholeAmount(event.amount)
    }))
    : [];

  return {
    id,
    invoiceNumber: String(data.invoiceNumber || ""),
    customerId: String(data.customerId || ""),
    customerName: String(data.customerName || ""),
    lateChargePolicy: data.lateChargePolicy as Invoice["lateChargePolicy"],
    lateChargeEvents,
    lateChargesTotal: wholeAmount(data.lateChargesTotal),
    nextLateChargeDate: data.nextLateChargeDate ? String(data.nextLateChargeDate) : null,
    deliveryRequired: data.deliveryRequired === true,
    deliveryDetails: data.deliveryDetails
      ? (data.deliveryDetails as Invoice["deliveryDetails"])
      : null,
    deliveryRevision: Number(data.deliveryRevision ?? 0),
    invoiceType: data.invoiceType ? String(data.invoiceType) : undefined,
    recordStatus: data.status ? String(data.status) : undefined,
    isOpeningBalance: data.isOpeningBalance === true,
    date: String(data.date || data.invoiceDate || ""),
    dueDate: String(data.dueDate || ""),
    pcPolicyVersionAtInvoice:
      data.pcPolicyVersionAtInvoice === undefined
        ? undefined
        : Math.max(0, Math.round(numberOrZero(data.pcPolicyVersionAtInvoice))),
    medicalReward: data.medicalReward as Invoice["medicalReward"],
    tierAtInvoice: data.tierAtInvoice as CustomerTier | undefined,
    pcPercentageAtInvoice:
      data.pcPercentageAtInvoice === undefined
        ? undefined
        : numberOrZero(data.pcPercentageAtInvoice),
    creditDaysAtInvoice:
      data.creditDaysAtInvoice === undefined
        ? undefined
        : numberOrZero(data.creditDaysAtInvoice),
    bufferDaysAtInvoice:
      data.bufferDaysAtInvoice === undefined
        ? undefined
        : numberOrZero(data.bufferDaysAtInvoice),
    savedDueDate: data.savedDueDate ? String(data.savedDueDate) : undefined,
    finalPcCutoffDate: data.finalPcCutoffDate
      ? String(data.finalPcCutoffDate)
      : undefined,
    termsEstimated: data.termsEstimated === true,
    salesAmount,
    costAmount,
    transportAmount,
    totalSales: wholeAmount(data.totalSales ?? salesAmount),
    totalCost,
    totalProfit,
    salesStaffEmail: data.salesStaffEmail
      ? String(data.salesStaffEmail)
      : undefined,
    salesStaffName: data.salesStaffName
      ? String(data.salesStaffName)
      : undefined,
    salesStaffDirectoryToken: data.salesStaffDirectoryToken
      ? String(data.salesStaffDirectoryToken)
      : undefined,
    customerBalanceBeforeInvoice:
      data.customerBalanceBeforeInvoice === undefined
        ? undefined
        : Math.max(0, wholeAmount(data.customerBalanceBeforeInvoice)),
    customerBalanceAfterInvoice:
      data.customerBalanceAfterInvoice === undefined
        ? undefined
        : Math.max(0, wholeAmount(data.customerBalanceAfterInvoice)),
    notes: String(data.notes || ""),
    createdAt: String(data.createdAt || ""),
    updatedAt: data.updatedAt ? String(data.updatedAt) : undefined,
    shopId: isShopId(data.shopId) ? data.shopId : undefined,
    branchSystemVersion:
      data.branchSystemVersion === undefined
        ? undefined
        : numberOrZero(data.branchSystemVersion),
  };
};

export const mapPaymentDoc = (
  id: string,
  data: Record<string, unknown>,
): Payment => {
  const amount = Math.max(0, wholeAmount(data.amount ?? data.amountReceived));
  const amountAppliedToInvoice =
    data.amountAppliedToInvoice === undefined
      ? amount
      : Math.max(0, wholeAmount(data.amountAppliedToInvoice));
  const paymentKind =
    data.paymentKind === "advance_application"
      ? "advance_application"
      : "receipt";

  return {
    id,
    invoiceId: String(data.invoiceId || ""),
    invoiceNumber: String(data.invoiceNumber || ""),
    customerId: String(data.customerId || ""),
    customerName: String(data.customerName || ""),
    date: String(data.date || data.paymentDate || ""),
    pcPolicyVersionAtPayment:
      data.pcPolicyVersionAtPayment === undefined
        ? undefined
        : Math.max(0, Math.round(numberOrZero(data.pcPolicyVersionAtPayment))),
    amount,
    amountAppliedToInvoice,
    advanceCreatedAmount:
      data.advanceCreatedAmount === undefined && paymentKind === "receipt"
        ? Math.max(0, amount - amountAppliedToInvoice)
        : Math.max(0, wholeAmount(data.advanceCreatedAmount)),
    advanceAppliedAmount: Math.max(0, wholeAmount(data.advanceAppliedAmount)),
    paymentKind,
    amountUsedForOldBalance: wholeAmount(data.amountUsedForOldBalance),
    oldBalanceBeforePayment: wholeAmount(data.oldBalanceBeforePayment),
    oldBalanceAfterPayment: wholeAmount(data.oldBalanceAfterPayment),
    splitPaymentGroupId: data.splitPaymentGroupId
      ? String(data.splitPaymentGroupId)
      : undefined,
    splitPaymentTotalAmount:
      data.splitPaymentTotalAmount === undefined
        ? undefined
        : wholeAmount(data.splitPaymentTotalAmount),
    splitPaymentPart:
      data.splitPaymentPart === undefined
        ? undefined
        : numberOrZero(data.splitPaymentPart),
    splitPaymentCount:
      data.splitPaymentCount === undefined
        ? undefined
        : numberOrZero(data.splitPaymentCount),
    cashDiscount: Math.max(0, wholeAmount(data.cashDiscount)),
    mode: (data.mode as Payment["mode"]) || "Cash",
    notes: String(data.notes || ""),
    createdAt: String(data.createdAt || ""),
    updatedAt: data.updatedAt ? String(data.updatedAt) : undefined,
    shopId: isShopId(data.shopId) ? data.shopId : undefined,
    branchSystemVersion:
      data.branchSystemVersion === undefined
        ? undefined
        : numberOrZero(data.branchSystemVersion),
    affectsShopCash:
      data.affectsShopCash === undefined
        ? undefined
        : data.affectsShopCash === true,
    collectorUid: typeof data.collectorUid === 'string' ? data.collectorUid : undefined,
    collectorRole: data.collectorRole === 'Staff' ? 'Staff' : data.collectorRole === 'Admin' ? 'Admin' : undefined,
    cashSyncedAmount:
      data.cashSyncedAmount === undefined
        ? undefined
        : Math.max(0, wholeAmount(data.cashSyncedAmount)),
  };
};
