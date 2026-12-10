import { BrowserRouter, Route, Routes } from 'react-router'
import { allEntries } from './layout/navigation.ts'
import { Shell } from './layout/Shell.tsx'
import { More } from './pages/More.tsx'
import { NotFound } from './pages/NotFound.tsx'
import { Placeholder } from './pages/Placeholder.tsx'
import { LoginFailed, NoAccess } from './pages/Standalone.tsx'

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/no-access" element={<NoAccess />} />
        <Route path="/login-failed" element={<LoginFailed />} />
        <Route element={<Shell />}>
          {allEntries.map((entry) => (
            <Route key={entry.path} path={entry.path} element={<Placeholder entry={entry} />} />
          ))}
          <Route path="/more" element={<More />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
