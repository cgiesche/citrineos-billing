// PROTOTYPE: the bar that switches variants. Not part of the design.
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect } from 'react'
import type { TableState, Variant } from './ui.tsx'

export const variants: [Variant, string][] = [
  ['D', 'Auswahl'],
  ['A', 'Seite'],
  ['B', 'Reiter'],
  ['C', 'Arbeitsplatz'],
]
export const palettes: [string, string][] = [
  ['petrol', 'Petrol'],
  ['blue', 'Blau'],
  ['graphite', 'Graphit'],
]

export function Switcher({
  variant,
  palette,
  tableState,
  onChange,
}: {
  variant: Variant
  palette: string
  tableState: TableState
  onChange: (key: string, value: string) => void
}) {
  const index = variants.findIndex(([key]) => key === variant)
  const step = (by: number) =>
    onChange('variant', variants[(index + by + variants.length) % variants.length]?.[0] ?? 'A')
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        (event.target as HTMLElement).closest(
          'input,textarea,select,dialog,[role=menu],[contenteditable]',
        )
      )
        return
      if (event.key === 'ArrowLeft') step(-1)
      if (event.key === 'ArrowRight') step(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  if (!import.meta.env.DEV) return null
  const select = 'rounded bg-neutral-800 px-1.5 py-1 text-white'
  return (
    <div className="fixed bottom-16 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-black px-3 py-1.5 text-xs text-white shadow-2xl ring-2 ring-yellow-400 md:bottom-3">
      <span className="hidden font-bold text-yellow-300 lg:inline">PROTOTYP</span>
      <button type="button" aria-label="Vorherige Variante" onClick={() => step(-1)}>
        <ChevronLeft size={18} />
      </button>
      <span className="min-w-24 text-center font-semibold">
        {variant} ({variants[index]?.[1]})
      </span>
      <button type="button" aria-label="Nächste Variante" onClick={() => step(1)}>
        <ChevronRight size={18} />
      </button>
      <select
        aria-label="Farbpalette"
        className={select}
        value={palette}
        onChange={(event) => onChange('palette', event.target.value)}
      >
        {palettes.map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
      <select
        aria-label="Tabellenzustand"
        className={`${select} hidden sm:block`}
        value={tableState}
        onChange={(event) => onChange('table', event.target.value)}
      >
        <option value="normal">Tabellen: normal</option>
        <option value="loading">Tabellen: laden</option>
        <option value="failed">Tabellen: Fehler</option>
      </select>
    </div>
  )
}
