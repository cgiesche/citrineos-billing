import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Card, Notice } from '@/components/Card'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import { exportPresets } from '../../shared/export-spans.ts'

const presetNames = ['previousMonth', 'previousQuarter', 'previousYear'] as const

/**
 * Starts the Bookkeeping Export: a span of days by date of Issue, with
 * presets, and the download of its ZIP. The server builds the file for the
 * download and keeps nothing.
 */
export function BookkeepingExport() {
  const { t } = useTranslation()
  const timeZone = useQuery(api.session.me.queryOptions()).data?.timeZone
  // Today in the time zone of the instance, as `YYYY-MM-DD`.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date())
  const presets = exportPresets(today)
  const [span, setSpan] = useState(presets.previousMonth)
  const complete = span.from !== '' && span.to !== ''
  const valid = complete && span.from <= span.to

  return (
    <Card title={t('bookkeepingExport.title')} intro={t('bookkeepingExport.intro')}>
      <div className="mb-4 flex flex-wrap gap-2">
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
      <div className="flex flex-wrap items-end gap-4">
        <Field label={t('bookkeepingExport.from')}>
          {(id) => (
            <Input
              id={id}
              type="date"
              required
              value={span.from}
              onChange={(event) => setSpan({ ...span, from: event.target.value })}
            />
          )}
        </Field>
        <Field label={t('bookkeepingExport.to')}>
          {(id) => (
            <Input
              id={id}
              type="date"
              required
              value={span.to}
              onChange={(event) => setSpan({ ...span, to: event.target.value })}
            />
          )}
        </Field>
        {valid ? (
          <Button asChild>
            <a
              href={`/files/bookkeeping-export.zip?from=${span.from}&to=${span.to}`}
              // The server names the file; the attribute keeps the browser on the page.
              download
            >
              {t('bookkeepingExport.download')}
            </a>
          </Button>
        ) : (
          <Button type="button" disabled>
            {t('bookkeepingExport.download')}
          </Button>
        )}
      </div>
      {complete && !valid && (
        <div className="mt-4">
          <Notice tone="error">{t('bookkeepingExport.invalidSpan')}</Notice>
        </div>
      )}
    </Card>
  )
}
