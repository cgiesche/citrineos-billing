import { cn } from '@/lib/utils'

export type Column = { label: string; align?: 'right' }

/**
 * A table that turns into stacked rows on a narrow screen: each cell then
 * shows its column's label in front of its value.
 */
export function DataTable({
  columns,
  rows,
  empty,
}: {
  columns: Column[]
  rows: { key: string; cells: React.ReactNode[]; muted?: boolean }[]
  /** Shown instead of the table when there are no rows. */
  empty: string
}) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>
  return (
    <table className="w-full text-sm">
      <thead className="hidden md:table-header-group">
        <tr className="border-b text-left text-xs text-muted-foreground">
          {columns.map((column) => (
            <th
              key={column.label}
              scope="col"
              className={cn('px-2 py-2 font-medium', column.align === 'right' && 'text-right')}
            >
              {column.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr
            key={row.key}
            className={cn(
              'block border-b py-2 last:border-b-0 md:table-row md:py-0',
              row.muted && 'text-muted-foreground',
            )}
          >
            {row.cells.map((cell, index) => (
              <td
                key={columns[index]?.label}
                data-label={columns[index]?.label}
                className={cn(
                  'flex justify-between gap-4 px-2 py-0.5 before:text-xs before:text-muted-foreground before:content-[attr(data-label)] md:table-cell md:py-2 md:before:content-none',
                  columns[index]?.align === 'right' && 'md:text-right',
                )}
              >
                <span className="min-w-0 text-right md:text-inherit">{cell}</span>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
