// @vitest-environment jsdom
import {afterEach,it,expect,vi} from 'vitest';
import {render,screen,cleanup,within,fireEvent} from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
const session=vi.hoisted(()=>({role:'Staff'}));
vi.mock('../contexts/AuthContext',()=>({useAuth:()=>({canDeleteRecords:false,userProfile:{role:session.role,uid:'staff',shopId:'SHOP_A'}})}));
vi.mock('../hooks/useIsMobile',()=>({useIsMobile:()=>true}));
vi.mock('../services/derivedDataService',()=>({recalculateCustomerDerivedData:vi.fn()}));
vi.mock('../services/firestoreService',()=>({
 getInvoicesByIds:vi.fn(async()=>[{id:'i',invoiceNumber:'INV-123',date:'2026-11-20'}]),
 createPayment:vi.fn(),deletePaymentRecord:vi.fn(),updatePaymentRecord:vi.fn(),getInvoices:async()=>[],getInvoicesByCustomerId:async()=>[],getPaymentsByInvoiceIds:async()=>[],getPaymentsByCustomerId:async()=>[],getPaymentsBySplitPaymentGroupIds:async()=>[],
 getCustomers:async()=>['medical','customer'].map(type=>({id:type,name:type+' test',customerType:type,tier:'Tier 4',mobile:'9999999999',area:'test',branchId:'MASKI',previousOutstandingAmount:0,advanceBalance:0,status:'Active',notes:'',createdAt:'2026-11-01'})),
 getPayments:async()=>['customer','medical'].map(type=>({id:type+'-payment',invoiceId:'i',invoiceNumber:type==='medical'?'PAY-MED':'PAY-CUSTOMER',customerId:type,customerName:type+' test',date:'2026-11-01',amount:100,amountAppliedToInvoice:100,advanceCreatedAmount:0,advanceAppliedAmount:0,amountUsedForOldBalance:0,oldBalanceBeforePayment:0,oldBalanceAfterPayment:0,cashDiscount:0,mode:'Cash',notes:'',createdAt:'2026-11-01'}))
}));
import Payments from './Payments';
import {SharedCustomerModeContext} from '../contexts/SharedCustomerModeContext';
afterEach(()=>{cleanup();session.role='Staff';});
it.each(['medical','customer'] as const)('limits payment history and entry selectors to %s mode',async mode=>{
 render(<SharedCustomerModeContext.Provider value={{mode,enterMedical:()=>{},leaveMedical:()=>false}}><Payments/></SharedCustomerModeContext.Provider>);
 await screen.findAllByText(mode+' test');expect(screen.queryByText((mode==='medical'?'customer':'medical')+' test')).not.toBeInTheDocument();const selector=screen.getByLabelText('Customer',{exact:true});expect(within(selector).getByRole('option',{name:new RegExp(mode+' test')})).toBeInTheDocument();expect(within(selector).queryByRole('option',{name:new RegExp((mode==='medical'?'customer':'medical')+' test')})).not.toBeInTheDocument();
});
it('shows the already-accounted checkbox only to Admin on mobile', async()=>{
 const view=render(<SharedCustomerModeContext.Provider value={{mode:'customer',enterMedical:()=>{},leaveMedical:()=>false}}><Payments/></SharedCustomerModeContext.Provider>);
 await screen.findAllByText('customer test');
 expect(screen.queryByLabelText('Already accounted in shop cash')).not.toBeInTheDocument();
 session.role='Admin';view.rerender(<SharedCustomerModeContext.Provider value={{mode:'customer',enterMedical:()=>{},leaveMedical:()=>false}}><Payments/></SharedCustomerModeContext.Provider>);
 fireEvent.change(screen.getByLabelText('Shop'),{target:{value:'SHOP_A'}});
 expect(screen.getByLabelText('Already accounted in shop cash')).toBeInTheDocument();
});

it('shows the invoice date in payment history',async()=>{
 render(<SharedCustomerModeContext.Provider value={{mode:'customer',enterMedical:()=>{},leaveMedical:()=>false}}><Payments/></SharedCustomerModeContext.Provider>);
 expect(await screen.findByText('20-NOV')).toBeInTheDocument();
 expect(screen.queryByText('INV-123')).not.toBeInTheDocument();
});

it('rounds entered payment and discount fractions upward to whole rupees',async()=>{
 render(<SharedCustomerModeContext.Provider value={{mode:'customer',enterMedical:()=>{},leaveMedical:()=>false}}><Payments/></SharedCustomerModeContext.Provider>);
 const paymentAmount=await screen.findByLabelText('Payment Amount');
 const cashDiscount=screen.getByLabelText('Cash Discount');
 fireEvent.change(paymentAmount,{target:{value:'125.01'}});
 fireEvent.change(cashDiscount,{target:{value:'2.1'}});
 expect(paymentAmount).toHaveValue(126);
 expect(cashDiscount).toHaveValue(3);
});
