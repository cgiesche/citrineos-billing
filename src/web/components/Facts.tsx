export type Fact = { label: string; value: React.ReactNode }

/** The view of one record: each field with its name above its value. */
export function Facts({ facts }: { facts: (Fact | false | '' | null | undefined)[] }) {
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] gap-x-8 gap-y-4 text-sm">
      {facts.map(
        (fact) =>
          fact && (
            <div key={fact.label} className="min-w-0">
              <dt className="text-xs font-medium text-muted-foreground">{fact.label}</dt>
              <dd className="mt-0.5 break-words">{fact.value}</dd>
            </div>
          ),
      )}
    </dl>
  )
}
