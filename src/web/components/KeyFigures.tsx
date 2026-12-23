type KeyFigure = { label: string; value: React.ReactNode; note?: React.ReactNode }

/** How an object stands, at a glance: a few figures above what they come from. */
export function KeyFigures({ figures }: { figures: KeyFigure[] }) {
  return (
    <dl className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {figures.map((figure) => (
        <div key={figure.label} className="rounded-lg border bg-background px-4 py-3">
          <dt className="text-xs font-medium text-muted-foreground">{figure.label}</dt>
          <dd className="mt-1 break-words text-xl font-semibold tabular-nums">{figure.value}</dd>
          {figure.note && <dd className="mt-0.5 text-xs text-muted-foreground">{figure.note}</dd>}
        </div>
      ))}
    </dl>
  )
}
