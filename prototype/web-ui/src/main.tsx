// PROTOTYPE - throwaway. Three variants of the Operator web UI, switchable via ?variant=A|B|C
// (floating pink pill or arrow keys). Screens: overview, customers, customer, run, documents.
// Answers the wayfinder ticket "Web UI look and feel". Nothing here is production code.
import { createRoot } from 'react-dom/client'
import './index.css'
import { StoreProvider, Switcher, useNav } from './shared'
import VariantA from './VariantA'
import VariantB from './VariantB'
import VariantC from './VariantC'

const variants = [
  { key: 'A', name: 'Sidebar + tables', C: VariantA },
  { key: 'B', name: 'To-do inbox', C: VariantB },
  { key: 'C', name: 'Month board', C: VariantC },
]

function App() {
  const { variant } = useNav()
  const V = (variants.find((v) => v.key === variant) ?? variants[0]).C
  return (
    <StoreProvider>
      <V />
      <Switcher variants={variants} />
    </StoreProvider>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
