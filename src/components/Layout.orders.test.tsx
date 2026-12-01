// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import '@testing-library/jest-dom/vitest';

const orders = vi.hoisted(() => ({ load: vi.fn(async () => [{
  id: 'order-one', customerName: 'Test shop', status: 'pending', customerArea: 'Test area',
  orderNumber: 'TEST-1', totalProducts: 1, totalQuantity: 2, items: []
}]) }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ userProfile: { uid: 'staff', role: 'Staff' }, logout: vi.fn() }) }));
vi.mock('../hooks/useIsMobile', () => ({ useIsMobile: () => true }));
vi.mock('../contexts/SharedCustomerModeContext', () => ({
  SharedCustomerModeProvider: ({ children }: { children: import('react').ReactNode }) => children,
  useSharedCustomerMode: () => ({ mode: 'customers' })
}));
vi.mock('./SharedCustomerModeSwitch', () => ({ default: () => null }));
vi.mock('../services/orderAppService', () => ({ loadStaffOpenOrders: orders.load, staffOrderUrl: () => 'https://example.com/orders' }));
import Layout from './Layout';
import StaffOrders from '../pages/StaffOrders';

afterEach(() => { cleanup(); vi.clearAllMocks(); });
it('loads orders when Staff opens Orders, without a login notification or background order read', async () => {
  render(<MemoryRouter initialEntries={['/invoices']}><Routes><Route element={<Layout />}>
    <Route path="invoices" element={<p>Invoice page</p>} />
    <Route path="orders" element={<StaffOrders />} />
  </Route></Routes></MemoryRouter>);
  expect(screen.getByText('Invoice page')).toBeInTheDocument();
  expect(orders.load).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByRole('link', { name: 'Orders' }));
  expect(await screen.findByRole('heading', { name: 'Test shop' })).toBeInTheDocument();
  expect(orders.load).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Refresh orders' }));
  await waitFor(() => expect(orders.load).toHaveBeenCalledTimes(2));
});
