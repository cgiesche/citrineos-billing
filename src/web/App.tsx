import {
  createBrowserRouter,
  createRoutesFromElements,
  Navigate,
  Route,
  RouterProvider,
} from 'react-router'
import { allEntries } from './layout/navigation.ts'
import { Shell } from './layout/Shell.tsx'
import { AuthorizationDetail } from './pages/AuthorizationDetail.tsx'
import { Authorizations } from './pages/Authorizations.tsx'
import { ChargingReceiptDetail } from './pages/ChargingReceiptDetail.tsx'
import { Customers } from './pages/Customers.tsx'
import { AssignmentDetail } from './pages/customer/AssignmentDetail.tsx'
import { CustomerDetail } from './pages/customer/CustomerDetail.tsx'
import { CustomerNew } from './pages/customer/CustomerNew.tsx'
import { Documents } from './pages/Documents.tsx'
import { InvoiceDetail } from './pages/InvoiceDetail.tsx'
import { InvoicingRun } from './pages/InvoicingRun.tsx'
import { More } from './pages/More.tsx'
import { NotFound } from './pages/NotFound.tsx'
import { Overview } from './pages/Overview.tsx'
import { LoginFailed, NoAccess } from './pages/Standalone.tsx'
import { Stations } from './pages/Stations.tsx'
import { Settings, settingsPages } from './pages/settings/Settings.tsx'
import { TariffDetail } from './pages/TariffDetail.tsx'
import { Tariffs } from './pages/Tariffs.tsx'
import { Transactions } from './pages/Transactions.tsx'

/** The page of every navigation entry. */
const pages: Record<string, React.ReactNode> = {
  '/': <Overview />,
  '/customers': <Customers />,
  '/invoicing-run': <InvoicingRun />,
  '/documents': <Documents />,
  '/transactions': <Transactions />,
  '/authorizations': <Authorizations />,
  '/stations': <Stations />,
  '/tariffs': <Tariffs />,
  '/settings': <Navigate to="/settings/company" replace />,
}

/** A data router: only one of its kind can hold back leaving a changed form. */
const router = createBrowserRouter(
  createRoutesFromElements(
    <>
      <Route path="/no-access" element={<NoAccess />} />
      <Route path="/login-failed" element={<LoginFailed />} />
      <Route element={<Shell />}>
        {allEntries.map((entry) => (
          <Route key={entry.path} path={entry.path} element={pages[entry.path]} />
        ))}
        <Route path="/customers/new" element={<CustomerNew />} />
        <Route path="/customers/:id" element={<CustomerDetail tab="assignments" />} />
        <Route path="/customers/:id/transactions" element={<CustomerDetail tab="transactions" />} />
        <Route path="/customers/:id/documents" element={<CustomerDetail tab="documents" />} />
        <Route path="/customers/:id/master-data" element={<CustomerDetail tab="masterData" />} />
        <Route path="/customers/:id/assignments/:assignmentId" element={<AssignmentDetail />} />
        <Route path="/authorizations/:id" element={<AuthorizationDetail />} />
        <Route path="/invoicing-run/:id" element={<InvoicingRun />} />
        <Route
          path="/invoicing-run/charging-receipts/:id"
          element={<InvoicingRun selects="chargingReceipt" />}
        />
        <Route path="/documents/:id" element={<InvoiceDetail />} />
        <Route path="/charging-receipts/:id" element={<ChargingReceiptDetail />} />
        <Route path="/tariffs/:id" element={<TariffDetail />} />
        <Route element={<Settings />}>
          {settingsPages.map((page) => (
            <Route key={page.path} path={page.path} element={page.element} />
          ))}
        </Route>
        <Route path="/more" element={<More />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </>,
  ),
)

export function App() {
  return <RouterProvider router={router} />
}
