import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '../firebase';
import type { MonthlyExpenseSummary } from '../utils/cashExpenseSummary';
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
export async function getMonthlyCashExpenses(months: string[], refresh = false): Promise<MonthlyExpenseSummary[]> {
  const result = await httpsCallable<{ months: string[]; refresh: boolean }, { rows: MonthlyExpenseSummary[] }>(reportFunctions(), 'getMonthlyCashExpenses')({ months, refresh });
  if (result.data.rows.length !== new Set(months).size || result.data.rows.some(row => row.version !== 1 || !months.includes(row.month))) throw new Error('Complete expense totals are unavailable. Refresh the report.');
  return result.data.rows;
}
