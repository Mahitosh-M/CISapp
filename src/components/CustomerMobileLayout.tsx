import { Outlet, useLocation, useOutletContext } from 'react-router-dom';
import { FileText, Gift, BookOpen, Tags, Wallet } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import InstallAppPrompt from './InstallAppPrompt';
import BottomNavBar from './ui/bottom-nav-bar';
import { useCustomerPortalData } from '../hooks/useCustomerPortalData';
import type { CustomerPortalData } from '../hooks/useCustomerPortalData';
import { getTierColors, getTierDisplayName } from '../utils/tiers';
import { canUsePortalOrder } from '../utils/orderVisibility';
import './CustomerDashboardViewport.css';
import './CustomerPortalBorders.css';

const navItems = [
  { to: '/customer/dashboard', label: 'Dashboard', icon: Wallet, color: '#7DD3FC' },
  { to: '/customer/invoices', label: 'Invoices', icon: FileText, color: '#86EFAC' },
  { to: '/customer/partner-points', label: 'Rewards', icon: Gift, color: '#F9A8D4' },
  { to: '/customer/offers', label: 'Offers', icon: Tags, color: '#FDBA74' }
];

const ORDER_APP_URL = 'https://orderapp-35200.web.app';

const CustomerMobileLayout = () => {
  const portalData = useCustomerPortalData();
  const isDashboard = useLocation().pathname.replace(/\/$/, '') === '/customer/dashboard';
  const { logout, role } = useAuth();
  const customerHeading = (portalData.customer?.name || portalData.userProfile?.customerName || portalData.userProfile?.email || 'Customer').toUpperCase();
  const customerPartnerLevel = getTierDisplayName(portalData.customer?.tier);
  const customerTierColors = getTierColors(portalData.customer?.tier ?? 'Tier 4');
  const showOrderHome = canUsePortalOrder(role, portalData.settings);
  const showHeaderOrder = showOrderHome && portalData.settings.headerOrder;
  const visibleNavItems = (portalData.customer?.customerType==='medical'||role==='customer') ? [navItems[0],{to:'/customer/ledger',label:'Ledger',icon:BookOpen,color:'#FDE68A'},...navItems.slice(1)] : navItems;

  const openOrderApp = () => {
    const orderUrl = new URL(ORDER_APP_URL);
    orderUrl.searchParams.set('name', customerHeading);
    orderUrl.searchParams.set('role', role === 'Medical' ? 'medical' : 'customer');
    if (portalData.customer?.id) orderUrl.searchParams.set('customerId', portalData.customer.id);
    orderUrl.searchParams.set('area', portalData.customer?.area || '');
    orderUrl.searchParams.set('returnUrl', window.location.href);
    window.open(orderUrl.toString(), '_blank', 'noopener,noreferrer');
  };

  if (portalData.loading) {
    return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--app-page-background)', color: '#D4AF37', fontWeight: 900 }}>Loading your account...</div>;
  }

  return (
    <div className={isDashboard ? 'customer-portal customer-portal-dashboard' : 'customer-portal'} style={{ minHeight: '100vh', background: 'var(--app-page-background)', color: '#11185A', maxWidth: 460, margin: '0 auto', position: 'relative', boxShadow: '0 0 48px rgba(0,0,0,0.38)' }}>
      <header style={{ background: 'linear-gradient(135deg, #11185A 0%, #1E2961 45%, #4C1D95 100%)', color: '#FFFFFF', padding: '18px 18px 24px', borderBottomLeftRadius: 26, borderBottomRightRadius: 26 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '76px 1fr auto', alignItems: 'center', gap: 10 }}>
          {showHeaderOrder ? (
            <button type="button" onClick={openOrderApp} style={{ border: 0, borderRadius: 12, background: '#D4AF37', color: '#11185A', padding: '9px 12px', fontWeight: 900, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              Order
            </button>
          ) : (
            <div aria-hidden="true" />
          )}
          <div style={{ textAlign: 'center', minWidth: 0 }}>
            <div style={{ color: '#D4AF37', fontWeight: 900, fontSize: 18, overflowWrap: 'anywhere' }}>{customerHeading}</div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, marginTop: 8, background: customerTierColors.background, color: customerTierColors.color, border: `1px solid ${customerTierColors.border}`, borderRadius: 999, padding: '6px 11px', fontSize: 12, fontWeight: 900, boxShadow: '0 8px 18px rgba(0,0,0,0.24)', letterSpacing: 0 }}>
              <span>{customerPartnerLevel}</span>
            </div>
          </div>
            <button type="button" onClick={logout} style={{ border: 0, borderRadius: 12, background: '#FFFFFF', color: '#11185A', padding: '9px 12px', fontWeight: 900, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
              Logout
            </button>
        </div>
      </header>

      <main style={{ padding: '16px 14px calc(100px + env(safe-area-inset-bottom, 0px))' }}>
        {portalData.error ? <div style={{ background: '#FDECEC', color: '#7F1D1D', borderRadius: 14, padding: 12, marginBottom: 12 }}>{portalData.error}</div> : null}
        <Outlet context={{ ...portalData, openOrderApp, canOrder: showOrderHome }} />
      </main>

      <BottomNavBar items={visibleNavItems} stickyBottom ariaLabel="Customer navigation" />

      <InstallAppPrompt disabled={!['customer', 'Medical'].includes(role ?? '')} />

    </div>
  );
};

export type CustomerPortalOutletContext = CustomerPortalData & {
  openOrderApp: () => void;
  canOrder: boolean;
};

export const useCustomerPortalContext = () => useOutletContext<CustomerPortalOutletContext>();

export default CustomerMobileLayout;
