import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '../firebase';
import type { ExpenseCloseReport } from '../utils/cashExpenseSummary';
let functions: ReturnType<typeof getFunctions> | undefined;
function reportFunctions() {
  if (!functions) {
    functions = getFunctions(app, 'asia-south1');
    if (import.meta.env.DEV && import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true') {
      const url = new URL(import.meta.env.VITE_FUNCTIONS_EMULATOR_URL || 'http://127.0.0.1:5001');
      connectFunctionsEmulator(functions, url.hostname, Number(url.port));
    }
  }
  return functions;
}
export async function getMonthlyCashExpenses(months: string[]): Promise<ExpenseCloseReport> {
  const result = await httpsCallable<{ months: string[] }, ExpenseCloseReport>(reportFunctions(), 'getMonthlyCashExpenses')({ months });
  const data = result.data;
  if (!Array.isArray(data.rows) || !Array.isArray(data.pendingMonths)) throw new Error('Month-end close is unavailable.');
  const received = [...data.rows.map(row => row.month), ...data.pendingMonths];
  if (new Set(received).size !== new Set(months).size || received.some(month => !months.includes(month)) || data.rows.some(row => row.closeVersion !== 1)) throw new Error('Incomplete month-end close.');
  return data;
}
