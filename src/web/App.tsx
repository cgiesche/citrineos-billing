import { BrowserRouter, Route, Routes } from 'react-router'
import { allEntries } from './layout/navigation.ts'
import { Shell } from './layout/Shell.tsx'
import { AuthorizationDetail } from './pages/AuthorizationDetail.tsx'
import { Authorizations } from './pages/Authorizations.tsx'
import { ChargingReceiptDetail } from './pages/ChargingReceiptDetail.tsx'
import { CustomerDetail } from './pages/CustomerDetail.tsx'
import { Customers } from './pages/Customers.tsx'
import { Documents } from './pages/Documents.tsx'
import { InvoiceDetail } from './pages/InvoiceDetail.tsx'
import { InvoicingRun } from './pages/InvoicingRun.tsx'
import { More } from './pages/More.tsx'
import { NotFound } from './pages/NotFound.tsx'
import { Overview } from './pages/Overview.tsx'
import { Placeholder } from './pages/Placeholder.tsx'
import { Settings } from './pages/Settings.tsx'
import { LoginFailed, NoAccess } from './pages/Standalone.tsx'
import { Stations } from './pages/Stations.tsx'
import { TariffDetail } from './pages/TariffDetail.tsx'
import { Tariffs } from './pages/Tariffs.tsx'
import { Transactions } from './pages/Transactions.tsx'

/** The pages that exist; every other navigation entry still shows a placeholder. */
const pages: Record<string, React.ReactNode> = {
  '/': <Overview />,
  '/customers': <Customers />,
  '/invoicing-run': <InvoicingRun />,
  '/documents': <Documents />,
  '/transactions': <Transactions />,
  '/authorizations': <Authorizations />,
  '/stations': <Stations />,
  '/tariffs': <Tariffs />,
  '/settings': <Settings />,
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/no-access" element={<NoAccess />} />
        <Route path="/login-failed" element={<LoginFailed />} />
        <Route element={<Shell />}>
          {allEntries.map((entry) => (
            <Route
              key={entry.path}
              path={entry.path}
              element={pages[entry.path] ?? <Placeholder entry={entry} />}
            />
          ))}
          <Route path="/customers/:id" element={<CustomerDetail />} />
          <Route path="/authorizations/:id" element={<AuthorizationDetail />} />
          <Route path="/invoicing-run/:id" element={<InvoicingRun />} />
          <Route
            path="/invoicing-run/charging-receipts/:id"
            element={<InvoicingRun selects="chargingReceipt" />}
          />
          <Route path="/documents/:id" element={<InvoiceDetail />} />
          <Route path="/charging-receipts/:id" element={<ChargingReceiptDetail />} />
          <Route path="/tariffs/:id" element={<TariffDetail />} />
          <Route path="/more" element={<More />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
