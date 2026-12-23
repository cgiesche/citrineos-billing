import { X } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FormDialog } from '@/components/Dialog'
import { Button } from '@/components/ui/button'

/**
 * Narrows a long list to one of many, such as a Customer: a button that says
 * which one and opens the search for another, and one that drops it.
 */
export function PickedFilter<T extends { id: string }>({
  label,
  all,
  chosen,
  onChange,
  picker,
}: {
  label: string
  /** What the button says while the list is not narrowed. */
  all: string
  /** What the list is narrowed to, or nothing. */
  chosen: string
  /** Takes the id of the one picked, or nothing for all. */
  onChange: (id: string) => void
  picker: (value: T | undefined, onChange: (next: T) => void) => React.ReactNode
}) {
  const { t } = useTranslation()
  const opener = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<T>()
  const close = () => {
    setOpen(false)
    setPicked(undefined)
  }
  return (
    <div className="space-y-1.5">
      <span className="block text-sm font-medium">{label}</span>
      <div className="flex gap-1">
        <Button
          ref={opener}
          type="button"
          variant="outline"
          className="max-w-64 font-normal"
          aria-label={`${label}: ${chosen || all}`}
          onClick={() => setOpen(true)}
        >
          <span className="truncate">{chosen || all}</span>
        </Button>
        {chosen && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`${label}: ${all}`}
            onClick={() => {
              // This button goes: the focus stays with the filter.
              opener.current?.focus()
              onChange('')
            }}
          >
            <X />
          </Button>
        )}
      </div>
      {open && (
        <FormDialog
          title={t('table.filterBy', { label })}
          submitLabel={t('table.filter')}
          pending={false}
          disabled={!picked}
          onClose={close}
          onSubmit={() => {
            if (picked) onChange(picked.id)
            close()
          }}
        >
          {picker(picked, setPicked)}
        </FormDialog>
      )}
    </div>
  )
}
