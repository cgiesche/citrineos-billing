import { Ellipsis } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export type RowMenuItem = {
  label: string
  /** What the act does, where its label does not say enough. */
  note?: string
  /** Why the act is not possible now; it is then shown but cannot be chosen. */
  refused?: string | false
  disabled?: boolean
  destructive?: boolean
} & (
  | { onSelect: () => void }
  /** The download of a file, which the server names. */
  | { download: string }
)

/**
 * The acts on one row of a table, or in the head of a page on its object,
 * behind one button; `of` names the row or the object.
 */
export function RowMenu({
  of,
  items,
  inHeader = false,
  disabled,
}: {
  of: string
  items: RowMenuItem[]
  inHeader?: boolean
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const trigger = useRef<HTMLButtonElement>(null)
  // A modal dialog covers the rest of the page: a menu in it opens in it.
  const [dialog, setDialog] = useState<HTMLElement | null>(null)
  return (
    <DropdownMenu.Root
      modal={false}
      onOpenChange={(open) => open && setDialog(trigger.current?.closest('dialog') ?? null)}
    >
      <DropdownMenu.Trigger asChild>
        <Button
          ref={trigger}
          variant={inHeader ? 'outline' : 'ghost'}
          size="icon"
          disabled={disabled}
          className={cn('data-[state=open]:bg-accent', !inHeader && 'size-8')}
          aria-label={`${t('table.actions')}: ${of}`}
        >
          <Ellipsis />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal container={dialog}>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className="z-40 min-w-48 rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-lg"
        >
          {items.map((item) => {
            const download = 'download' in item && item.download
            return (
              <DropdownMenu.Item
                key={item.label}
                asChild={Boolean(download)}
                disabled={item.disabled}
                // Not `disabled`: the keyboard would pass over the reason.
                aria-disabled={item.refused ? true : undefined}
                onSelect={(event) => {
                  if (item.refused) return event.preventDefault()
                  if (!('onSelect' in item)) return
                  // A dialog gives the focus back to where it was: the button, not an item now gone.
                  trigger.current?.focus()
                  item.onSelect()
                }}
                className={cn(
                  'block cursor-pointer rounded-sm px-3 py-2 text-popover-foreground outline-none data-[disabled]:cursor-default data-[highlighted]:bg-primary data-[highlighted]:text-primary-foreground data-[disabled]:opacity-50',
                  item.destructive && 'text-destructive data-[highlighted]:bg-destructive',
                  item.refused &&
                    'cursor-default text-muted-foreground data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground',
                )}
              >
                {download ? (
                  <a href={download} download>
                    <ItemText {...item} />
                  </a>
                ) : (
                  <ItemText {...item} />
                )}
              </DropdownMenu.Item>
            )
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

function ItemText({ label, note, refused }: RowMenuItem) {
  const below = refused || note
  return (
    <>
      {label}
      {below && <span className="mt-0.5 block max-w-64 text-xs">{below}</span>}
    </>
  )
}
