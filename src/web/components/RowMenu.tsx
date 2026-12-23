import { Ellipsis } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export type RowMenuItem = {
  label: string
  onSelect: () => void
  disabled?: boolean
  destructive?: boolean
}

/** The acts on one row of a table, behind one button; `of` names the row. */
export function RowMenu({ of, items }: { of: string; items: RowMenuItem[] }) {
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
          variant="ghost"
          size="icon"
          className="size-8 data-[state=open]:bg-accent"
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
          {items.map((item) => (
            <DropdownMenu.Item
              key={item.label}
              disabled={item.disabled}
              onSelect={() => {
                // A dialog gives the focus back to where it was: the button, not an item now gone.
                trigger.current?.focus()
                item.onSelect()
              }}
              className={cn(
                'cursor-pointer rounded-sm px-3 py-2 outline-none data-[disabled]:cursor-default data-[highlighted]:bg-primary data-[highlighted]:text-primary-foreground data-[disabled]:opacity-50',
                item.destructive && 'text-destructive data-[highlighted]:bg-destructive',
              )}
            >
              {item.label}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
