// @vitest-environment jsdom
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import {render,screen,within,cleanup} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import '@testing-library/jest-dom/vitest';
import {DEFAULT_SETTINGS} from '../utils/settings';
const state=vi.hoisted(()=>({role:'customer',data:{customer:{id:'c',name:'Customer',customerType:'customer',tier:'Tier 4'},userProfile:{uid:'u',role:'customer'},settings:{},apcSummary:{apcBalance:50},bonusPcRequests:[] as Array<{id:string;status:string;approvedCoins:number;bonusLabel:string;generatedAt:string;reviewedAt:string}>,loading:false,error:''}}));
vi.mock('../contexts/AuthContext',()=>({useAuth:()=>({role:state.role,logout:vi.fn()})}));
vi.mock('../hooks/useCustomerPortalData',()=>({useCustomerPortalData:()=>state.data}));
vi.mock('./InstallAppPrompt',()=>({default:()=>null}));
import CustomerMobileLayout from './CustomerMobileLayout';
beforeEach(()=>{localStorage.clear();state.data.settings=DEFAULT_SETTINGS;state.data.bonusPcRequests=[];});
afterEach(cleanup);
it.each([['customer','customer'],['Medical','medical']])('shows the same Ledger navigation for %s accounts',(role,type)=>{
 state.role=role;state.data.userProfile.role=role;state.data.customer.customerType=type;
 render(<MemoryRouter initialEntries={['/customer/dashboard']}><CustomerMobileLayout/></MemoryRouter>);
 const nav=screen.getByRole('navigation',{name:'Customer navigation'});
 expect(within(nav).getAllByRole('link').map(link=>link.getAttribute('aria-label'))).toEqual(['Dashboard','Ledger','Invoices','Rewards','Offers']);
 expect(within(nav).getByRole('link',{name:'Ledger'})).toHaveAttribute('href','/customer/ledger');
});
it.each([['customer','customer'],['Medical','medical']])('keeps %s navigation usable without automatic PC or bonus notifications',(role,type)=>{
 state.role=role;state.data.userProfile.role=role;state.data.customer.customerType=type;
 localStorage.setItem('customerPcBalanceSeen_u','1');
 state.data.bonusPcRequests=[{id:'approved-bonus',status:'Approved',approvedCoins:5,bonusLabel:'Monthly bonus',generatedAt:'2026-12-01',reviewedAt:'2026-12-01'}];
 render(<MemoryRouter initialEntries={['/customer/dashboard']}><CustomerMobileLayout/></MemoryRouter>);
 expect(screen.queryByText('Your PC balance changed')).toBeNull();
 expect(screen.queryByText('Partner Coins credited')).toBeNull();
 expect(screen.getByRole('navigation',{name:'Customer navigation'})).toBeInTheDocument();
 expect(localStorage.getItem('customerPcBalanceSeen_u')).toBe('1');
});
