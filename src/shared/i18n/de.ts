import type { TransactionCondition } from '../conditions.ts'
import type { Refusal } from '../refusals.ts'

/**
 * The German message catalogue. Its shape is the type every other language
 * must match: a key surplus in another language fails the type check.
 */
export const de = {
  app: {
    name: 'CitrineOS Billing',
    loading: 'Wird geladen …',
    loadFailed: 'Die Anwendung konnte nicht geladen werden. Laden Sie die Seite bitte neu.',
  },
  nav: {
    label: 'Hauptnavigation',
    overview: 'Übersicht',
    customers: 'Kunden',
    invoicingRun: 'Abrechnung',
    documents: 'Dokumente',
    transactions: 'Ladevorgänge',
    authorizations: 'Autorisierungen',
    stations: 'Ladestationen',
    tariffs: 'Tarife',
    settings: 'Einstellungen',
    more: 'Mehr',
  },
  language: {
    label: 'Sprache',
    de: 'Deutsch',
    en: 'English',
  },
  session: {
    logout: 'Abmelden',
  },
  placeholder: {
    body: 'Dieser Bereich ist noch leer. Er folgt mit einer späteren Version.',
  },
  notFound: {
    title: 'Seite nicht gefunden',
    body: 'Unter dieser Adresse gibt es nichts.',
    action: 'Zur Übersicht',
  },
  noAccess: {
    title: 'Kein Zugriff',
    body: 'Ihr Konto ist für diese Anwendung nicht freigeschaltet. Wenden Sie sich an den Betreiber dieser Installation, oder melden Sie sich mit einem anderen Konto an.',
    action: 'Mit anderem Konto anmelden',
  },
  loginFailed: {
    title: 'Anmeldung fehlgeschlagen',
    body: 'Die Anmeldung wurde nicht abgeschlossen. Versuchen Sie es bitte noch einmal.',
    action: 'Erneut anmelden',
  },
  common: {
    save: 'Speichern',
    saved: 'Gespeichert.',
    cancel: 'Abbrechen',
    delete: 'Löschen',
    add: 'Hinzufügen',
    back: 'Zurück',
    search: 'Suchen',
    optional: 'optional',
    none: 'Keine Einträge.',
    failed: 'Das hat nicht geklappt. Versuchen Sie es bitte noch einmal.',
    invalidInput: 'Bitte prüfen Sie Ihre Eingaben.',
    openEnded: 'unbefristet',
    periodFrom: 'Von',
    periodTo: 'Bis',
  },
  address: {
    street: 'Straße und Hausnummer',
    postalCode: 'Postleitzahl',
    city: 'Ort',
    country: 'Land (Kürzel, z. B. DE)',
  },
  refusals: {
    notFound: 'Diesen Eintrag gibt es nicht mehr.',
    syncFailed:
      'CitrineOS konnte nicht gelesen werden. Es wurde nichts übernommen. Versuchen Sie es später noch einmal.',
    noTransactionsForDraft:
      'Für diesen Kunden gibt es im Abrechnungszeitraum keine Ladevorgänge, die abgerechnet werden können.',
    issueBlocked: 'Der Entwurf kann noch nicht ausgestellt werden. Es fehlen Angaben.',
    notADraft: 'Diese Rechnung ist kein Entwurf mehr.',
    priceVersionExists: 'Für diesen Tag gibt es bereits einen Preis.',
    priceVersionOnIssuedInvoice:
      'Mit diesem Preis wurde bereits eine Rechnung ausgestellt. Er kann nicht mehr gelöscht werden.',
    assignmentOnIssuedInvoice:
      'Ladevorgänge dieser Zuordnung stehen auf einer ausgestellten Rechnung. Sie kann nicht mehr gelöscht werden.',
    assignmentOnDraft:
      'Ladevorgänge dieser Zuordnung stehen auf einem Entwurf. Löschen Sie zuerst den Entwurf.',
    assignmentLeavesIssuedTransaction:
      'Ladevorgänge dieser Zuordnung stehen auf einer ausgestellten Rechnung. Die Zuordnung muss diese Ladevorgänge weiter abdecken: Sie kann frühestens am Tag des letzten von ihnen enden.',
    assignmentEndsBeforeItStarts: 'Das Ende der Zuordnung liegt vor ihrem Beginn.',
    periodEndsBeforeItStarts: 'Das Ende des Zeitraums liegt vor seinem Beginn.',
    periodOverlap:
      'Der Zeitraum überschneidet sich mit einer anderen Zuordnung oder Befreiung dieser Autorisierung.',
    transactionOnIssuedDocument:
      'Dieser Ladevorgang steht auf einer ausgestellten Rechnung. Er kann nicht verworfen werden.',
    transactionOnDraft:
      'Dieser Ladevorgang steht auf einem Entwurf. Löschen Sie zuerst den Entwurf.',
    transactionAlreadyDismissed: 'Dieser Ladevorgang ist bereits verworfen.',
    transactionNotDismissed: 'Dieser Ladevorgang ist nicht verworfen.',
  } satisfies Record<Refusal, string>,
  sync: {
    run: 'Jetzt synchronisieren',
    running: 'Wird synchronisiert …',
    done_one:
      '{{count}} neuer Ladevorgang übernommen ({{authorizations}} Autorisierungen, {{stations}} Ladestationen gelesen).',
    done_other:
      '{{count}} neue Ladevorgänge übernommen ({{authorizations}} Autorisierungen, {{stations}} Ladestationen gelesen).',
  },
  transactions: {
    intro:
      'Beendete Ladevorgänge, wie sie aus CitrineOS übernommen wurden. Laufende Ladevorgänge erscheinen erst nach ihrem Ende.',
    start: 'Beginn',
    end: 'Ende',
    station: 'Ladestation',
    authorization: 'Autorisierung',
    meterStart: 'Zählerstand Beginn (kWh)',
    meterStop: 'Zählerstand Ende (kWh)',
    quantity: 'Menge (kWh)',
    noAuthorization: 'ohne Autorisierung',
    empty: 'Noch keine Ladevorgänge. Starten Sie eine Synchronisierung.',
    emptyFilter: 'Kein Ladevorgang ist in diesem Zustand.',
    customer: 'Kunde',
    condition: 'Zustand',
    allConditions: 'Alle Zustände',
    conditions: {
      zeroQuantity: 'Keine Menge',
      dismissed: 'Verworfen',
      held: 'Zurückgehalten',
      unassigned: 'Nicht zugeordnet',
      exempt: 'Befreit',
      notPriceable: 'Ohne Preis',
      uninvoiced: 'Nicht abgerechnet',
      onDraft: 'Auf einem Entwurf',
      onIssuedDocument: 'Auf einer ausgestellten Rechnung',
    } satisfies Record<TransactionCondition, string>,
    dismiss: 'Verwerfen',
    dismissTitle: 'Ladevorgang verwerfen',
    dismissIntro:
      'Ein verworfener Ladevorgang kommt auf kein Dokument, bis er wiederhergestellt wird. Grund, Benutzer und Zeitpunkt werden festgehalten.',
    dismissReason: 'Grund',
    restore: 'Wiederherstellen',
    dismissedBy: '{{reason}} ({{user}}, {{time}})',
  },
  unassigned: {
    title: 'Nicht zugeordnete Ladevorgänge',
    intro:
      'Ladevorgänge, deren Autorisierung am Tag ihres Beginns weder einem Kunden zugeordnet noch befreit war. Sie kommen auf kein Dokument, bis die Autorisierung zugeordnet oder befreit ist.',
    empty: 'Alle Ladevorgänge sind zugeordnet oder befreit.',
    count: 'Ladevorgänge',
    totalKwh: 'Summe (kWh)',
    firstUse: 'Erste Nutzung',
    lastUse: 'Letzte Nutzung',
    assign: 'Zuordnen',
    exempt: 'Befreien',
    assignTitle: '{{label}} zuordnen',
    exemptTitle: '{{label}} befreien',
    noCustomers: 'Es gibt noch keine Kunden. Legen Sie zuerst unter „Kunden“ einen an.',
  },
  customers: {
    new: 'Neuer Kunde',
    create: 'Kunde anlegen',
    customerNumber: 'Kundennummer',
    name: 'Name',
    kind: 'Art',
    kinds: { private: 'Privatperson', business: 'Unternehmen' },
    city: 'Ort',
    masterData: 'Stammdaten',
    companyName: 'Firmenname',
    contactPerson: 'Ansprechperson (optional)',
    email: 'E-Mail-Adresse (optional)',
    emailHint:
      'Höchstens eine Adresse. Mit ihr erklären Sie, dass der Kunde Dokumente per E-Mail annimmt.',
    defaultBillingMode: 'Abrechnungsart für neue Zuordnungen',
    vatId: 'USt-IdNr. (optional)',
    search: 'Name oder Kundennummer',
    noMatch: 'Kein Kunde passt zu dieser Suche.',
    addressHint: 'Die Anschrift ist nötig, um eine Rechnung auszustellen.',
    empty: 'Noch keine Kunden.',
  },
  assignments: {
    title: 'Zuordnungen',
    intro:
      'Eine Zuordnung sagt, dass eine Autorisierung für einen Zeitraum diesem Kunden gehört. Ihre Ladevorgänge werden ihm in Rechnung gestellt.',
    authorization: 'Autorisierung',
    token: 'Kennung',
    validFrom: 'Gültig ab',
    validTo: 'Gültig bis (optional)',
    period: 'Zeitraum',
    billingMode: 'Abrechnungsart',
    billingModes: { invoiced: 'Rechnung', receiptOnly: 'Nur Ladebeleg (noch nicht verfügbar)' },
    billingModeHint: 'Die Abrechnungsart lässt sich später nicht mehr ändern.',
    tariff: 'Tarif',
    customer: 'Kunde',
    chooseCustomer: 'Kunde wählen …',
    label: 'Bezeichnung der Autorisierung',
    change: 'Zeitraum ändern',
    edit: 'Zeitraum der Zuordnung von {{label}} ändern',
    editIntro:
      'Eine Änderung wirkt nur auf Ladevorgänge, die auf keiner ausgestellten Rechnung stehen. Um eine Zuordnung zu beenden, setzen Sie ihr „Gültig bis“.',
    earliestEnd:
      'Ladevorgänge dieser Zuordnung stehen auf einer ausgestellten Rechnung. Sie kann nicht mehr gelöscht werden und frühestens am {{day}} enden.',
    add: 'Autorisierung zuordnen',
    choose: 'Autorisierung wählen …',
    firstTransactionHint: 'Vorbelegt mit dem Tag des ersten Ladevorgangs dieser Autorisierung.',
    empty: 'Diesem Kunden ist noch keine Autorisierung zugeordnet.',
    noAuthorizations:
      'Es sind noch keine Autorisierungen bekannt. Synchronisieren Sie zuerst unter „Ladevorgänge“.',
  },
  periodConflict: {
    assignment:
      'Der Zeitraum überschneidet sich mit der Zuordnung dieser Autorisierung zu {{customer}} ({{period}}).',
    exemption:
      'Der Zeitraum überschneidet sich mit einer Befreiung dieser Autorisierung ({{period}}).',
  },
  authorizations: {
    intro:
      'Jede Autorisierung, die eine Synchronisierung in CitrineOS gesehen hat. Sie bleibt hier bestehen, auch wenn sie in CitrineOS geändert oder gelöscht wird.',
    label: 'Bezeichnung',
    token: 'Kennung',
    status: 'Status in CitrineOS',
    current: 'Heute',
    assignedTo: 'zugeordnet: {{customer}}',
    exempt: 'befreit',
    neither: 'weder zugeordnet noch befreit',
    empty: 'Noch keine Autorisierungen. Synchronisieren Sie zuerst unter „Ladevorgänge“.',
    labelIntro:
      'Die Bezeichnung steht in Listen und auf Dokumenten. Ohne eigenen Text gilt der Name aus CitrineOS, sonst die Kennung. Ein ausgestelltes Dokument behält die Bezeichnung, die bei der Ausstellung galt.',
    ownLabel: 'Eigener Text (optional)',
    citrineosNameHint: 'Name in CitrineOS: {{name}}',
    resetToCitrineosName: 'Auf CitrineOS-Namen zurücksetzen',
    entries: 'Zuordnungen und Befreiungen',
    entriesIntro:
      'An jedem Tag ist eine Autorisierung einem Kunden zugeordnet, befreit oder keines von beidem. Die Zeiträume überschneiden sich nie. Zuordnungen werden beim Kunden verwaltet.',
    kind: 'Art',
    kinds: { assignment: 'Zuordnung', exemption: 'Befreiung' },
    customer: 'Kunde',
    period: 'Zeitraum',
    noEntries: 'Diese Autorisierung ist weder zugeordnet noch befreit.',
  },
  exemptions: {
    add: 'Befreiung hinzufügen',
    edit: 'Befreiung ändern',
    change: 'Ändern',
    intro:
      'Ladevorgänge, die in einer Befreiung beginnen, werden nicht abgerechnet, zum Beispiel die der eigenen Karte des Betreibers.',
    validFrom: 'Befreit ab',
    validTo: 'Befreit bis (optional)',
  },
  tariffs: {
    defaultTariff: 'Standardtarif',
    intro:
      'Der Standardtarif gilt für alle Zuordnungen. Seine Preise sind Bruttopreise, enthalten also die Umsatzsteuer.',
    priceVersions: 'Preise',
    validFrom: 'Gültig ab',
    energyPrice: 'Preis je kWh (brutto, in EUR)',
    energyPriceHint: 'Bis zu 4 Nachkommastellen, zum Beispiel 0,45 oder 0,4567.',
    add: 'Preis hinzufügen',
    empty:
      'Noch kein Preis. Ohne Preis für den Tag ihres Beginns kommen Ladevorgänge auf keinen Entwurf.',
    priceHint: 'Ein Ladevorgang wird mit dem Preis abgerechnet, der am Tag seines Beginns gilt.',
  },
  settings: {
    operator: 'Betreiber',
    intro:
      'Diese Angaben stehen auf jeder Rechnung. Name, Anschrift und eine Steuerkennung sind nötig, um eine Rechnung auszustellen.',
    companyName: 'Firmenname',
    taxIdentifier: 'Steuerkennung',
    taxIdentifierScheme: 'Art der Steuerkennung',
    schemes: { steuernummer: 'Steuernummer', ustIdNr: 'USt-IdNr.' },
  },
  invoices: {
    createDraft: 'Entwurf erstellen',
    createDraftIntro:
      'Ein Entwurf enthält die Ladevorgänge eines Kunden, die im Abrechnungszeitraum begonnen haben, einen Preis haben und auf keiner anderen Rechnung stehen.',
    customer: 'Kunde',
    chooseCustomer: 'Kunde wählen …',
    billingPeriod: 'Abrechnungszeitraum',
    drafts: 'Entwürfe',
    noDrafts: 'Keine Entwürfe.',
    draft: 'Entwurf',
    draftOf: 'Entwurf für {{name}}',
    number: 'Rechnungsnummer',
    invoiceDate: 'Rechnungsdatum',
    total: 'Gesamtbetrag (brutto)',
    includedVat: 'darin enthaltene Umsatzsteuer ({{rate}})',
    net: 'Nettobetrag',
    lines: 'Ladevorgänge',
    unitPrice: 'Preis je kWh (brutto)',
    amount: 'Betrag (brutto)',
    noAmount: 'kein Betrag',
    review: 'Prüfen',
    preview: 'Vorschau',
    openPreview: 'Vorschau öffnen',
    previewHint:
      'Die Vorschau ist die echte Darstellung der Rechnung, mit Wasserzeichen und ohne Nummer. Sie wird bei jedem Öffnen neu erzeugt.',
    issue: 'Ausstellen',
    issueConfirm:
      'Ausstellen lässt sich nicht rückgängig machen: Die Rechnung erhält ihre Nummer und das heutige Datum, und das PDF wird unveränderlich gespeichert.',
    issueNow: 'Endgültig ausstellen',
    issueBlocked: 'Dieser Entwurf kann noch nicht ausgestellt werden:',
    blockers: {
      operatorName: 'Der Firmenname des Betreibers fehlt.',
      operatorAddress: 'Die Anschrift des Betreibers ist unvollständig.',
      operatorTaxIdentifier: 'Steuernummer oder USt-IdNr. des Betreibers fehlt (Einstellungen).',
      customerAddress: 'Die Anschrift des Kunden ist unvollständig.',
      lineWithoutAmount:
        'Ein Ladevorgang hat keinen Betrag mehr, weil sein Preis oder seine Zählerstände fehlen.',
    },
    deleteDraft: 'Entwurf löschen',
    issued: 'Ausgestellte Rechnungen',
    noIssued: 'Noch keine ausgestellten Rechnungen.',
    openPdf: 'PDF öffnen',
    ofCustomer: 'Rechnungen dieses Kunden',
    testInstanceHint:
      'Diese Version kann Rechnungen noch nicht stornieren. Stellen Sie Rechnungen deshalb nur in einer Testinstallation aus.',
  },
}

export type Messages = typeof de
