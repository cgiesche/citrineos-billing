import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Notice } from '@/components/Card'
import { DialogText, FormDialog } from '@/components/Dialog'
import { PeriodFields } from '@/components/PeriodFields'
import { Button } from '@/components/ui/button'
import { useToday } from '@/lib/format'
import { exportPresets } from '../../shared/export-spans.ts'

const presetNames = ['previousMonth', 'previousQuarter', 'previousYear'] as const

/**
 * Starts the Bookkeeping Export from the head of a page: a dialog with a span
 * of days by date of Issue, with presets, and the download of its ZIP. The
 * server builds the file for the download and keeps nothing.
 */
export function BookkeepingExport() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t('bookkeepingExport.title')}
      </Button>
      {open && <ExportDialog onClose={() => setOpen(false)} />}
    </>
  )
}

function ExportDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const presets = exportPresets(useToday())
  const [span, setSpan] = useState(presets.previousMonth)
  const complete = span.from !== '' && span.to !== ''
  const valid = complete && span.from <= span.to
  return (
    <FormDialog
      title={t('bookkeepingExport.title')}
      submitLabel={t('bookkeepingExport.download')}
      pending={false}
      disabled={!valid}
      onClose={onClose}
      onSubmit={() => {
        const link = document.createElement('a')
        link.href = `/files/bookkeeping-export.zip?from=${span.from}&to=${span.to}`
        // The server names the file; the attribute keeps the browser on the page.
        link.download = ''
        link.click()
        onClose()
      }}
    >
      <DialogText>{t('bookkeepingExport.intro')}</DialogText>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        {presetNames.map((name) => (
          <Button
            key={name}
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={presets[name].from === span.from && presets[name].to === span.to}
            onClick={() => setSpan(presets[name])}
          >
            {t(`bookkeepingExport.presets.${name}`)}
          </Button>
        ))}
      </div>
      <PeriodFields
        fromLabel={t('bookkeepingExport.from')}
        toLabel={t('bookkeepingExport.to')}
        {...span}
        onChange={setSpan}
      />
      {complete && !valid && (
        <div className="sm:col-span-2">
          <Notice tone="error">{t('bookkeepingExport.invalidSpan')}</Notice>
        </div>
      )}
    </FormDialog>
  )
}
