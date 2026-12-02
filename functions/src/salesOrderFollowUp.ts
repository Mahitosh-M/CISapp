import { validDay, paymentAge, FIRST_CALL_DATE } from "./salesCallingPolicy";
export type OrderFollowUp = {
  id: string;
  customerId: string;
  name: string;
  phone: string;
  area: string;
  branchId: "SINDHANUR" | "MASKI";
  lastOrderDate: string | null;
  lastOrderSort: string;
  eligible: boolean;
  dismissed: boolean;
  dismissedBy: string;
  dismissedAt: any;
  legacyId: string;
  legacyStatus: string;
  notes: string;
  dueDate: string;
  sourceAsOf: string;
};
export function orderFollowUpProjection(
  lastOrderDate: string | null,
  legacy: Array<Record<string, any>>,
  asOf: string,
) {
  const pending = legacy
    .filter((r) => !["COMPLETED", "CANCELLED"].includes(String(r.status)))
    .sort((a, b) =>
      String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")),
    )[0];
  const completed = legacy.some(
    (r) =>
      r.status === "COMPLETED" &&
      (String(r.id).startsWith("auto10_" + (lastOrderDate || "never") + "_") ||
        String(r.id).startsWith("auto15_" + (lastOrderDate || "never") + "_")),
  );
  const eligible =
    !!pending ||
    (!completed &&
      (!lastOrderDate || (paymentAge(lastOrderDate, asOf) ?? 0) >= 10));
  return {
    lastOrderDate,
    lastOrderSort: lastOrderDate || FIRST_CALL_DATE,
    eligible,
    legacyId: String(pending?.id || "").slice(0, 180),
    legacyStatus: String(pending?.status || "").slice(0, 40),
    notes: String(pending?.notes || pending?.outcome || "").slice(0, 1000),
    dueDate: validDay(pending?.dueDate) ? pending!.dueDate : "",
  };
}
