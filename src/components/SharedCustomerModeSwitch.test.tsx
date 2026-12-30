// @vitest-environment jsdom
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,cleanup,within} from '@testing-library/react';
import {MemoryRouter,Routes,Route} from 'react-router-dom';
import '@testing-library/jest-dom/vitest';
const profile=vi.hoisted(()=>({role:'Staff',uid:'staff-1'}));
vi.mock('../contexts/AuthContext',()=>({useAuth:()=>({userProfile:profile,logout:vi.fn()})}));
vi.mock('../hooks/useIsMobile',()=>({useIsMobile:()=>false}));
import Layout from './Layout';
import {useEnterKeyNavigation} from '../hooks/useEnterKeyNavigation';
const KeyboardLayout=()=>{useEnterKeyNavigation();return <Layout/>;};
import {useSharedCustomerMode} from '../contexts/SharedCustomerModeContext';
import {clearSharedCustomerModes} from '../utils/sharedCustomerMode';
const Probe=()=>{const context=useSharedCustomerMode();return <div><p data-testid="mode">{context?.mode}</p><input aria-label="Draft customer" defaultValue=""/></div>;};
const view=(initial='/invoices')=>render(<MemoryRouter initialEntries={[initial]}><Routes><Route element={<KeyboardLayout/>}><Route path="invoices" element={<Probe/>}/><Route path="payments" element={<Probe/>}/><Route path="customers" element={<Probe/>}/><Route path="dispatch" element={<Probe/>}/><Route path="analytics" element={<Probe/>}/><Route path="collections" element={<Probe/>}/></Route></Routes></MemoryRouter>);
beforeEach(()=>{sessionStorage.clear();profile.role='Staff';profile.uid='staff-1';});afterEach(cleanup);

it('starts staff in Medicals mode and opens Customers only after the correct COINS password',()=>{
 view();const button=screen.getByRole('button',{name:'COINS'});expect(screen.getByTestId('mode')).toHaveTextContent('medical');
 fireEvent.change(screen.getByLabelText('Draft customer'),{target:{value:'medical draft'}});fireEvent.click(button);
 let dialog=screen.getByRole('dialog',{name:'Switch to Customers'});fireEvent.change(within(dialog).getByLabelText('Password'),{target:{value:'wrong'}});fireEvent.submit(dialog);
 expect(screen.getByRole('alert')).toHaveTextContent('Incorrect password.');expect(screen.getByTestId('mode')).toHaveTextContent('medical');
 fireEvent.change(within(dialog).getByLabelText('Password'),{target:{value:'1122'}});fireEvent.submit(dialog);
 expect(screen.queryByRole('dialog')).not.toBeInTheDocument();expect(screen.getByTestId('mode')).toHaveTextContent('customer');expect(screen.getByLabelText('Draft customer')).toHaveValue('');
 fireEvent.click(button);expect(screen.getByTestId('mode')).toHaveTextContent('medical');
});

it('keeps Admin on Customers by default and lets COINS switch directly back to Medicals',()=>{
 profile.role='Admin';view();expect(screen.getByTestId('mode')).toHaveTextContent('customer');fireEvent.click(screen.getByRole('button',{name:'COINS'}));
 expect(screen.getByTestId('mode')).toHaveTextContent('medical');expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('remembers the selected mode across refreshes and resets to the staff default at logout',()=>{
 const first=view();const button=screen.getByRole('button',{name:'COINS'});fireEvent.click(button);fireEvent.change(screen.getByLabelText('Password'),{target:{value:'1122'}});fireEvent.submit(screen.getByRole('dialog'));
 first.unmount();view();expect(screen.getByTestId('mode')).toHaveTextContent('customer');clearSharedCustomerModes();cleanup();view();expect(screen.getByTestId('mode')).toHaveTextContent('medical');
});

it.each(['/analytics','/collections'])('shows only the COINS heading button on %s',(route)=>{
 const result=view(route);expect(screen.getByRole('button',{name:'COINS'})).toBeInTheDocument();expect(screen.queryByRole('button',{name:'Medical'})).not.toBeInTheDocument();expect(result.container.querySelector('.shared-mode-label')).toBeNull();
});

it('keeps native Enter submission in the password dialog',()=>{
 view();fireEvent.click(screen.getByRole('button',{name:'COINS'}));const input=screen.getByLabelText('Password'),cancel=screen.getByRole('button',{name:'Cancel'});
 Object.defineProperty(input,'offsetParent',{configurable:true,value:document.body});Object.defineProperty(cancel,'offsetParent',{configurable:true,value:document.body});input.focus();expect(fireEvent.keyDown(input,{key:'Enter',code:'Enter'})).toBe(true);expect(input).toHaveFocus();
});
