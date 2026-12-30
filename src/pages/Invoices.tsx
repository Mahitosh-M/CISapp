import AdminExplanation from '../components/AdminExplanation';
import TroikaaCoins from '../components/TroikaaCoins';
import {calculateInvoiceApcInfo} from '../utils/customerPortal';
import {invoiceReceivableAmount} from '../utils/invoiceCharges';
import { Link } from 'react-router-dom';
import { Truck, ArrowRight } from 'lucide-react';
import DeliveryDialog, { type DeliveryTarget } from '../components/DeliveryDialog';
import { getShopCode } from '../utils/shops';
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import SectionHeader from '../components/SectionHeader';
import { useAuth } from '../contexts/AuthContext';
import {useSharedCustomerData} from '../hooks/useSharedCustomerData';
import { useIsMobile } from '../hooks/useIsMobile';
import {
  calculateDueDate,
  createPayment,
  createInvoice,
  deleteInvoiceRecord,
  getAppSettings,
  getInvoicesByCustomerId,
  getNextInvoiceNumber,
  getPaymentsByInvoiceId,
  getPaymentsByCustomerId,
  getPaymentsByInvoiceIds,
  updateInvoiceRecord,
  updatePaymentRecord
} from '../services/firestoreService';
import { getSalesappBranchStaff, type SalesStaffDirectoryEntry } from '../services/salesappDirectory';
import { getCustomerCreditSummary } from '../services/creditService';
import { recalculateCustomerDerivedData } from '../services/derivedDataService';
import type { AppSettings, Customer, CustomerCreditSummary, Invoice, InvoiceFormData, Payment, PaymentMode, ShopId } from '../types';
import { formatCustomerSelectLabel, withCurrentCustomerNames } from '../utils/customerLabels';
import { getTodayDateString } from '../utils/dateUtils';
import { formatDate, formatMoney, formatShortDate } from '../utils/formatters';
import { formatPc } from '../utils/loyalty';
import { latestEntriesNotice, latestFiveScrollStyle } from '../utils/listDisplay';
import { getInvoiceDisplayNumber, isOpeningBalanceInvoice } from '../utils/openingBalance';
import { buildInvoiceBalanceCheckpoints } from '../utils/customerOutstanding';
import { getInvoicePaymentEffect, getPendingAmount } from '../utils/paymentUtils';
import { summarizePaymentSaveResults, type PaymentSaveResultLike } from '../utils/paymentSaveResult';
import { DEFAULT_SETTINGS, getEffectiveInvoiceDueDate } from '../utils/settings';
import { BRANCH_SYSTEM_VERSION, getAssignedStaffShopId, getShopName, isBranchAwareRecord, isShopId, SHOP_OPTIONS } from '../utils/shops';

const buildEmptyInvoiceForm = (): InvoiceFormData => ({
  customerId: '',
  customerName: '',
  date: getTodayDateString(),
  dueDate: getTodayDateString(),
  salesAmount: 0,
  costAmount: 0,
  transportAmount: 0,
  totalSales: 0,
  totalCost: 0,
  totalProfit: 0,
  notes: ''
});

const LIST_PAGE_SIZE = 1;
const CUSTOMER_LIST_PAGE_SIZE = 3;
const LOAD_MORE_PAGE_SIZE = 5;
const invoiceCreationPaymentNote = 'Payment entered during invoice creation';

const getInvoiceNumberRank = (invoiceNumber: string) => {
  const match = invoiceNumber.match(/(\d+)(?!.*\d)/);
  return match ? Number(match[1]) : 0;
};

const sortByLatestInvoiceNumber = <T extends { invoiceNumber: string }>(rows: T[]) => {
  return [...rows].sort((left, right) => {
    const numberDifference = getInvoiceNumberRank(right.invoiceNumber) - getInvoiceNumberRank(left.invoiceNumber);
    return numberDifference || right.invoiceNumber.localeCompare(left.invoiceNumber);
  });
};

const escapeHtml = (value: string | number) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const getDaysBetweenDateStrings = (fromDate: string, toDate: string) => {
  const fromTime = new Date(`${fromDate}T00:00:00`).getTime();
  const toTime = new Date(`${toDate}T00:00:00`).getTime();
  if (!Number.isFinite(fromTime) || !Number.isFinite(toTime)) return 0;
  return Math.ceil((toTime - fromTime) / (24 * 60 * 60 * 1000));
};

const formatWhatsAppPhoneNumber = (mobile: string) => {
  const digits = mobile.replace(/\D/g, '');

  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  if (digits.length >= 11 && digits.length <= 15 && !digits.startsWith('0')) return digits;

  return '';
};

const formatReminderAmount = (amount: number) => {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.max(0, Math.round(amount)));
};

