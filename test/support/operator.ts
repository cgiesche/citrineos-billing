/**
 * The input of `operator.save` for an Operator who has filled in what an
 * Invoice needs and nothing optional; `change` replaces single fields.
 */
export const operatorMasterData = (change: Record<string, unknown> = {}) => ({
  companyName: 'Ladepark Musterhof GmbH',
  nameLine2: '',
  street: 'Musterstraße 1',
  postalCode: '12345',
  city: 'Musterstadt',
  country: 'DE',
  taxIdentifiers: { steuernummer: '12/345/67890', ustIdNr: '' },
  email: '',
  phone: '',
  website: '',
  accountHolder: '',
  iban: '',
  bic: '',
  bankName: '',
  paymentTermDays: 14,
  footerTexts: { de: '', en: '' },
  ...change,
})
