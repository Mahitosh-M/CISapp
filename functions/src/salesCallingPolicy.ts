export const FIRST_CALL_DATE = "0001-01-01";
export type CallingStatus = "CALL" | "UNREACHABLE" | "PROMISED";
export type CallingCustomer = {
  id: string;
  customerId: string;
  name: string;
  phone: string;
  area: string;
  branchId: "SINDHANUR" | "MASKI";
  active: boolean;
  totalPending: number;
  overdueAmount: number;
  lastPaymentDate: string | null;
  lastPaymentSort: string;
  sourceAsOf: string;
  followUpStatus: CallingStatus;
  promiseDate: string;
  promiseAmount: number;
  nextCallDate: string;
  promiseDueAt: any;
  lastContactBy: string;
  lastContactName: string;
  lastContactAt: any;
  notes: string;
  revision: number;
};
export function indiaDate(at = new Date()) {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(at);
  return ["year", "month", "day"]
    .map((k) => p.find((x) => x.type === k)!.value)
    .join("-");
}
export function validDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const d = new Date(value + "T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
export function paymentAge(date: string | null, asOf = indiaDate()) {
  return date && validDay(date)
    ? Math.max(
        0,
        Math.floor(
          (Date.parse(asOf + "T00:00:00Z") - Date.parse(date + "T00:00:00Z")) /
            86400000,
        ),
      )
    : null;
}
export function callState(
  row: Pick<CallingCustomer, "followUpStatus" | "promiseDate">,
  asOf = indiaDate(),
) {
  if (row.followUpStatus === "PROMISED")
    return row.promiseDate > asOf ? "PROMISED" : "CALL";
  return row.followUpStatus;
}
export function compareCalls(
  a: Pick<CallingCustomer, "lastPaymentSort" | "overdueAmount" | "name">,
  b: Pick<CallingCustomer, "lastPaymentSort" | "overdueAmount" | "name">,
) {
  return (
    a.lastPaymentSort.localeCompare(b.lastPaymentSort) ||
    b.overdueAmount - a.overdueAmount ||
    a.name.localeCompare(b.name)
  );
}
export function validatePromise(
  date: string,
  amount: number,
  pending: number,
  asOf = indiaDate(),
) {
  if (
    !Number.isFinite(amount) ||
    amount <= 0 ||
    amount > pending ||
    Math.abs(amount * 100 - Math.round(amount * 100)) > 0.00001
  )
    throw new Error(
      "Enter a promised amount up to the pending balance (maximum two decimal places).",
    );
  if (!validDay(date) || date < asOf)
    throw new Error("Choose today or a future promise date.");
  if (
    Date.parse(date + "T00:00:00Z") - Date.parse(asOf + "T00:00:00Z") >
    365 * 86400000
  )
    throw new Error("Choose a promise date within one year.");
}