const Invoices = () => {
  const {getCustomers,getInvoices}=useSharedCustomerData();
  const [deliveryRequested, setDeliveryRequested] = useState(false);
  const [deliveryTarget, setDeliveryTarget] = useState<DeliveryTarget | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [storedInvoices, setInvoices] = useState<Invoice[]>([]);
  const invoices = useMemo(() => withCurrentCustomerNames(storedInvoices, customers), [storedInvoices, customers]);
  const [storedPayments, setPayments] = useState<Payment[]>([]);
  const payments = useMemo(() => withCurrentCustomerNames(storedPayments, customers), [storedPayments, customers]);
  const [salesStaff, setSalesStaff] = useState<SalesStaffDirectoryEntry[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [nextInvoiceNumber, setNextInvoiceNumber] = useState('INV-0001');
  const [formData, setFormData] = useState<InvoiceFormData>(buildEmptyInvoiceForm());
  const [selectedCreditSummary, setSelectedCreditSummary] = useState<CustomerCreditSummary>();
  const [loadingCreditLimit, setLoadingCreditLimit] = useState(false);
  const creditRequestRef = useRef(0);
  const [sameDayPaymentAmount, setSameDayPaymentAmount] = useState(0);
  const [sameDayCashDiscount, setSameDayCashDiscount] = useState(0);
  const [sameDayPaymentMode, setSameDayPaymentMode] = useState<PaymentMode>('Cash');
  const [sameDayPaymentAlreadyAccounted, setSameDayPaymentAlreadyAccounted] = useState(false);
  const [editingInvoiceId, setEditingInvoiceId] = useState('');
  const [searchText, setSearchText] = useState('');
  const [customerFilter, setCustomerFilter] = useState('all');
  const [invoiceLimit, setInvoiceLimit] = useState(LIST_PAGE_SIZE);
  const [showFullCustomerRecords, setShowFullCustomerRecords] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [warning, setWarning] = useState('');
  const [error, setError] = useState('');
  const { canDeleteRecords, userProfile } = useAuth();
  const isMobile = useIsMobile();
  const auditUser = {
    userId: userProfile?.uid,
    userEmail: userProfile?.email,
    role: userProfile?.role,
    shopId: userProfile?.shopId
  };
  const assignedStaffShopId = getAssignedStaffShopId(userProfile);
  const isAdmin = userProfile?.role === 'Admin';
  const selectedInvoiceCustomer = customers.find(customer => customer.id === formData.customerId);
  const formIsBranchAware = isBranchAwareRecord(formData);
  const transactionShopId = assignedStaffShopId ?? (isShopId(formData.shopId) ? formData.shopId : undefined);
  const editingInvoice = editingInvoiceId ? invoices.find((invoice) => invoice.id === editingInvoiceId) : undefined;
  const editingOpeningBalance = Boolean(editingInvoice && isOpeningBalanceInvoice(editingInvoice));
  const editingInvoiceCreationPayment = editingInvoice
    ? payments.find((payment) => payment.invoiceId === editingInvoice.id && payment.notes === invoiceCreationPaymentNote)
    : undefined;
  const sameDayPaymentShopId = isBranchAwareRecord(editingInvoiceCreationPayment)
    ? editingInvoiceCreationPayment.shopId
    : transactionShopId;
  const adminNeedsSameDayPaymentShop = isAdmin
    && Boolean(editingInvoiceId)
    && sameDayPaymentAmount > 0
    && !editingInvoiceCreationPayment;

  const loadData = async () => {
    try {
      setLoading(true);
      setError('');

      const invoiceRead =
        customerFilter === 'all'
          ? getInvoices({ limitCount: invoiceLimit, sortBy: 'invoiceNumber' })
          : showFullCustomerRecords
            ? getInvoicesByCustomerId(customerFilter)
            : getInvoicesByCustomerId(customerFilter, { limitCount: invoiceLimit, sortBy: 'invoiceNumber' });

      const [customerRows, invoiceRows, invoiceNumber, appSettings] = await Promise.all([
        getCustomers(),
        invoiceRead,
        getNextInvoiceNumber(),
        getAppSettings()
      ]);
      const paymentRows = customerFilter !== 'all' && showFullCustomerRecords
        ? await getPaymentsByCustomerId(customerFilter)
        : await getPaymentsByInvoiceIds(invoiceRows.map((invoice) => invoice.id));

      setCustomers(customerRows);
      setInvoices(invoiceRows);
      setPayments(paymentRows);
      setNextInvoiceNumber(invoiceNumber);
      setSettings(appSettings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load invoice data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [customerFilter, invoiceLimit, showFullCustomerRecords]);
  useEffect(() => { const branch = (assignedStaffShopId ?? formData.shopId) === 'SHOP_S' ? 'SINDHANUR' : (assignedStaffShopId ?? formData.shopId) === 'SHOP_A' ? 'MASKI' : undefined; if (!branch) { setSalesStaff([]); return; } void getSalesappBranchStaff(branch).then(setSalesStaff).catch(() => setSalesStaff([])); }, [assignedStaffShopId, formData.shopId]);

  const handleCustomerFilterChange = (value: string) => {
    setShowFullCustomerRecords(false);
    setInvoiceLimit(value === 'all' ? LIST_PAGE_SIZE : CUSTOMER_LIST_PAGE_SIZE);
    setCustomerFilter(value);
  };

  const getPaidAmount = (invoiceId: string) => {
    return payments
      .filter((payment) => payment.invoiceId === invoiceId)
      .reduce((sum, payment) => sum + getInvoicePaymentEffect(payment), 0);
  };

  const invoiceRows = useMemo(() => {
    const term = searchText.trim().toLowerCase();
    const invoicesByCustomer = invoices.reduce((invoiceMap, invoice) => {
      const customerInvoices = invoiceMap.get(invoice.customerId) ?? [];
      customerInvoices.push(invoice);
      invoiceMap.set(invoice.customerId, customerInvoices);
      return invoiceMap;
    }, new Map<string, Invoice[]>());
    const nextInvoiceOpeningBalanceById = new Map<string, number>();
    const latestLoadedInvoiceIdByCustomer = new Map<string, string>();

    invoicesByCustomer.forEach((customerInvoices, customerId) => {
      const orderedInvoices = [...customerInvoices].sort((left, right) => (
        (left.createdAt || left.date).localeCompare(right.createdAt || right.date)
        || left.invoiceNumber.localeCompare(right.invoiceNumber)
      ));
      latestLoadedInvoiceIdByCustomer.set(customerId, orderedInvoices[orderedInvoices.length - 1]?.id ?? '');
      orderedInvoices.forEach((invoice, index) => {
        const nextOpeningBalance = orderedInvoices[index + 1]?.customerBalanceBeforeInvoice;
        if (nextOpeningBalance !== undefined) nextInvoiceOpeningBalanceById.set(invoice.id, nextOpeningBalance);
      });
    });
    const rebuiltLedger = customerFilter !== 'all' && showFullCustomerRecords
      ? buildInvoiceBalanceCheckpoints(invoices, payments).balanceByInvoiceId
      : undefined;
    const rebuiltLedgerBalances = rebuiltLedger ?? {};
    const selectedCustomer = customers.find((customer) => customer.id === customerFilter);
    const selectedLatestInvoiceId = selectedCustomer?.latestOutstandingInvoiceId
      || latestLoadedInvoiceIdByCustomer.get(customerFilter);
    if (rebuiltLedger && selectedLatestInvoiceId && selectedCustomer?.totalOutstandingAmount !== undefined) {
      rebuiltLedgerBalances[selectedLatestInvoiceId] = selectedCustomer.totalOutstandingAmount;
    }

    const rows = invoices
      .map((invoice) => {
        const paidAmount = getPaidAmount(invoice.id);
        const outstanding = getPendingAmount(invoiceReceivableAmount(invoice), paidAmount);
        const customer = customers.find((item) => item.id === invoice.customerId);
        const effectiveDueDate = getEffectiveInvoiceDueDate(invoice.date, invoice.dueDate, customer?.tier ?? 'Tier 4', settings);
        const latestInvoiceId = customer?.latestOutstandingInvoiceId || latestLoadedInvoiceIdByCustomer.get(invoice.customerId);
        const balanceDue = rebuiltLedgerBalances[invoice.id]
          ?? (latestInvoiceId === invoice.id && customer?.totalOutstandingAmount !== undefined
            ? customer.totalOutstandingAmount
            : nextInvoiceOpeningBalanceById.get(invoice.id)
              ?? invoice.customerBalanceAfterInvoice
              ?? outstanding);

        return {
          ...invoice,
          effectiveDueDate,
          customerMobile: customer?.mobile ?? '',
          paidAmount,
          outstanding,
          balanceDue: Math.max(0, balanceDue)
        };
      })
      .filter((invoice) => {
        const matchesSearch = !term || [getInvoiceDisplayNumber(invoice), invoice.invoiceNumber, invoice.customerName, getShopCode(invoice.shopId), getShopName(invoice.shopId)].some((value) => value.toLowerCase().includes(term));
        const matchesCustomer = customerFilter === 'all' || invoice.customerId === customerFilter;
        return matchesSearch && matchesCustomer;
      });

    return sortByLatestInvoiceNumber(rows);
  }, [customerFilter, customers, invoices, payments, searchText, settings, showFullCustomerRecords]);

  const recalculateTotals = (nextFormData: InvoiceFormData): InvoiceFormData => {
    const totalSales = Number(nextFormData.salesAmount) || 0;
    const costAmount = Number(nextFormData.costAmount) || 0;
    const transportAmount = Number(nextFormData.transportAmount) || 0;
    const totalCost = costAmount + transportAmount;

    return {
      ...nextFormData,
      salesAmount: totalSales,
      costAmount,
      transportAmount,
      totalSales,
      totalCost,
      totalProfit: totalSales - totalCost
    };
  };

  const loadCustomerCreditLimit = async (customerId: string) => {
    const requestId = ++creditRequestRef.current;
    setSelectedCreditSummary(undefined);
    if (!customerId) {
      setLoadingCreditLimit(false);
      return;
    }

    try {
      setLoadingCreditLimit(true);
      const storedSummary = await getCustomerCreditSummary(customerId);
      if (requestId !== creditRequestRef.current) return;
      setSelectedCreditSummary(storedSummary);
    } catch (err) {
      if (requestId === creditRequestRef.current) setError(err instanceof Error ? err.message : 'Unable to load available credit.');
    } finally {
      if (requestId === creditRequestRef.current) setLoadingCreditLimit(false);
    }
  };

  const handleFieldChange = (field: keyof InvoiceFormData, value: string) => {
    if (field === 'customerId') {
      const selectedCustomer = customers.find((customer) => customer.id === value);
      void loadCustomerCreditLimit(value);

      setFormData((current) => ({
        ...current,
        customerId: value,
        customerName: selectedCustomer?.name ?? '',
        manualTroikaaCoins: selectedCustomer?.customerType==='medical' ? current.manualTroikaaCoins ?? 0 : 0,
        dueDate: selectedCustomer ? calculateDueDate(current.date, selectedCustomer.tier, settings,selectedCustomer.customerType) : current.date
      }));
      return;
    }

    if (field === 'date') {
      const selectedCustomer = customers.find((customer) => customer.id === formData.customerId);
      setFormData((current) => ({
        ...current,
        date: value,
        dueDate: editingOpeningBalance
          ? value
          : selectedCustomer
            ? calculateDueDate(value, selectedCustomer.tier, settings,selectedCustomer.customerType)
            : value
      }));
      return;
    }

    if (field === 'salesAmount' || field === 'costAmount' || field === 'transportAmount') {
      const enteredAmount = Number(value);
      const wholeAmount = Number.isFinite(enteredAmount) ? Math.ceil(enteredAmount) : 0;
      setFormData((current) => recalculateTotals({ ...current, [field]: wholeAmount }));
      return;
    }

    setFormData((current) => ({
      ...current,
      [field]: value
    }));
  };

  const resetForm = () => {
    setDeliveryRequested(false);
    creditRequestRef.current += 1;
    setSelectedCreditSummary(undefined);
    setLoadingCreditLimit(false);
    setFormData(buildEmptyInvoiceForm());
    setSameDayPaymentAmount(0);
    setSameDayCashDiscount(0);
    setSameDayPaymentMode('Cash');
    setSameDayPaymentAlreadyAccounted(false);
    setEditingInvoiceId('');
  };

  const canEditInvoice = (invoice: Invoice) => {
    if (!assignedStaffShopId) return true;
    if (isBranchAwareRecord(invoice) && invoice.shopId !== assignedStaffShopId) return false;
    const creationPayment = getInvoiceCreationPayment(invoice.id);
    return !isBranchAwareRecord(creationPayment) || creationPayment.shopId === assignedStaffShopId;
  };

  function getInvoiceCreationPayment(invoiceId: string, paymentRows = payments) {
    return paymentRows.find((payment) => payment.invoiceId === invoiceId && payment.notes === invoiceCreationPaymentNote);
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    if (!formData.customerId || formData.totalSales <= 0) {
      setError('Customer and sales amount are required.');
      return;
    }

    if (!Number.isSafeInteger(formData.manualTroikaaCoins??0) || (formData.manualTroikaaCoins??0)<0) {
      setError('TROIKAA coins must be a non-negative whole number.'); return;
    }
    if (customers.find(customer=>customer.id===formData.customerId)?.customerType!=='medical' && (formData.manualTroikaaCoins??0)!==0) {
      setError('Remove TROIKAA promotional data before saving a non-MEDICAL invoice.'); return;
    }
    if (!formData.date || !formData.dueDate) {
      setError('Invoice date and due date must be valid dates.');
      return;
    }

    if (isAdmin && !editingInvoiceId && !isShopId(formData.shopId)) {
      setError('Select a shop before creating this invoice.');
      return;
    }

    if (adminNeedsSameDayPaymentShop && !isShopId(formData.shopId)) {
      setError('Select a shop for the new payment.');
      return;
    }

    try {
      setSaving(true);
      setError('');
      setMessage('');
      setWarning('');
      const previousCustomerId = editingInvoiceId
        ? invoices.find((invoice) => invoice.id === editingInvoiceId)?.customerId
        : undefined;
      const saveResults: PaymentSaveResultLike[] = [];
      let successMessage = '';
      let savedDeliveryTarget: DeliveryTarget | null = null;

      if (editingInvoiceId) {
        const cleanPaymentAmount = Math.max(0, Number(sameDayPaymentAmount) || 0);
        const cleanCashDiscount = Math.max(0, Number(sameDayCashDiscount) || 0);
        saveResults.push(await updateInvoiceRecord(
          editingInvoiceId,
          formData,
          auditUser,
          { deferPcAward: cleanPaymentAmount > 0 }
        ));
        const currentInvoice = invoices.find((invoice) => invoice.id === editingInvoiceId);
        const linkedPayments = await getPaymentsByInvoiceId(editingInvoiceId);
        const invoiceCreationPayment = getInvoiceCreationPayment(editingInvoiceId, linkedPayments);

        if (cleanPaymentAmount > 0) {
          const otherPaymentEffect = linkedPayments
            .filter((payment) => payment.id !== invoiceCreationPayment?.id)
            .reduce((sum, payment) => sum + getInvoicePaymentEffect(payment), 0);
          const remainingInvoiceAmount = getPendingAmount(formData.totalSales, otherPaymentEffect);
          const amountAppliedToInvoice = Math.min(cleanPaymentAmount, remainingInvoiceAmount);
          const cashDiscountApplied = Math.min(
            cleanCashDiscount,
            Math.max(0, remainingInvoiceAmount - amountAppliedToInvoice)
          );
          const paymentPayload = {
            customerId: formData.customerId,
            customerName: formData.customerName,
            invoiceId: editingInvoiceId,
            invoiceNumber: currentInvoice?.invoiceNumber ?? invoiceCreationPayment?.invoiceNumber ?? '',
            date: formData.date,
            amount: cleanPaymentAmount,
            amountAppliedToInvoice,
            cashDiscount: cashDiscountApplied,
            mode: sameDayPaymentMode,
            notes: invoiceCreationPaymentNote,
            ...(sameDayPaymentShopId ? {
              shopId: sameDayPaymentShopId,
              branchSystemVersion: BRANCH_SYSTEM_VERSION,
              affectsShopCash: !sameDayPaymentAlreadyAccounted
            } : {})
          };

          if (invoiceCreationPayment) {
            saveResults.push(await updatePaymentRecord(invoiceCreationPayment.id, paymentPayload, auditUser));
          } else {
            saveResults.push(await createPayment(paymentPayload, auditUser));
          }
        }

        savedDeliveryTarget = { shopId: currentInvoice?.shopId, id: editingInvoiceId, invoiceNumber: currentInvoice?.invoiceNumber || '', customerName: formData.customerName, deliveryDetails: currentInvoice?.deliveryDetails };
        successMessage = 'Invoice updated successfully.';
      } else {
        const createdInvoice = await createInvoice(formData, auditUser);
        saveResults.push(createdInvoice);
        const cleanPaymentAmount = Math.max(0, Number(sameDayPaymentAmount) || 0);
        const cleanCashDiscount = Math.max(0, Number(sameDayCashDiscount) || 0);

        if (cleanPaymentAmount > 0) {
          const remainingAfterAdvance = Math.max(0, formData.totalSales - createdInvoice.advanceAppliedAmount);
          const amountAppliedToInvoice = Math.min(cleanPaymentAmount, remainingAfterAdvance);
          const cashDiscountApplied = Math.min(cleanCashDiscount, Math.max(0, remainingAfterAdvance - amountAppliedToInvoice));

          saveResults.push(await createPayment({
            customerId: formData.customerId,
            customerName: formData.customerName,
            invoiceId: createdInvoice.id,
            invoiceNumber: createdInvoice.invoiceNumber,
            date: formData.date,
            amount: cleanPaymentAmount,
            amountAppliedToInvoice,
            cashDiscount: cashDiscountApplied,
            mode: sameDayPaymentMode,
            notes: invoiceCreationPaymentNote,
            ...(sameDayPaymentShopId ? {
              shopId: sameDayPaymentShopId,
              branchSystemVersion: BRANCH_SYSTEM_VERSION,
              affectsShopCash: !sameDayPaymentAlreadyAccounted
            } : {})
          }, auditUser));
        }

        savedDeliveryTarget = { shopId: formData.shopId, id: createdInvoice.id, invoiceNumber: createdInvoice.invoiceNumber, customerName: formData.customerName };
        const advanceMessage = createdInvoice.advanceAppliedAmount > 0
          ? ` ${formatMoney(createdInvoice.advanceAppliedAmount)} customer advance was adjusted automatically.`
          : '';
        successMessage = (
          (cleanPaymentAmount > 0 ? 'Invoice and same-day payment created successfully.' : 'Invoice created successfully.') + advanceMessage
        );
      }

      const derivedResults = await Promise.allSettled(
        [...new Set([previousCustomerId, formData.customerId].filter((customerId): customerId is string => Boolean(customerId)))]
          .map((customerId) => recalculateCustomerDerivedData(customerId, editingInvoiceId ? 'invoice_edited' : 'invoice_created'))
      );
      const saveSummary = summarizePaymentSaveResults(saveResults);
      const pcConfirmation = saveSummary.creditedPc > 0
        ? ` ${formatPc(saveSummary.creditedPc)} PC credited${saveSummary.availablePc !== undefined ? `; confirmed Available PC: ${formatPc(saveSummary.availablePc)}` : ''}.`
        : '';
      const derivedWarning = derivedResults.some((result) => result.status === 'rejected')
        ? 'Invoice was saved, but customer scoring and credit refresh is pending.'
        : '';

      setMessage(`${successMessage}${pcConfirmation}`);
      setWarning([...saveSummary.warnings, derivedWarning].filter(Boolean).join(' '));
      if (deliveryRequested && savedDeliveryTarget) setDeliveryTarget(savedDeliveryTarget);
      setDeliveryRequested(false);
      resetForm();
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save invoice.');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (invoice: Invoice) => {
    setDeliveryRequested(false);
    const invoiceCreationPayment = getInvoiceCreationPayment(invoice.id);
    const openingBalance = isOpeningBalanceInvoice(invoice);

    setEditingInvoiceId(invoice.id);
    setSameDayPaymentAmount(openingBalance ? 0 : invoiceCreationPayment?.amount ?? 0);
    setSameDayCashDiscount(openingBalance ? 0 : invoiceCreationPayment?.cashDiscount ?? 0);
    setSameDayPaymentMode(invoiceCreationPayment?.mode ?? 'Cash');
    setSameDayPaymentAlreadyAccounted(invoiceCreationPayment?.affectsShopCash === false && isBranchAwareRecord(invoiceCreationPayment));
    setFormData({
      customerId: invoice.customerId,
      customerName: invoice.customerName,
      date: invoice.date,
      dueDate: openingBalance ? invoice.date : invoice.dueDate,
      salesAmount: invoice.salesAmount,
      costAmount: openingBalance ? 0 : invoice.costAmount,
      transportAmount: openingBalance ? 0 : invoice.transportAmount,
      totalSales: invoice.totalSales,
      totalCost: openingBalance ? 0 : invoice.totalCost,
      totalProfit: openingBalance ? 0 : invoice.totalProfit,
      salesStaffEmail: invoice.salesStaffEmail || '',
      salesStaffName: invoice.salesStaffName || '',
      salesStaffDirectoryToken: invoice.salesStaffDirectoryToken || '',
      manualTroikaaCoins: invoice.medicalReward?.manualTroikaaCoins ?? 0,
      notes: invoice.notes,
      ...(isBranchAwareRecord(invoice) ? {
        shopId: invoice.shopId,
        branchSystemVersion: BRANCH_SYSTEM_VERSION
      } : {})
    });
    if (openingBalance) {
      creditRequestRef.current += 1;
      setSelectedCreditSummary(undefined);
      setLoadingCreditLimit(false);
    } else {
      void loadCustomerCreditLimit(invoice.customerId);
    }
    setMessage('');
    setWarning('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (invoice: Invoice) => {
    try {
      if (!canDeleteRecords) {
        setError('Only Admin users can delete invoice records.');
        return;
      }

      // This where-query checks payment history before removing the invoice document.
      const linkedPayments = await getPaymentsByInvoiceId(invoice.id);
      const extraWarning = linkedPayments.length > 0 ? ` This invoice has ${linkedPayments.length} linked payment(s). They will also be deleted and any old-balance clearing from those payments will be reversed.` : '';
      const confirmed = window.confirm(`Delete invoice ${invoice.invoiceNumber}?${extraWarning}`);

      if (!confirmed) return;

      const deleteResult = await deleteInvoiceRecord(invoice.id, auditUser);
      await recalculateCustomerDerivedData(invoice.customerId, 'invoice_deleted');
      setMessage(
        deleteResult.deletedPaymentCount > 0
          ? `Invoice deleted with ${deleteResult.deletedPaymentCount} linked payment(s).`
          : 'Invoice deleted successfully.'
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete invoice.');
    }
  };

  const handlePrint = (invoice: Invoice) => {
    const paidAmount = getPaidAmount(invoice.id);
    const outstanding = getPendingAmount(invoiceReceivableAmount(invoice), paidAmount);
    const printWindow = window.open('', '_blank', 'width=900,height=700');

    if (!printWindow) return;

    // The print view is customer-facing, so cost, transport, and profit values are hidden.
    printWindow.document.write(`
      <html>
        <head>
          <title>${escapeHtml(invoice.invoiceNumber)}</title>
          <style>
            body { font-family: Arial, sans-serif; color: #11185A; padding: 32px; }
            .header { display: flex; justify-content: space-between; border-bottom: 3px solid #D4AF37; padding-bottom: 18px; margin-bottom: 24px; }
            .brand { font-size: 26px; font-weight: 800; }
            table { width: 100%; border-collapse: collapse; margin-top: 24px; }
            th, td { padding: 12px; border: 1px solid #D8DEE9; text-align: left; }
            th { background: linear-gradient(135deg, #11185A 0%, #1E2961 45%, #4C1D95 100%); color: white; }
            .total { font-size: 18px; font-weight: 800; color: #D4AF37; }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <div class="brand">ERP Invoice</div>
              <div>COINS</div>
            </div>
            <div>
              <strong>${escapeHtml(invoice.invoiceNumber)}</strong><br />
              Date: ${escapeHtml(formatDate(invoice.date))}<br />
              Due: ${escapeHtml(formatDate(invoice.dueDate))}
            </div>
          </div>
          <div><strong>Customer:</strong> ${escapeHtml(invoice.customerName)}</div>
          <table>
            <tr><th>Description</th><th>Amount</th></tr>
            <tr><td>Sales Amount</td><td>${formatMoney(invoice.totalSales)}</td></tr>
            <tr><td>Paid</td><td>${formatMoney(paidAmount)}</td></tr>
            <tr><td class="total">Outstanding</td><td class="total">${formatMoney(outstanding)}</td></tr>
          </table>
          <p>${escapeHtml(invoice.notes || '')}</p>
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  };

  const handleWhatsAppReminder = (invoice: Invoice & { effectiveDueDate: string; outstanding: number; customerMobile?: string }) => {
    const phoneNumber = formatWhatsAppPhoneNumber(invoice.customerMobile || '');

    if (!phoneNumber) {
      setError(`Customer mobile number is missing or invalid for ${invoice.customerName}. Add a valid phone number before sending a WhatsApp reminder.`);
      return;
    }

    const daysRemaining = getDaysBetweenDateStrings(getTodayDateString(), invoice.effectiveDueDate);
    const reminderMessage = [
      'Namaste Sir,',
      '',
      `Invoice No. ${invoice.invoiceNumber} dated ${formatDate(invoice.date)} is due in ${daysRemaining} days.`,
      '',
      `Outstanding amount: ₹${formatReminderAmount(invoice.outstanding)}`,
      '',
      "Please make the payment on time so you don't miss out on your Partner Coin (PC) benefit.",
      '',
      'Thank you'
    ].join('\n');

    setError('');
    window.open(`https://wa.me/${phoneNumber}?text=${encodeURIComponent(reminderMessage)}`, '_blank', 'noopener,noreferrer');
  };

  const handleLoadMore = () => {
    // Free-tier safety: older rows are fetched only when the user asks for them.
    setInvoiceLimit((current) => current + LOAD_MORE_PAGE_SIZE);
  };

  const handleLoadFullCustomerRecords = () => {
    if (customerFilter !== 'all') setShowFullCustomerRecords(true);
  };

  const canLoadMoreInvoices = !loading && !showFullCustomerRecords && invoices.length >= invoiceLimit;

  const cardStyle: CSSProperties = {
    background: 'var(--role-card-background)',
    borderRadius: 12,
    padding: isMobile ? 14 : 20,
    color: '#FFFFFF',
    boxShadow: '0 14px 35px rgba(11, 31, 58, 0.08)',
    marginBottom: 20
  };

  const recordCardStyle: CSSProperties = {
    ...cardStyle,
    background: 'linear-gradient(135deg, #071A33 0%, #020B18 52%, #000000 100%)',
    border: '1px solid rgba(148, 163, 184, 0.2)',
    boxShadow: '0 18px 38px rgba(0, 0, 0, 0.34)'
  };

  const formGridStyle: CSSProperties = {
    display: 'grid',
    gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fit, minmax(190px, 1fr))',
    gap: isMobile ? 10 : 14
  };

  const inputStyle: CSSProperties = {
    width: '100%',
    boxSizing: 'border-box',
    padding: '11px 12px',
    borderRadius: 10,
    border: '1px solid #D8DEE9',
    marginTop: 6,
    color: '#11185A'
  };

  const labelStyle: CSSProperties = {
    display: 'block',
    fontWeight: 700,
    fontSize: 13
  };

  const buttonStyle: CSSProperties = {
    border: 0,
    borderRadius: 10,
    padding: '10px 14px',
    fontWeight: 800,
    cursor: 'pointer'
  };

  const tableStyle: CSSProperties = {
    width: '100%',
    minWidth: isMobile ? 760 : 1080,
    borderCollapse: 'collapse'
  };

  const headerCellStyle: CSSProperties = {
    padding: isMobile ? '9px 10px' : '14px 16px',
    background: 'var(--role-card-subtle)',
    borderBottom: '1px solid var(--role-card-border)',
    textAlign: 'left',
    color: '#FFFFFF',
    fontSize: isMobile ? 11 : 13,
    fontWeight: 800
  };

  const cellStyle: CSSProperties = {
    padding: isMobile ? '9px 10px' : '14px 16px',
    borderBottom: '1px solid var(--role-card-border)',
    color: '#FFFFFF',
    verticalAlign: 'top'
  };

  return (
    <div>
      <SectionHeader title="Invoices" />
      <Link to="/dispatch" className="invoice-delivery-link"><Truck size={20} aria-hidden="true" />Delivery requests<ArrowRight size={18} aria-hidden="true" /></Link>

      {deliveryTarget && <DeliveryDialog allowMasterEdit={isAdmin} invoice={deliveryTarget} onClose={() => setDeliveryTarget(null)} onSaved={() => { setDeliveryTarget(null); setMessage(isAdmin ? "Delivery request saved. Refresh Deliveries to review its route." : "Delivery request saved."); void loadData(); }} />}
      <form style={cardStyle} onSubmit={handleSubmit}>
        {!editingOpeningBalance && <label className={`invoice-delivery-option${deliveryRequested ? ' selected' : ''}`}>
          <Truck size={25} aria-hidden="true" />
          <span><strong>Delivery required</strong><AdminExplanation><small>Choose route and delivery details after saving this invoice.</small></AdminExplanation></span>
          <input type="checkbox" aria-label="Delivery required" checked={deliveryRequested} onChange={e => setDeliveryRequested(e.target.checked)} />
        </label>}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, marginBottom: 16, flexWrap: 'wrap' }}>
          <div>
            <div style={{ color: '#D4AF37', fontWeight: 800 }}>
              {editingOpeningBalance ? 'Edit Opening Balance' : editingInvoiceId ? 'Edit Invoice' : 'Create Invoice'}
            </div>
            <div style={{ color: '#D7DEEA', marginTop: 4 }}>
              {editingOpeningBalance ? 'Historical customer balance' : `Next invoice number: ${editingInvoiceId ? 'Existing number retained' : nextInvoiceNumber}`}
            </div>
          </div>
          {!editingOpeningBalance ? <div style={{ color: formData.totalProfit >= 0 ? '#1B7F3A' : '#B42318', fontWeight: 800 }}>
            Estimated Profit: {formatMoney(formData.totalProfit)}
          </div> : null}
        </div>

        <div style={formGridStyle}>
          <div style={{ gridColumn: '1 / -1' }}>
          {!editingOpeningBalance && formData.customerId ? <div style={{ marginBottom: 12 }}>
            <div style={{
              display: 'inline-flex',
              maxWidth: '100%',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 8,
              padding: '8px 12px',
              borderRadius: 8,
              border: '1px solid #334155',
              background: '#000000',
              color: '#FFFFFF'
            }}>
              <span style={{ fontSize: 13, fontWeight: 700 }}>Credit Limit</span>
              <strong style={{
                fontSize: 17,
                fontWeight: 900,
                color: selectedCreditSummary?.creditStatus === 'hold' || selectedCreditSummary?.creditStatus === 'disabled' ? '#FCA5A5' : '#86EFAC'
              }}>
                {loadingCreditLimit ? 'Loading...' : formatMoney(selectedCreditSummary?.availableCredit ?? 0)}
              </strong>
            </div>
          </div> : null}
          <label style={labelStyle}>
            Customer
            <select style={inputStyle} value={formData.customerId} disabled={editingOpeningBalance} onChange={(event) => handleFieldChange('customerId', event.target.value)}>
              <option value="">Select customer</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>{formatCustomerSelectLabel(customer)}</option>
              ))}
            </select>
          </label>
          <AdminExplanation><p role="status" style={{ color: '#D7DEEA', fontSize: 13, margin: '8px 0' }}>{selectedInvoiceCustomer ? selectedInvoiceCustomer.customerType === 'medical' ? 'Customer type: MEDICAL' : 'Customer type: Customer. TROIKAA Coins require Medical customer type.' : 'Select a Medical customer to show TROIKAA Coins.'}</p></AdminExplanation>
          {!isAdmin && selectedInvoiceCustomer && <p role="status" style={{ color: '#D7DEEA', fontSize: 13 }}>Customer type: {selectedInvoiceCustomer.customerType === 'medical' ? 'MEDICAL' : 'Customer'}</p>}
          </div>

          {!editingOpeningBalance && isAdmin && (!editingInvoiceId || formIsBranchAware || adminNeedsSameDayPaymentShop) ? <label style={labelStyle}>
            Shop
            <select
              style={inputStyle}
              required={!editingInvoiceId || adminNeedsSameDayPaymentShop}
              disabled={Boolean(editingInvoiceId) && formIsBranchAware}
              value={formData.shopId ?? ''}
              onChange={(event) => handleFieldChange('shopId', event.target.value as ShopId)}
            >
              <option value="">Select shop</option>
              {SHOP_OPTIONS.map((shop) => <option key={shop.id} value={shop.id}>{shop.name}</option>)}
            </select>
          </label> : !editingOpeningBalance && assignedStaffShopId ? <div style={labelStyle}>
            Shop
            <div style={{ ...inputStyle, minHeight: 42, display: 'flex', alignItems: 'center', fontWeight: 900 }}>
              {getShopName(assignedStaffShopId)}
            </div>
          </div> : !editingOpeningBalance && formIsBranchAware ? <div style={labelStyle}>
            Shop
            <div style={{ ...inputStyle, minHeight: 42, display: 'flex', alignItems: 'center', fontWeight: 900 }}>
              {getShopName(formData.shopId)}
            </div>
          </div> : !editingOpeningBalance && isBranchAwareRecord(editingInvoiceCreationPayment) ? <div style={labelStyle}>
            Payment Shop
            <div style={{ ...inputStyle, minHeight: 42, display: 'flex', alignItems: 'center', fontWeight: 900 }}>
              {getShopName(editingInvoiceCreationPayment.shopId)}
            </div>
          </div> : null}

          {!editingOpeningBalance ? <label style={labelStyle}>
            Sales staff (optional)
            <select style={inputStyle} value={formData.salesStaffDirectoryToken || ''} onChange={(event) => { const staff = salesStaff.find((row) => row.token === event.target.value); setFormData((current) => ({ ...current, salesStaffDirectoryToken: staff?.token || '', salesStaffName: staff?.name || '', salesStaffEmail: '' })); }}>
              <option value="">Direct customer order</option>
              {salesStaff.map((staff) => <option key={staff.token} value={staff.token}>{staff.name}</option>)}
            </select>
          </label> : null}

          <label style={labelStyle}>
            {editingOpeningBalance ? 'Balance Date' : 'Invoice Date'}
            <input style={inputStyle} type="date" required value={formData.date} onChange={(event) => handleFieldChange('date', event.target.value)} />
          </label>

          {!editingOpeningBalance ? <label style={labelStyle}>
            Due Date
            <input style={inputStyle} type="date" required value={formData.dueDate} onChange={(event) => handleFieldChange('dueDate', event.target.value)} />
          </label> : null}

          <label style={labelStyle}>
            {editingOpeningBalance ? 'Opening Balance Amount' : 'Sales Amount'}
            <input style={inputStyle} type="number" min="0" value={formData.salesAmount} onChange={(event) => handleFieldChange('salesAmount', event.target.value)} />
          </label>

          {!editingOpeningBalance ? <label style={labelStyle}>
            Cost Amount
            <input style={inputStyle} type="number" min="0" value={formData.costAmount} onChange={(event) => handleFieldChange('costAmount', event.target.value)} />
          </label> : null}

          {!editingOpeningBalance ? <label style={labelStyle}>
            Transport Amount
            <input style={inputStyle} type="number" min="0" value={formData.transportAmount} onChange={(event) => handleFieldChange('transportAmount', event.target.value)} />
          </label> : null}



          {!editingOpeningBalance ? <label style={labelStyle}>
            Payment Received
            <input
              style={inputStyle}
              type="number"
              min="0"
              step="1"
              value={sameDayPaymentAmount}
              onChange={(event) => setSameDayPaymentAmount(Number.isFinite(Number(event.target.value)) ? Math.ceil(Number(event.target.value)) : 0)}
            />
          </label> : null}

          {!editingOpeningBalance ? <label style={labelStyle}>
            Cash Discount
            <input
              style={inputStyle}
              type="number"
              min="0"
              step="1"
              value={sameDayCashDiscount}
              onChange={(event) => setSameDayCashDiscount(Number.isFinite(Number(event.target.value)) ? Math.ceil(Number(event.target.value)) : 0)}
            />
          </label> : null}
          <TroikaaCoins customerType={selectedInvoiceCustomer?.customerType} input={{customerId:formData.customerId,...(editingInvoiceId?{invoiceId:editingInvoiceId}:{}),salesAmount:formData.salesAmount,costAmount:formData.costAmount,transportAmount:formData.transportAmount,manualTroikaaCoins:formData.manualTroikaaCoins??0}} onChange={coins=>setFormData(current=>({...current,manualTroikaaCoins:coins}))}/>

          {isAdmin && !editingOpeningBalance && sameDayPaymentAmount > 0 && sameDayPaymentShopId ? <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 8, alignSelf: 'end', minHeight: 42 }}>
            <input
              type="checkbox"
              checked={sameDayPaymentAlreadyAccounted}
              onChange={(event) => setSameDayPaymentAlreadyAccounted(event.target.checked)}
            />
            Already accounted in shop cash
          </label> : null}

        </div>

        {error ? <div style={{ color: '#FCA5A5', marginTop: 12 }}>{error}</div> : null}
        {message ? <div style={{ color: '#1B7F3A', marginTop: 12 }}>{message}</div> : null}
        {warning ? <div style={{ color: '#B7791F', marginTop: 12, fontWeight: 800 }}>{warning}</div> : null}

        <div style={{ display: 'flex', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
          <button type="submit" style={{ ...buttonStyle, background: '#D4AF37', color: '#11185A' }} disabled={saving}>
            {saving ? 'Saving...' : editingOpeningBalance ? 'Update Opening Balance' : editingInvoiceId ? 'Update Invoice' : 'Create Invoice'}
          </button>
          {editingInvoiceId ? (
            <button type="button" style={{ ...buttonStyle, background: '#E8EDF4', color: '#11185A' }} onClick={resetForm}>
              Cancel
            </button>
          ) : null}
        </div>
      </form>

      <div style={recordCardStyle}>
        <div style={formGridStyle}>
          <label style={labelStyle}>
            Search Invoice
            <input style={inputStyle} value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Invoice number or customer" />
          </label>
          <label style={labelStyle}>
            Customer Filter
            <select style={inputStyle} value={customerFilter} onChange={(event) => handleCustomerFilterChange(event.target.value)}>
              <option value="all">All customers</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>{formatCustomerSelectLabel(customer)}</option>
              ))}
            </select>
          </label>
        </div>

        <div style={{ color: '#D7DEEA', fontSize: 12, marginTop: 16 }}>{latestEntriesNotice}</div>
        <div style={{ ...latestFiveScrollStyle, maxHeight: 520, overflowX: 'auto', overflowY: 'auto', borderRadius: 14, border: '1px solid #E8EDF4', marginTop: 8 }}>
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={headerCellStyle}>Invoice</th>
                <th style={headerCellStyle}>Customer</th>
                <th style={headerCellStyle}>Date</th>
                <th style={headerCellStyle}>Due</th>
                <th style={headerCellStyle}>Sales</th>
                <th style={headerCellStyle}>Balance Due</th>
                <th style={headerCellStyle}>PC</th>
                <th style={headerCellStyle}>Transport</th>
                <th style={headerCellStyle}>Profit</th>
                <th style={headerCellStyle}>Paid</th>
                <th style={headerCellStyle}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td style={cellStyle} colSpan={11}>Loading invoices...</td></tr>
              ) : invoiceRows.length === 0 ? (
                <tr><td style={cellStyle} colSpan={11}>No invoices found.</td></tr>
              ) : (
                invoiceRows.map((invoice) => (
                  <tr key={invoice.id}>
                    <td style={cellStyle}><strong>{getInvoiceDisplayNumber(invoice)}</strong><span title={getShopName(invoice.shopId)} style={{ display: 'inline-block', marginLeft: 8, padding: '3px 7px', borderRadius: 6, background: invoice.shopId === 'SHOP_S' ? '#DBEAFE' : '#DCFCE7', color: '#172554', fontSize: 11, fontWeight: 800 }}>{getShopCode(invoice.shopId) || 'Legacy / shared'}</span></td>
                    <td style={cellStyle}>{invoice.customerName}</td>
                    <td style={cellStyle}>{formatShortDate(invoice.date)}</td>
                    <td style={cellStyle}>{formatShortDate(invoice.effectiveDueDate)}</td>
                    <td style={cellStyle}>{formatMoney(invoice.totalSales)}</td>
                    <td style={{ ...cellStyle, color: invoice.balanceDue > 0 ? '#F87171' : '#FFFFFF', fontWeight: 800 }}>
                      {formatMoney(invoice.balanceDue)}
                    </td>
                    <td style={cellStyle}>{formatPc(isOpeningBalanceInvoice(invoice) ? 0 : calculateInvoiceApcInfo(invoice,payments,customers.find(customer=>customer.id===invoice.customerId)?.tier,settings).expectedApc)}</td>
                    <td style={cellStyle}>{formatMoney(invoice.transportAmount)}</td>
                    <td style={cellStyle}>{formatMoney(invoice.totalProfit)}</td>
                    <td style={cellStyle}>{formatMoney(invoice.paidAmount)}</td>
                    <td style={cellStyle}>
                      {!isOpeningBalanceInvoice(invoice) && (isAdmin || invoice.shopId === assignedStaffShopId) && <button type="button" style={{ ...buttonStyle, marginRight: 8, marginBottom: 8 }} onClick={() => setDeliveryTarget(invoice)}>{invoice.deliveryRequired ? "Edit delivery" : "Mark for delivery"}</button>}
                      {canEditInvoice(invoice) ? (
                        <button type="button" style={{ ...buttonStyle, background: 'linear-gradient(135deg, #11185A 0%, #1E2961 45%, #4C1D95 100%)', color: '#FFFFFF', marginRight: 8, marginBottom: 8 }} onClick={() => handleEdit(invoice)}>
                          {isOpeningBalanceInvoice(invoice) ? 'Edit Balance' : 'Edit'}
                        </button>
                      ) : null}
                      <button type="button" style={{ ...buttonStyle, background: '#D4AF37', color: '#11185A', marginRight: 8, marginBottom: 8 }} onClick={() => handlePrint(invoice)}>
                        Print
                      </button>
                      {invoice.outstanding > 0 ? (
                        <button
                          type="button"
                          style={{ ...buttonStyle, background: '#25D366', color: '#11185A', marginRight: 8, marginBottom: 8 }}
                          onClick={() => handleWhatsAppReminder(invoice)}
                        >
                          Send WhatsApp Reminder
                        </button>
                      ) : null}
                      {canDeleteRecords ? (
                        <button type="button" style={{ ...buttonStyle, background: '#FDECEC', color: '#B42318' }} onClick={() => handleDelete(invoice)}>
                          Delete
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
          {canLoadMoreInvoices ? (
            <button type="button" style={{ ...buttonStyle, background: '#E8EDF4', color: '#11185A' }} onClick={handleLoadMore}>
              Load 5 more
            </button>
          ) : null}
          {!loading && customerFilter !== 'all' && !showFullCustomerRecords ? (
            <button type="button" style={{ ...buttonStyle, background: '#D4AF37', color: '#11185A' }} onClick={handleLoadFullCustomerRecords}>
              FULL
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default Invoices;
