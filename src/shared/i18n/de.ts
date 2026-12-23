import type { HoldReason, TransactionCondition } from '../conditions.ts'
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
    moreFound: '{{count}} weitere. Grenzen Sie mit der Suche ein.',
    cancel: 'Abbrechen',
    delete: 'Löschen',
    edit: 'Bearbeiten',
    back: 'Zurück',
    search: 'Suchen',
    none: 'Keine Einträge.',
    failed: 'Das hat nicht geklappt. Versuchen Sie es bitte noch einmal.',
    invalidInput: 'Bitte prüfen Sie Ihre Eingaben.',
    openEnded: 'unbefristet',
    periodFrom: 'Von',
    periodTo: 'Bis',
    yes: 'ja',
    no: 'nein',
    optional: 'optional',
    close: 'Schließen',
    states: { label: 'Status', current: 'gilt heute', future: 'künftig', past: 'abgelaufen' },
    leave: {
      title: 'Änderungen verwerfen?',
      text: 'Ihre Änderungen sind noch nicht gespeichert. Wenn Sie die Seite verlassen, gehen sie verloren.',
      discard: 'Änderungen verwerfen',
      stay: 'Weiter bearbeiten',
    },
  },
  table: {
    size: 'Zeilen je Seite',
    shown: '{{from}}–{{to}} von {{total}}',
    previous: 'Vorherige Seite',
    next: 'Nächste Seite',
    pagesOf: 'Seiten: {{title}}',
    failed: 'Die Daten konnten nicht geladen werden.',
    retry: 'Erneut versuchen',
    reset: 'Suche und Filter zurücksetzen',
    actions: 'Aktionen',
    details: 'Einzelheiten',
    filterBy: 'Nach {{label}} filtern',
    filter: 'Filtern',
  },
  address: {
    street: 'Straße und Hausnummer',
    postalCode: 'Postleitzahl',
    city: 'Ort',
    country: 'Land (Kürzel, z. B. DE)',
  },
  refusals: {
    notPurgeable:
      'Etwas aus Ihrer Auswahl kann nicht mehr gelöscht werden. Die Löschliste wurde neu geladen; bitte wählen Sie erneut aus.',
    purgeLeavesDocumentBehind:
      'Ein ausgewähltes Dokument kann nur zusammen mit den daneben genannten Dokumenten gelöscht werden. Wählen Sie diese mit aus.',
    horizonBeyondRetentionPeriod:
      'Der Aufbewahrungshorizont kann nicht länger sein als die kürzeste Aufbewahrungsfrist: Die Synchronisierung würde die Ladevorgänge gelöschter Dokumente wieder zurückkopieren.',
    retentionPeriodBelowHorizon:
      'Damit wäre eine Aufbewahrungsfrist kürzer als der Aufbewahrungshorizont: Die Synchronisierung würde die Ladevorgänge gelöschter Dokumente wieder zurückkopieren. Verkürzen Sie zuerst den Aufbewahrungshorizont.',
    userHasActs:
      'Eine aufgezeichnete Handlung nennt diesen Benutzer. Der Eintrag kann nicht gelöscht werden.',
    customerArchived:
      'Dieser Kunde ist archiviert. Er erhält keine Zuordnungen und keine Entwürfe. Stellen Sie ihn zuerst wieder her.',
    customerNotArchived: 'Dieser Kunde ist nicht archiviert.',
    customerHasIssuedDocuments:
      'An diesen Kunden wurden Dokumente ausgestellt. Er kann nicht gelöscht, sondern nur archiviert werden.',
    customerWithoutIssuedDocuments:
      'Dieser Kunde hat nie ein Dokument erhalten. Er wird nicht archiviert, sondern gelöscht.',
    customerArchiveBlocked:
      'Der Kunde hat noch Entwürfe oder Ladevorgänge, die nicht abgerechnet oder noch ohne Ladebeleg sind. Bringen Sie diese zuerst auf ein ausgestelltes Dokument oder verwerfen Sie sie.',
    notFound: 'Diesen Eintrag gibt es nicht mehr.',
    syncFailed:
      'CitrineOS konnte nicht gelesen werden. Es wurde nichts übernommen. Versuchen Sie es später noch einmal.',
    syncRunning: 'Es läuft bereits eine Synchronisierung. Warten Sie, bis sie beendet ist.',
    syncSchemaMismatch:
      'Die Synchronisierung ist angehalten: CitrineOS stellt nicht mehr alles bereit, was gelesen wird.',
    noTransactionsForDraft:
      'Im Zeitraum gibt es keine Ladevorgänge, die auf einen Entwurf kommen können.',
    issueBlocked: 'Der Entwurf kann noch nicht ausgestellt werden. Es fehlen Angaben.',
    notADraft: 'Dieses Dokument ist kein Entwurf mehr.',
    priceVersionExists: 'Für diesen Tag gibt es bereits einen Preis.',
    priceVersionOnIssuedInvoice:
      'Mit diesem Preis wurde bereits eine Rechnung ausgestellt. Er kann nicht mehr geändert oder gelöscht werden.',
    tariffIsDefault:
      'Das ist der Standardtarif. Er kann weder archiviert noch gelöscht werden. Machen Sie zuerst einen anderen Tarif zum Standardtarif.',
    tariffArchived:
      'Dieser Tarif ist archiviert. Er kann keiner Zuordnung neu gegeben werden und nicht Standardtarif sein.',
    tariffOnIssuedInvoice:
      'Mit diesem Tarif wurde bereits eine Rechnung ausgestellt. Er kann nicht mehr gelöscht, nur noch archiviert werden.',
    tariffOnAssignment:
      'Eine Zuordnung nennt diesen Tarif. Geben Sie ihr zuerst einen anderen Tarif.',
    assignmentOnIssuedInvoice:
      'Ladevorgänge dieser Zuordnung stehen auf einem ausgestellten Dokument. Sie kann nicht mehr gelöscht werden.',
    discrepancyNotOpen:
      'Diese Abweichung ist bereits beendet: Sie wurde bestätigt oder hat sich von selbst erledigt.',
    assignmentLeavesIssuedTransaction:
      'Ladevorgänge dieser Zuordnung stehen auf einem ausgestellten Dokument. Die Zuordnung muss diese Ladevorgänge weiter abdecken: Sie kann frühestens am Tag des letzten von ihnen enden.',
    assignmentEndsBeforeItStarts: 'Das Ende der Zuordnung liegt vor ihrem Beginn.',
    receiptOnlyHasNoTariff:
      'Eine Zuordnung mit der Abrechnungsart „Nur Ladebeleg“ hat keinen Tarif. Ihre Ladevorgänge werden mit der Kostenbasis bewertet.',
    assignmentNotReceiptOnly:
      'Kostenbasis, Fahrzeug und Arbeitgeber gibt es nur bei einer Zuordnung mit der Abrechnungsart „Nur Ladebeleg“.',
    employerNameMissing:
      'Zur Anschrift des Arbeitgebers fehlt der Name. Tragen Sie den Arbeitgeber ein.',
    costBasisMissing:
      'Eine Zuordnung mit der Abrechnungsart „Nur Ladebeleg“ braucht eine Kostenbasis.',
    costBasisMethodUnknown: 'Diese Kostenbasis gibt es hier nicht.',
    costBasisMethodStart:
      'Eine Kostenbasis gilt ab dem Beginn der Zuordnung oder ab einem späteren Tag, an dem ein neuer Belegzeitraum beginnen muss.',
    periodEndsBeforeItStarts: 'Das Ende des Zeitraums liegt vor seinem Beginn.',
    periodOverlap:
      'Der Zeitraum überschneidet sich mit einer anderen Zuordnung oder Befreiung dieser Autorisierung.',
    transactionOnIssuedDocument:
      'Dieser Ladevorgang steht auf einem ausgestellten Dokument. Er kann nicht verworfen werden.',
    transactionAlreadyDismissed: 'Dieser Ladevorgang ist bereits verworfen.',
    transactionNotDismissed: 'Dieser Ladevorgang ist nicht verworfen.',
    transactionNotHeld: 'Dieser Ladevorgang ist nicht zurückgehalten.',
    transactionNotReleasable:
      'Dieser Ladevorgang kann nicht freigegeben werden: Ein Zählerstand fehlt, oder der Zählerstand am Ende liegt unter dem am Beginn. Er kann nur verworfen werden.',
    ibanInvalid: 'Die IBAN ist nicht gültig. Bitte prüfen Sie die Eingabe.',
    bicInvalid: 'Der BIC ist nicht gültig. Ein BIC hat 8 oder 11 Zeichen.',
    logoTooLarge: 'Die Datei ist zu groß. Ein Logo darf höchstens 512 KB haben.',
    logoUnreadable:
      'Diese Datei kann nicht als Logo verwendet werden. Erlaubt sind PNG- und JPEG-Dateien.',
    numberCouldRepeat:
      'Mit diesem Format und Startwert könnte eine bereits vergebene Nummer noch einmal entstehen. Wählen Sie einen höheren Startwert oder ein anderes Präfix.',
    numberFormatOfOtherRange:
      'Der andere Nummernkreis hat bereits dieses Format. Wählen Sie ein anderes Präfix.',
    numberFormatNotAllowed:
      'Dieses Format ist nach dem Recht, das für diese Instanz gilt, für diesen Nummernkreis nicht zulässig.',
    overrideExists:
      'Für diesen Referenzwert gibt es ab diesem Tag bereits eine Überschreibung. Entfernen Sie sie zuerst.',
    overrideNotForAYear:
      'Dieser Referenzwert gilt je Kalenderjahr. Eine Überschreibung gilt für ein ganzes Jahr.',
    notAnIssuedInvoice: 'Diese Rechnung ist noch nicht ausgestellt.',
    notAnIssuedChargingReceipt: 'Dieser Ladebeleg ist noch nicht ausgestellt.',
    chargingReceiptAlreadyWithdrawn: 'Dieser Ladebeleg ist bereits zurückgezogen.',
    costBasisMethodBlocked:
      'Es ist ein Ladebeleg ausgestellt, der mit der Kostenbasis bewertet wurde, die Sie ändern. Sie lässt sich erst ändern, wenn alle diese Ladebelege zurückgezogen sind.',
    invoiceAlreadyCancelled: 'Diese Rechnung ist bereits storniert.',
    cancellationInvoiceCannotBeCancelled:
      'Dieses Dokument storniert selbst eine Rechnung ({{cancellationInvoice}}). Es kann nicht storniert werden.',
    noPaymentStatus:
      'Eine stornierte Rechnung und das Dokument, das sie storniert ({{cancellationInvoice}}), haben keinen Zahlungsstatus.',
    emailNotConfigured:
      'Diese Instanz versendet keine E-Mails: Es sind keine SMTP-Einstellungen hinterlegt.',
    cancelledInvoiceNotEmailed:
      'Eine stornierte Rechnung kann nicht mehr per E-Mail versendet werden. Sie bleibt herunterladbar.',
    withdrawnChargingReceiptNotEmailed:
      'Ein zurückgezogener Ladebeleg kann nicht mehr per E-Mail versendet werden. Er bleibt herunterladbar.',
    archivedCustomerNotEmailed:
      'Die Dokumente eines archivierten Kunden können nicht per E-Mail versendet werden. Sie bleiben herunterladbar.',
    userWithoutEmail: 'Zu Ihrem Benutzer ist keine E-Mail-Adresse bekannt.',
  } satisfies Record<Refusal, string>,
  sync: {
    run: 'Jetzt synchronisieren',
    running: 'Wird synchronisiert …',
    done_one:
      '{{count}} neuer Ladevorgang übernommen ({{authorizations}} Autorisierungen, {{stations}} Ladestationen gelesen).',
    done_other:
      '{{count}} neue Ladevorgänge übernommen ({{authorizations}} Autorisierungen, {{stations}} Ladestationen gelesen).',
    lastSuccess: 'Letzte Synchronisierung',
    never: 'noch nie',
    bySystem: 'System',
    stale:
      'Die letzte erfolgreiche Synchronisierung ist älter als 24 Stunden. Neuere Ladevorgänge können fehlen.',
    schemaMismatch:
      'Die Synchronisierung ist angehalten: CitrineOS stellt nicht mehr alles bereit, was gelesen wird. Es fehlt: {{missing}}. Die Anwendung arbeitet mit den bereits übernommenen Daten weiter.',
    failed:
      'Die Synchronisierung vom {{time}} ist fehlgeschlagen. Es wurde nichts übernommen; sie wird automatisch wiederholt. Fehler: {{message}}',
  },
  transactions: {
    period: 'Zeitraum',
    periods: {
      lastTwelveMonths: 'Letzte 12 Monate',
      previousMonth: 'Letzter Monat',
      previousYear: 'Letztes Jahr',
      all: 'Alle Zeiträume',
    },
    startedFrom: 'Begonnen von',
    startedTo: 'Begonnen bis',
    outside: {
      intro: 'Außerhalb dieses Zeitraums:',
      failed:
        'Ob es außerhalb dieses Zeitraums nicht zugeordnete oder zurückgehaltene Ladevorgänge gibt, ließ sich nicht ermitteln.',
      unassigned_one: '{{count}} nicht zugeordneter Ladevorgang',
      unassigned_other: '{{count}} nicht zugeordnete Ladevorgänge',
      held_one: '{{count}} zurückgehaltener Ladevorgang',
      held_other: '{{count}} zurückgehaltene Ladevorgänge',
    },
    allCustomers: 'Alle Kunden',
    allAuthorizations: 'Alle Autorisierungen',
    allStations: 'Alle Ladestationen',
    holdReason: 'Grund der Zurückhaltung',
    released: 'Freigegeben',
    dismissed: 'Verworfen',
    by: '{{user}}, {{time}}',
    intro:
      'Beendete Ladevorgänge, wie sie aus CitrineOS übernommen wurden. Laufende Ladevorgänge erscheinen erst nach ihrem Ende.',
    position: 'Pos.',
    evse: 'Ladepunkt {{number}}',
    start: 'Beginn',
    end: 'Ende',
    station: 'Ladestation',
    authorization: 'Autorisierung',
    meterStart: 'Zählerstand Beginn (kWh)',
    meterStop: 'Zählerstand Ende (kWh)',
    quantity: 'Menge (kWh)',
    noAuthorization: 'ohne Autorisierung',
    notPriceableHint:
      'Nicht bepreisbar: Der Tarif der Zuordnung hat für den Tag des Beginns keinen Preis. Solche Ladevorgänge kommen auf keinen Entwurf, bis unter „Tarife“ ein Preis ergänzt ist. Bei der Abrechnungsart „Nur Ladebeleg“ fehlt der Kostenbasis ein Wert: der Strompreis des Haushalts für den Tag des Beginns (beim Kunden unter „Zuordnungen“) oder der gesetzliche Wert für das Jahr (unter „Einstellungen“).',
    emptyPeriod:
      'Keine Ladevorgänge in den letzten 12 Monaten. Wählen Sie „Alle Zeiträume“ oder starten Sie eine Synchronisierung.',
    restoreCustomer: 'Kunde wiederherstellen',
    ofArchivedCustomerHint:
      'Für einen archivierten Kunden wird nichts erstellt. Stellen Sie den Kunden wieder her oder verwerfen Sie den Ladevorgang.',
    emptyFilter: 'Kein Ladevorgang passt zu Zeitraum und Filtern.',
    customer: 'Kunde',
    condition: 'Zustand',
    allConditions: 'Alle Zustände',
    conditions: {
      ofArchivedCustomer: 'Ladevorgang eines archivierten Kunden',
      zeroQuantity: 'Keine Menge',
      dismissed: 'Verworfen',
      held: 'Zurückgehalten',
      unassigned: 'Nicht zugeordnet',
      exempt: 'Befreit',
      notPriceable: 'Nicht bepreisbar',
      uninvoiced: 'Nicht abgerechnet',
      unreceipted: 'Noch ohne Ladebeleg',
      onDraft: 'Auf einem Entwurf',
      onIssuedDocument: 'Auf einem ausgestellten Dokument',
    } satisfies Record<TransactionCondition, string>,
    dismiss: 'Verwerfen',
    dismissTitle: 'Ladevorgang verwerfen',
    dismissIntro:
      'Ein verworfener Ladevorgang kommt auf kein Dokument, bis er wiederhergestellt wird. Grund, Benutzer und Zeitpunkt werden festgehalten.',
    dismissReason: 'Grund',
    restore: 'Wiederherstellen',
    dismissedBy: '{{reason}} ({{user}}, {{time}})',
    holdReasons: {
      readingMissing: 'Ein Zählerstand fehlt.',
      readingsBackwards: 'Der Zählerstand am Ende liegt unter dem am Beginn.',
      totalContradicts:
        'Die Differenz der Zählerstände weicht um mehr als 0,01 kWh von der Summe ab, die CitrineOS meldet.',
    } satisfies Record<HoldReason, string>,
    citrineosTotal: 'CitrineOS meldet {{total}} kWh.',
    release: 'Freigeben',
    releaseTitle: 'Ladevorgang freigeben',
    releaseIntro:
      'Mit der Freigabe gilt die Differenz der Zählerstände als Menge: {{quantity}} kWh. Eine Menge wird nie von Hand eingegeben. Benutzer und Zeitpunkt werden festgehalten; die Freigabe lässt sich nicht zurücknehmen, der Ladevorgang aber weiterhin verwerfen.',
    releaseStale:
      'Bringt eine spätere Synchronisierung andere Zählerstände, gilt die Freigabe für sie nicht.',
    heldHint:
      'Zurückgehalten: Die Menge ist zweifelhaft, deshalb kommt der Ladevorgang auf keinen Entwurf. Er verlässt den Zustand von selbst, sobald eine Synchronisierung stimmige Daten bringt. Liegen beide Zählerstände vor und laufen sie nicht rückwärts, können Sie ihn freigeben; sonst nur verwerfen.',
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
    noCustomers: 'Es gibt noch keine Kunden. Legen Sie zuerst unter „Kunden“ einen an.',
    withoutAuthorization: 'Ohne Autorisierung',
    noRawToken: 'kein Token festgehalten',
    withoutAuthorizationHint:
      'Ladevorgänge ohne Autorisierung wurden mit einem Token gestartet, das CitrineOS nicht kennt. Sie lassen sich weder zuordnen noch befreien, nur verwerfen. Legen Sie die Autorisierung in CitrineOS an, damit künftige Ladevorgänge dieses Tokens zugeordnet werden können.',
    dismissGroupTitle: 'Ladevorgänge ohne Autorisierung verwerfen',
    dismissGroupIntro_one:
      'Verwirft den einen nicht zugeordneten Ladevorgang dieses Tokens ({{token}}). Grund, Benutzer und Zeitpunkt werden festgehalten.',
    dismissGroupIntro_other:
      'Verwirft die {{count}} nicht zugeordneten Ladevorgänge dieses Tokens ({{token}}). Grund, Benutzer und Zeitpunkt werden festgehalten.',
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
    save: 'Stammdaten speichern',
    noEmail: 'keine: Dokumente nur zum Herunterladen',
    tabs: {
      label: 'Bereiche des Kunden',
      assignments: 'Zuordnungen',
      transactions: 'Ladevorgänge',
      documents: 'Dokumente',
      masterData: 'Stammdaten',
    },
    figures: {
      currentAssignments: 'Aktuelle Zuordnungen',
      openInvoices: 'Offene Rechnungen',
      overdue: 'davon überfällig: {{count}}',
      openAmount: 'Offener Betrag',
      lastDocument: 'Letztes Dokument',
    },
    companyName: 'Firmenname',
    contactPerson: 'Ansprechperson',
    email: 'E-Mail-Adresse',
    emailHint:
      'Höchstens eine Adresse. Mit ihr erklären Sie, dass der Kunde Dokumente per E-Mail annimmt.',
    defaultBillingMode: 'Abrechnungsart für neue Zuordnungen',
    taxIdentifier: '{{label}} (optional)',
    search: 'Name oder Kundennummer',
    filterLabel: 'Kunden filtern',
    filters: { active: 'Aktive', archived: 'Archivierte' },
    emptyArchived: 'Es gibt keine archivierten Kunden.',
    noMatch: 'Kein Kunde passt zu dieser Suche.',
    addressHint: 'Die Anschrift ist nötig, um eine Rechnung auszustellen.',
    customerReference: 'Kundenreferenz',
    customerReferenceHint:
      'Optional, etwa eine Kostenstelle oder Bestellnummer. Steht auf Rechnungen als „Ihr Zeichen“ oder „Your reference“.',
    documentLanguage: 'Dokumentsprache',
    documentLanguageHint:
      'Die Sprache der Dokumente dieses Kunden. Ein Dokument hat genau eine Sprache; sie wird beim Ausstellen festgeschrieben. Eine Änderung wirkt nur auf künftige Dokumente.',
    empty: 'Noch keine Kunden.',
  },
  removal: {
    deleteIntro:
      'Dieser Kunde hat nie ein Dokument erhalten. Mit ihm werden seine Zuordnungen und Entwürfe gelöscht; seine Ladevorgänge sind danach wieder nicht zugeordnet. Seine Kundennummer wird nicht neu vergeben.',
    delete: 'Kunde löschen',
    deleteConfirm: 'Soll der Kunde „{{name}}“ endgültig gelöscht werden?',
    archiveIntro:
      'An diesen Kunden wurden Dokumente ausgestellt. Er kann deshalb nicht gelöscht, sondern nur archiviert werden: Er verschwindet aus Listen und Auswahlfeldern, alle Zuordnungen enden heute, und er erhält keine neuen Entwürfe und keine E-Mails. Seine ausgestellten Dokumente bleiben lesbar und herunterladbar, seine Stammdaten unverändert.',
    archive: 'Kunde archivieren',
    archiveConfirm: 'Soll der Kunde „{{name}}“ archiviert werden? Alle Zuordnungen enden heute.',
    blocked:
      'Der Kunde kann noch nicht archiviert werden. Rechnen Sie Folgendes zuerst ab oder verwerfen Sie es:',
    drafts: {
      invoice: 'Rechnungsentwurf für {{period}}',
      chargingReceipt: 'Ladebeleg-Entwurf für {{period}}',
    },
    transaction: 'Ladevorgang vom {{time}} ({{condition}})',
    archived:
      'Dieser Kunde ist seit {{time}} archiviert. Er erhält keine Zuordnungen, keine Entwürfe und keine E-Mails; seine ausgestellten Dokumente bleiben erhalten.',
    restore: 'Kunde wiederherstellen',
    restoreConfirm: 'Soll der Kunde „{{name}}“ wiederhergestellt werden?',
    restoreHint: 'Beendete Zuordnungen bleiben beendet.',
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
    billingModes: { invoiced: 'Rechnung', receiptOnly: 'Nur Ladebeleg' },
    billingModeHint: 'Die Abrechnungsart lässt sich später nicht mehr ändern.',
    tariff: 'Tarif',
    tariffOrCostBasis: 'Tarif oder Kostenbasis',
    customer: 'Kunde',
    label: 'Bezeichnung der Autorisierung',
    edit: 'Zeitraum der Zuordnung von {{label}} ändern',
    editIntro:
      'Eine Änderung wirkt nur auf Ladevorgänge, die auf keinem ausgestellten Dokument stehen. Ohne „Gültig bis“ läuft die Zuordnung weiter.',
    earliestEnd:
      'Ladevorgänge dieser Zuordnung stehen auf einem ausgestellten Dokument. Sie kann nicht mehr gelöscht werden und frühestens am {{day}} enden.',
    tariffHint:
      'Ohne Auswahl gilt der Standardtarif. Eine Änderung wirkt nur auf Ladevorgänge, die auf keinem ausgestellten Dokument stehen.',
    defaultTariff: 'Standardtarif ({{name}})',
    archivedTariff: '{{name}} (archiviert)',
    netTariffForPrivateCustomer:
      'Dieser Kunde ist eine Privatperson, aber ein Tarif mit Nettopreisen gilt für die Zuordnung von {{labels}}. Das ist zulässig; die Rechnung weist dann Nettopreise aus und schlägt die Umsatzsteuer auf.',
    bothPriceKinds:
      'Die aktuellen Zuordnungen dieses Kunden führen zu Tarifen mit Brutto- und mit Nettopreisen. Der Kunde erhält je Abrechnungszeitraum zwei Rechnungen: eine mit Bruttopreisen und eine mit Nettopreisen.',
    add: 'Autorisierung zuordnen',
    assignment: 'Zuordnung',
    periodAndMode: 'Zeitraum und Abrechnung',
    savePeriod: 'Zeitraum speichern',
    lastDay: 'Letzter Tag',
    end: 'Zuordnung beenden',
    endTitle: 'Zuordnung von {{label}} beenden',
    endIntro:
      'Ladevorgänge nach dem letzten Tag gehören nicht mehr zu diesem Kunden; die Autorisierung ist danach wieder frei. Ladevorgänge bis dahin kommen weiter auf Dokumente dieses Kunden.',
    hasEnded: 'Ist am {{day}} beendet worden.',
    tariffOfAssignment: 'Gilt für diese Zuordnung',
    noFreeAuthorization:
      'Keine freie Autorisierung gefunden. Neue kommen mit der nächsten Synchronisierung.',
    alsoTaken: 'Auch heute zugeordnete und befreite anzeigen',
    firstTransactionHint: 'Vorbelegt mit dem Tag des ersten Ladevorgangs dieser Autorisierung.',
    empty: 'Diesem Kunden ist noch keine Autorisierung zugeordnet.',
    noAuthorizations:
      'Es sind noch keine Autorisierungen bekannt. Synchronisieren Sie zuerst unter „Ladevorgänge“.',
    saveTariff: 'Tarif speichern',
    tariffTitle: 'Tarif der Zuordnung von {{label}}',
    delete: 'Zuordnung löschen',
    deleteConfirm:
      'Soll die Zuordnung von {{label}} ({{period}}) gelöscht werden? Ihre Ladevorgänge sind danach wieder nicht zugeordnet und stehen auf keinem Rechnungsentwurf mehr. Ladebeleg-Entwürfe, Kostenbasis und Strompreise der Zuordnung werden mit ihr gelöscht.',
  },
  costBasis: {
    title: 'Kostenbasis',
    change: 'Kostenbasis ändern',
    receiptOnlyExplanation:
      '„Nur Ladebeleg“ ist für das Laden zu Hause gedacht: Der Haushalt bezahlt den Strom selbst, und der Ladebeleg dient zum Beispiel der Erstattung durch den Arbeitgeber. Er ist keine Rechnung und begründet keine Forderung. Wer den Strom bei Ihnen bezahlt, sollte eine Rechnung bekommen und diese beim Arbeitgeber einreichen.',
    method: 'Kostenbasis',
    methods: {
      householdSupplierPrice: 'Strompreis des Haushalts',
      quantityOnly: 'Nur Mengen, ohne Preis',
    },
    chooseMethod: 'Kostenbasis wählen …',
    methodHint:
      'Womit die Energie auf dem Ladebeleg bewertet wird. Ein Tarif gilt für diese Zuordnung nicht.',
    householdPrice: 'Strompreis je kWh',
    firstPriceHint:
      'Aus dem Stromliefervertrag des Haushalts, gültig ab Beginn der Zuordnung. Bis zu 4 Nachkommastellen. Lässt sich später ergänzen und ändern.',
    householdPrices: 'Strompreise des Haushalts',
    householdPriceHint:
      'Der Preis je kWh aus dem Stromliefervertrag des Haushalts, jeweils ab einem Tag. Einen Grundpreisanteil oder den Durchschnitt eines dynamischen Tarifs rechnen Sie selbst ein. Preise lassen sich jederzeit ändern.',
    noHouseholdPrice:
      'Noch kein Preis. Ladevorgänge mit dieser Kostenbasis sind bis dahin nicht bepreisbar.',
    setPrice: 'Preis speichern',
    perKwh: '{{price}} je kWh',
    noValue: 'kein Wert',
    vehicleReference: 'Fahrzeug',
    vehicleReferenceHint:
      'Zum Beispiel das Kennzeichen. Ohne diese Angabe lässt sich kein Ladebeleg ausstellen.',
    employerName: 'Arbeitgeber (optional)',
    employer: 'Arbeitgeber',
    employerAddressOf: 'Anschrift des Arbeitgebers',
    vehicleReferenceMissing: 'Ohne Fahrzeug lässt sich kein Ladebeleg ausstellen.',
    saveDetails: 'Fahrzeug und Arbeitgeber speichern',
    addMethod: 'Kostenbasis ab einem Tag festlegen',
    firstMethodStays: 'Mit ihr beginnt die Zuordnung. Sie lässt sich nur ändern.',
    addPrice: 'Strompreis hinzufügen',
    changePrice: 'Strompreis ändern',
    replacesEntry: 'Ab diesem Tag gibt es schon einen Eintrag. Er wird ersetzt.',
    valueMissing:
      'Für die Kostenbasis fehlt ein Wert. Ladevorgänge ohne Wert sind nicht bepreisbar und kommen auf keinen Ladebeleg.',
    employerNameHint:
      'Mit Arbeitgeber geht der Ladebeleg vom Kunden an den Arbeitgeber, ohne von Ihnen an den Kunden.',
    employerAddress: 'Anschrift des Arbeitgebers (optional)',
    detailsTitle: 'Fahrzeug und Arbeitgeber',
    methodsTitle: 'Kostenbasis nach Zeitraum',
    validFrom: 'Gültig ab',
    fromStart: '{{day}} (Beginn der Zuordnung)',
    methodStartHint:
      'Der Beginn der Zuordnung oder ein späterer Tag, an dem ein neuer Belegzeitraum beginnen muss.',
    setMethod: 'Kostenbasis speichern',
    changeWithinYear:
      'Diese Änderung gilt ab einem Tag, der schon begonnen hat. Die Ladevorgänge ab diesem Tag werden dann anders bewertet als bisher. Ist für sie ein Ladebeleg ausgestellt, ist die Änderung gesperrt.',
    deleteMethod: 'Kostenbasis löschen',
    deleteMethodConfirm:
      'Soll die Kostenbasis „{{name}}“ ab {{day}} gelöscht werden? Ab diesem Tag gilt dann wieder die Kostenbasis davor.',
    deletePrice: 'Strompreis löschen',
    deletePriceConfirm:
      'Soll der Strompreis {{price}} ab {{day}} gelöscht werden? Wo der Strompreis des Haushalts die Kostenbasis ist, gilt ab diesem Tag dann wieder der Preis davor. Gibt es keinen, sind diese Ladevorgänge nicht bepreisbar.',
  },
  periodConflict: {
    assignment:
      'Der Zeitraum überschneidet sich mit der Zuordnung dieser Autorisierung zu {{customer}} ({{period}}).',
    exemption:
      'Der Zeitraum überschneidet sich mit einer Befreiung dieser Autorisierung ({{period}}).',
  },
  authorizations: {
    filterLabel: 'Autorisierungen filtern',
    filters: {
      all: 'Alle',
      assigned: 'Zugeordnet',
      exempt: 'Befreit',
      neither: 'Weder noch',
    },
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
    search: 'Nach Bezeichnung oder Kennung suchen',
    noMatch: 'Keine Autorisierung passt zu dieser Suche.',
    labelIntro:
      'Die Bezeichnung steht in Listen und auf Dokumenten. Ohne eigenen Text gilt der Name aus CitrineOS, sonst die Kennung. Ein ausgestelltes Dokument behält die Bezeichnung, die bei der Ausstellung galt.',
    ownLabel: 'Eigener Text',
    citrineosName: 'Name in CitrineOS',
    changeLabel: 'Bezeichnung ändern',
    saveLabel: 'Bezeichnung speichern',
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
  stations: {
    intro:
      'Jede Ladestation, die CitrineOS kennt. Name und Protokoll stammen aus CitrineOS und lassen sich hier nicht ändern. Die Messangabe ist Ihre eigene Erklärung, wie die Ladestation misst. Die Anwendung prüft sie nicht, lässt ihretwegen keinen Ladevorgang aus und ändert keinen Preis. Sie bestimmt, wie ein Dokument die Herkunft der Energiemengen beschreibt. Ein ausgestelltes Dokument behält die Messangabe, die bei der Ausstellung galt.',
    name: 'Name',
    protocol: 'Protokoll',
    meteringStatement: 'Messangabe',
    meteringStatementOf: 'Messangabe der Ladestation {{station}}',
    statements: {
      signedRecords: 'Signierte Messdatensätze',
      conformityAssessedMeter: 'Konformitätsbewerteter Zähler',
      notStated: 'Keine Angabe',
    },
    notStatedMark: 'Messangabe: keine Angabe',
    changedBy: 'Geändert von',
    changedAt: 'Geändert am',
    filterLabel: 'Ladestationen filtern',
    filters: { all: 'Alle', notStated: 'Ohne Messangabe' },
    emptyFilter: 'Keine Ladestation ist ohne Messangabe.',
    empty: 'Noch keine Ladestationen. Synchronisieren Sie zuerst unter „Ladevorgänge“.',
    change: 'Messangabe ändern',
    save: 'Messangabe speichern',
    changeHint:
      'Die Messangabe ist Ihre eigene Erklärung. Ausgestellte Dokumente behalten die Messangabe, die bei der Ausstellung galt.',
  },
  bookkeepingExport: {
    title: 'Buchhaltungsexport',
    intro:
      'Ein ZIP für die Steuerberatung oder eine Betriebsprüfung: Tabellen (CSV) aller Dokumente, die in der Spanne ausgestellt wurden, mit den Original-PDFs und einer Beschreibung. Der Export wird nicht gespeichert und nirgends vermerkt.',
    from: 'Ausgestellt von',
    to: 'Ausgestellt bis',
    presets: {
      previousMonth: 'Letzter Monat',
      previousQuarter: 'Letztes Quartal',
      previousYear: 'Letztes Jahr',
    },
    download: 'Export herunterladen',
    invalidSpan: 'Die Spanne endet vor ihrem Beginn.',
  },
  customerDataExport: {
    download: 'Kundendaten exportieren',
    note: 'ZIP mit Stammdaten, Zuordnungen, Ladevorgängen, Zustellungen und allen PDFs, für die Auskunft an den Kunden. Der Export wird nicht gespeichert.',
  },
  exemptions: {
    add: 'Befreiung hinzufügen',
    edit: 'Befreiung ändern',
    changePeriod: 'Zeitraum ändern',
    title: '{{label}} befreien',
    exempt: 'Befreien',
    save: 'Befreiung speichern',
    intro:
      'Ladevorgänge, die in einer Befreiung beginnen, werden nicht abgerechnet, zum Beispiel die der eigenen Karte des Betreibers.',
    validFrom: 'Befreit ab',
    validTo: 'Befreit bis (optional)',
    delete: 'Befreiung löschen',
    deleteConfirm:
      'Soll die Befreiung ({{period}}) gelöscht werden? Ladevorgänge aus diesem Zeitraum sind danach nicht mehr befreit.',
  },
  retention: {
    horizon: {
      title: 'Aufbewahrungshorizont',
      intro:
        'Ladevorgänge, die nie auf ein Dokument kommen (nicht zugeordnete, verworfene, zurückgehaltene und befreite Ladevorgänge sowie solche ohne Menge), können so viele Jahre nach dem Ende des Jahres gelöscht werden, in dem sie begonnen haben. Die Synchronisierung ignoriert ältere Ladevorgänge, damit gelöschte Ladevorgänge nicht wieder aus CitrineOS kopiert werden.',
      years: 'Jahre nach Jahresende',
      change: 'Aufbewahrungshorizont ändern',
      save: 'Aufbewahrungshorizont speichern',
      syncFrom: 'Die Synchronisierung kopiert Ladevorgänge ab',
      hint: 'Standard: {{years}} Jahre.',
      limit:
        'Höchstens {{years}} Jahre, die kürzeste Aufbewahrungsfrist: Die Ladevorgänge eines gelöschten Dokuments bleiben älter als der Horizont, die Synchronisierung kopiert sie also nie zurück.',
    },
    purge: {
      title: 'Löschliste',
      intro:
        'Was seine Aufbewahrungsfrist oder den Aufbewahrungshorizont überschritten hat. Nichts wird automatisch gelöscht: Sie wählen aus und bestätigen. Eine Löschung kann nicht rückgängig gemacht werden. Eine offene Steuerfestsetzung oder Prüfung kann die Aufbewahrungspflicht verlängern; prüfen Sie das vor dem Löschen.',
      empty: 'Nichts hat seine Aufbewahrungsfrist oder den Aufbewahrungshorizont überschritten.',
      documents: 'Dokumente nach Ablauf der Aufbewahrungsfrist',
      transactions: 'Ladevorgänge auf keinem Dokument, jenseits des Aufbewahrungshorizonts',
      assignments: 'Beendete Zuordnungen, auf die sich nichts mehr bezieht',
      exemptions: 'Beendete Befreiungen, auf die sich nichts mehr bezieht',
      select: 'Auswählen',
      selectAll: 'Alle auswählen',
      selectNone: 'Keine auswählen',
      number: 'Nummer',
      kind: 'Art',
      kinds: {
        invoice: 'Rechnung',
        cancellationInvoice: '{{cancellationInvoice}}',
        chargingReceipt: 'Ladebeleg',
      },
      issuedOn: 'Ausstellungsdatum',
      retainedUntil: 'Aufzubewahren bis',
      customer: 'Kunde',
      together: 'nur zusammen mit {{numbers}}',
      started: 'Beginn',
      station: 'Ladestation',
      authorization: 'Autorisierung',
      condition: 'Zustand',
      period: 'Zeitraum',
      purge: 'Auswahl löschen ({{count}})',
      confirmTitle: 'Endgültig löschen',
      confirm:
        'Sie löschen endgültig: {{documents}} Dokumente mit ihren PDFs, Zustellungen und Ladevorgänge, {{transactions}} Ladevorgänge auf keinem Dokument, {{assignments}} Zuordnungen und {{exemptions}} Befreiungen. Von jedem Dokument bleiben nur Nummer, Art, Ausstellungsdatum, Kundennummer und diese Löschung mit Ihrem Namen. Das kann nicht rückgängig gemacht werden.',
      confirmButton: 'Jetzt löschen',
      typeWord: 'Zum Bestätigen „{{word}}“ eingeben',
      word: 'löschen',
      done: 'Gelöscht: {{documents}} Dokumente, {{transactions}} Ladevorgänge, {{assignments}} Zuordnungen, {{exemptions}} Befreiungen, {{customers}} archivierte Kunden.',
    },
    users: {
      title: 'Benutzer',
      intro:
        'Alle, die sich angemeldet haben. Ein Benutzer wird bei der ersten Anmeldung angelegt und kann hier nicht bearbeitet werden; der Zugang wird im Anmeldedienst verwaltet. Ein Eintrag bleibt, solange eine aufbewahrte Handlung ihn nennt. Ein Benutzer, der nie eine aufgezeichnete Handlung vorgenommen hat, kann gelöscht werden.',
      name: 'Name',
      email: 'E-Mail',
      firstLogin: 'Erste Anmeldung',
      lastLogin: 'Letzte Anmeldung',
      delete: 'Löschen',
      deleteTitle: 'Benutzer löschen',
      deleteConfirm:
        'Den Benutzer {{name}} löschen? Eine offene Sitzung dieses Benutzers endet. Meldet sich die Person erneut an, wird ein neuer Eintrag angelegt.',
      named: 'in aufgezeichneten Handlungen genannt',
    },
  },
  tariffs: {
    intro:
      'Ein Tarif enthält die Preise, zu denen Ladevorgänge abgerechnet werden. Der Standardtarif gilt für jede Zuordnung, die keinen anderen Tarif nennt. Jeder Tarif hat eine Preisart: Seine Preise sind Bruttopreise, enthalten also die Umsatzsteuer, oder Nettopreise, zu denen die Umsatzsteuer hinzukommt.',
    priceKind: 'Preisart',
    priceKinds: { gross: 'Bruttopreise', net: 'Nettopreise' },
    priceKindWords: { gross: 'brutto', net: 'netto' },
    priceKindHint:
      'Bruttopreise enthalten die Umsatzsteuer, zu Nettopreisen kommt sie hinzu. Die Preisart lässt sich nach dem Anlegen nicht mehr ändern. Unter einer Besteuerungsart ohne Umsatzsteuer hat sie keine Wirkung.',
    defaultMakesBothPriceKinds:
      'Durch diese Änderung führen die aktuellen Zuordnungen dieser Kunden zu Tarifen mit Brutto- und mit Nettopreisen. Jeder von ihnen erhält je Abrechnungszeitraum zwei Rechnungen: {{customers}}',
    name: 'Name',
    nameHint: 'Der Name dient nur Ihrer Übersicht. Er wird nirgends gedruckt.',
    currentPrice: 'Preis je kWh heute',
    currentFlatFee: 'Pauschale heute',
    noPrice: 'kein Preis',
    status: 'Status',
    default: 'Standardtarif',
    archived: 'Archiviert',
    new: 'Neuer Tarif',
    create: 'Tarif anlegen',
    empty: 'Noch keine Tarife.',
    rename: 'Tarif umbenennen',
    saveName: 'Namen speichern',
    savePriceVersion: 'Preis speichern',
    isDefault: 'Dies ist der Standardtarif.',
    makeDefaultConfirm: 'Soll „{{name}}“ zum Standardtarif werden?',
    restoreHint: 'Der Tarif wird dann bei neuen Zuordnungen wieder angeboten.',
    makeDefault: 'Zum Standardtarif machen',
    makeDefaultHint:
      'Der Standardtarif gilt für jede Zuordnung ohne eigenen Tarif. Ein Wechsel wirkt nur auf Ladevorgänge, die auf keiner ausgestellten Rechnung stehen.',
    archive: 'Tarif archivieren',
    archiveHint:
      'Ein archivierter Tarif wird bei neuen Zuordnungen nicht mehr angeboten. Zuordnungen, die ihn nennen, behalten ihn.',
    restore: 'Tarif wiederherstellen',
    delete: 'Tarif löschen',
    priceVersions: 'Preise',
    validFrom: 'Gültig ab',
    energyPrice: 'Preis je kWh ({{kind}}, in {{currency}})',
    energyPriceHint: 'Bis zu 4 Nachkommastellen, zum Beispiel 0,45 oder 0,4567. 0 ist erlaubt.',
    flatFee: 'Pauschale je Ladevorgang ({{kind}}, in {{currency}})',
    flatFeeHint:
      'Optional, mit bis zu 2 Nachkommastellen, zum Beispiel 1,50. Leer bedeutet: keine Pauschale.',
    noFlatFee: 'keine',
    add: 'Preis hinzufügen',
    editPriceVersion: 'Preis ändern',
    locked: 'gesperrt',
    lockedHint:
      'Gesperrte Preise haben einen Ladevorgang auf einer ausgestellten Rechnung bepreist. Sie können nicht mehr geändert oder gelöscht werden. Für einen neuen Preis fügen Sie einen weiteren mit späterem Beginn hinzu.',
    noPriceVersions:
      'Noch kein Preis. Ohne Preis für den Tag ihres Beginns sind Ladevorgänge nicht bepreisbar und kommen auf keinen Entwurf.',
    priceHint:
      'Ein Ladevorgang wird vollständig mit dem Preis abgerechnet, der am Tag seines Beginns gilt. Er wird nie über einen Preiswechsel hinweg geteilt.',
    deleteConfirm: 'Soll der Tarif „{{name}}“ mit seinen Preisen gelöscht werden?',
    deletePriceVersion: 'Preis löschen',
    deletePriceVersionConfirm:
      'Soll der Preis {{price}} ab {{day}} gelöscht werden? Ab diesem Tag gilt dann wieder der Preis davor. Gibt es keinen, sind die Ladevorgänge nicht bepreisbar.',
  },
  settings: {
    pages: {
      label: 'Bereiche der Einstellungen',
      company: 'Firma',
      tax: 'Steuern und Werte',
      numberRanges: 'Nummernkreise',
      email: 'E-Mail',
      retention: 'Aufbewahrung',
      users: 'Benutzer',
    },
    operator: 'Firmenstammdaten',
    saveOperator: 'Firmenstammdaten speichern',
    intro:
      'Diese Angaben werden beim Ausstellen eines Dokuments festgeschrieben: Spätere Änderungen wirken nur auf künftige Dokumente. Firmenname, Anschrift und eine Steuerangabe sind nötig, um eine Rechnung auszustellen.',
    companyName: 'Firmenname',
    nameLine2: 'Zweite Namenszeile',
    nameLine2Hint: 'Zum Beispiel der Inhaber eines Einzelunternehmens.',
    taxRegime: {
      title: 'Besteuerungsart',
      intro:
        'Die Besteuerungsart gilt ab einem Tag, bis eine andere beginnt. Der Tag, an dem ein Ladevorgang endet, entscheidet über seine Besteuerungsart und seinen Umsatzsteuersatz. Ausgestellte Rechnungen bleiben unverändert.',
      initial: 'von Anfang an',
      validFrom: 'Gilt ab',
      regime: 'Besteuerungsart',
      withoutVat: 'ohne Umsatzsteuer',
      add: 'Besteuerungsart festlegen',
      save: 'Besteuerungsart speichern',
      saveIntro:
        'Eine schon festgelegte Besteuerungsart mit demselben Tag wird ersetzt. Rechnungsentwürfe werden angepasst.',
      remove: 'Entfernen',
      removeTitle: 'Wechsel der Besteuerungsart entfernen',
      removeConfirm:
        'Soll „{{name}}“ ab {{day}} entfernt werden? Ab diesem Tag gilt dann wieder die Besteuerungsart davor. Rechnungsentwürfe werden angepasst.',
      priceWarning:
        'Eingegebene Preise bleiben unverändert: Ein Wechsel der Besteuerungsart oder des Umsatzsteuersatzes rechnet keinen Preis um. Legen Sie in den Tarifen einen neuen Preis ab dem Tag des Wechsels an, wenn sich der Preis ändern soll.',
      tariffs: 'Zu den Tarifen',
    },
    referenceValues: {
      title: 'Referenzwerte',
      name: 'Referenzwert',
      intro:
        'Referenzwerte sind Zahlen, die das Gesetz oder eine Behörde veröffentlicht. Sie werden mit jeder Version dieser Anwendung ausgeliefert.',
      overridesIntro:
        'Mit einer Überschreibung ersetzen Sie einen Referenzwert oder ergänzen einen fehlenden; sie gilt, bis Sie sie entfernen, auch wenn eine spätere Version einen Wert für denselben Zeitraum ausliefert. Überschreiben lassen sich nur Zahlen, keine Regeln und keine Rechtstexte.',
      source: 'Quelle: {{source}}',
      shipped: 'Ausgeliefert',
      fromDay: 'ab {{day}}',
      forYear: 'für {{year}}',
      noneShipped: 'kein Wert ausgeliefert',
      current: 'Heute gilt',
      currentNone: 'kein Wert',
      byOverride: 'Überschreibung',
      overrides: 'Überschreibungen',
      noOverrides: 'Keine Überschreibungen.',
      override: 'Ihr Wert',
      reason: 'Grund',
      besideShipped: 'Ausgeliefert für diesen Zeitraum',
      differs: 'weicht vom ausgelieferten Wert ab',
      sameAsShipped: 'entspricht dem ausgelieferten Wert',
      createdBy: 'angelegt von {{user}} am {{time}}',
      removedBy: 'entfernt von {{user}} am {{time}}',
      removed: 'entfernt',
      add: 'Überschreibung anlegen',
      save: 'Überschreibung speichern',
      validFrom: 'Gilt ab',
      year: 'Kalenderjahr',
      value: { percent: 'Wert in Prozent', pricePerKwh: 'Wert je kWh', years: 'Wert in Jahren' },
      valueInvalid: 'Bitte geben Sie eine Zahl ein.',
      remove: 'Entfernen',
      removeTitle: 'Überschreibung entfernen',
      removeConfirm:
        'Soll die Überschreibung {{value}} von „{{name}}“ entfernt werden? Danach gilt wieder eine frühere Überschreibung oder der ausgelieferte Wert; gibt es beides nicht, fehlt der Wert. Die Überschreibung bleibt als entfernt in der Liste.',
      years_one: '{{count}} Jahr',
      years_other: '{{count}} Jahre',
    },
    email: 'E-Mail',
    phone: 'Telefon',
    website: 'Website',
    contactHint: 'E-Mail, Telefon und Website stehen im Absenderblock, wenn sie ausgefüllt sind.',
    logo: 'Logo',
    logoIntro:
      'Optional. Das Logo steht über dem Absenderblock. Erlaubt sind PNG- und JPEG-Dateien bis 512 KB.',
    logoAlt: 'Logo des Betreibers',
    logoNone: 'Es ist kein Logo hinterlegt.',
    logoFile: 'Datei für das Logo',
    logoFileHint: 'PNG oder JPEG, höchstens 512 KB.',
    logoUpload: 'Logo hochladen',
    logoReplace: 'Logo ersetzen',
    logoSave: 'Logo speichern',
    logoRemove: 'Logo entfernen',
    logoRemoveConfirm:
      'Soll das Logo entfernt werden? Neue Rechnungen und Ladebelege erscheinen dann ohne Logo. Ausgestellte Dokumente bleiben unverändert.',
    bank: 'Bankverbindung',
    bankIntro:
      'Optional: Eine Rechnung lässt sich auch ohne Bankverbindung ausstellen, etwa bei Barzahlung. Die Bankverbindung steht nur auf Rechnungen.',
    accountHolder: 'Kontoinhaber',
    accountHolderHint: 'Leer lassen, wenn der Firmenname der Kontoinhaber ist.',
    iban: 'IBAN',
    bic: 'BIC',
    bankName: 'Name der Bank',
    payment: 'Zahlungsziel',
    paymentTermDays: 'Zahlungsziel in Tagen',
    paymentTermHint:
      'Eine ganze Zahl von Tagen ab dem Rechnungsdatum, für alle Kunden gleich. 0 bedeutet: sofort fällig. Ohne Zahlungsziel kann keine Rechnung ausgestellt werden.',
    footer: 'Fußtext',
    footerIntro:
      'Der Fußtext steht auf jedem Dokument, in der Sprache des Dokuments. Hierher gehören die rechtlichen Angaben einer eingetragenen Gesellschaft: Rechtsform, Sitz, Registergericht und Registernummer, Geschäftsführung. Für den Inhalt sind Sie verantwortlich.',
    footerTexts: {
      de: 'Fußtext für deutsche Dokumente',
      en: 'Fußtext für englische Dokumente',
    },
    numberRanges: 'Nummernkreise',
    numberRangesIntro:
      'Eine Nummer besteht aus Präfix, Jahr und Zähler, zum Beispiel RE-2026-0001. Das Jahr stammt aus dem Dokumentdatum; enthält das Format das Jahr, beginnt der Zähler in jedem Jahr neu bei 1. Eine Änderung gilt nur für künftige Nummern. Nummern werden erst beim Ausstellen vergeben.',
    ranges: {
      invoice: 'Rechnungen (einschließlich {{cancellationInvoice}})',
      chargingReceipt: 'Ladebelege',
    },
    rangeOf: 'Dokumente',
    changeRange: 'Nummernkreis ändern',
    saveRange: 'Nummernkreis speichern',
    prefix: 'Präfix',
    withYear: 'Jahr in der Nummer',
    counterDigits: 'Stellen des Zählers',
    nextCounter: 'Startwert',
    nextCounterHint: 'Der Zähler der nächsten Nummer.',
    nextNumber: 'Nächste Nummer',
    nextNumberAfterSave: 'Nächste Nummer nach dem Speichern:',
  },
  run: {
    steps: {
      period: '1. Zeitraum',
      preCheck: '2. Vorabprüfung',
      review: '3. Entwürfe prüfen und ausstellen',
      send: '4. Versenden',
    },
    preCheckFirst:
      'Starten Sie die Abrechnung, um zu sehen, was vor dem Erstellen der Entwürfe behoben werden sollte.',
    single: 'Entwürfe für einen Kunden …',
    issuedOne: '{{number}} ist ausgestellt.',
    issueAllWithoutTotal: '{{count}} nur mit Mengen',
    issueAllOf: {
      invoice_one: '{{count}} Rechnung',
      invoice_other: '{{count}} Rechnungen',
      chargingReceipt_one: '{{count}} Ladebeleg',
      chargingReceipt_other: '{{count}} Ladebelege',
    },
    intro:
      'Die Abrechnung synchronisiert zuerst mit CitrineOS, zeigt, was vorher behoben werden sollte, und erstellt dann je Kunde einen Rechnungsentwurf mit den nicht abgerechneten Ladevorgängen des Zeitraums und je Zuordnung mit der Abrechnungsart „Nur Ladebeleg“ einen Ladebeleg-Entwurf mit den Ladevorgängen, die noch ohne Ladebeleg sind. Nichts davon läuft von selbst: Nur Sie starten sie.',
    start: 'Abrechnung starten',
    syncing: 'Synchronisiere mit CitrineOS …',
    syncNotDone:
      'Die Synchronisierung vor der Abrechnung ist nicht gelungen: Es können Ladevorgänge fehlen. Sie können trotzdem fortfahren.',
    syncOutcomes: {
      running: 'Es lief bereits eine andere Synchronisierung.',
      schemaMismatch:
        'Die Synchronisierung ist angehalten: CitrineOS stellt nicht mehr alles bereit, was gelesen wird.',
      failed: 'CitrineOS konnte nicht gelesen werden.',
    },
    period: 'Zeitraum',
    periodChosen: 'Zeitraum {{from}} – {{to}}',
    preCheckTitle: 'Vor dem Erstellen sollte Folgendes behoben werden:',
    preCheckProceed: 'Sie können die Entwürfe trotzdem erstellen.',
    preCheckClean: 'Für diesen Zeitraum ist vorher nichts zu beheben.',
    items: {
      ofArchivedCustomer_one:
        '{{count}} Ladevorgang eines archivierten Kunden: Für ihn wird nichts erstellt.',
      ofArchivedCustomer_other:
        '{{count}} Ladevorgänge archivierter Kunden: Für sie wird nichts erstellt.',
      unassigned_one: '{{count}} nicht zugeordneter Ladevorgang.',
      unassigned_other: '{{count}} nicht zugeordnete Ladevorgänge.',
      held_one: '{{count}} zurückgehaltener Ladevorgang.',
      held_other: '{{count}} zurückgehaltene Ladevorgänge.',
      noPriceVersion_one: '{{count}} Ladevorgang ohne Preis für seinen Starttag.',
      noPriceVersion_other: '{{count}} Ladevorgänge ohne Preis für ihren Starttag.',
      noCostBasisValue_one:
        '{{count}} Ladevorgang ohne Wert der Kostenbasis: Er kommt auf keinen Ladebeleg.',
      noCostBasisValue_other:
        '{{count}} Ladevorgänge ohne Wert der Kostenbasis: Sie kommen auf keinen Ladebeleg.',
      bareTokenLabel:
        'Autorisierungen ohne Bezeichnung: Auf dem Dokument steht der bloße Token-Wert.',
      noIban_one:
        '{{count}} Rechnungsentwurf hat einen positiven Gesamtbetrag, aber es ist keine IBAN hinterlegt.',
      noIban_other:
        '{{count}} Rechnungsentwürfe haben einen positiven Gesamtbetrag, aber es ist keine IBAN hinterlegt.',
      meteringStatement:
        'Ladestationen mit kWh-Zeilen auf Rechnungsentwürfen, deren Messangabe nicht „Signierte Messdatensätze“ ist:',
      receiptMeteringStatement:
        'Ladestationen mit Zeilen auf Ladebeleg-Entwürfen, für die keine Messangabe festgelegt ist:',
      taxRegimeSwitch:
        'Die Besteuerungsart wechselt am {{days}}. Diese Kunden erhalten deshalb zwei Entwürfe, einen bis zum Tag davor und einen ab diesem Tag:',
    },
    fix: {
      ofArchivedCustomer: 'Wiederherstellen oder verwerfen',
      unassigned: 'Zuordnen oder befreien',
      held: 'Ladevorgänge ansehen',
      noPriceVersion: 'Tarife ansehen',
      noCostBasisValue: 'Referenzwerte ansehen',
      noIban: 'Bankverbindung eintragen',
      meteringStatement: 'Messangabe festlegen',
    },
    draftsDue_one: 'Es wird {{count}} Entwurf erstellt.',
    draftsDue_other: 'Es werden {{count}} Entwürfe erstellt.',
    nothingDue:
      'In diesem Zeitraum gibt es keine Ladevorgänge, die nicht abgerechnet oder noch ohne Ladebeleg sind und für die ein Entwurf fehlt.',
    createDrafts: 'Entwürfe erstellen',
    createDraftsAnyway: 'Entwürfe trotzdem erstellen',
    created_one: '{{count}} Entwurf erstellt.',
    created_other: '{{count}} Entwürfe erstellt.',
    singleTitle: 'Einzelner Kunde mit freiem Zeitraum',
    singleIntro:
      'Erstellt die Entwürfe eines Kunden für den Zeitraum: Rechnungsentwürfe für seine nicht abgerechneten Ladevorgänge und Ladebeleg-Entwürfe für die Ladevorgänge seiner Zuordnungen mit der Abrechnungsart „Nur Ladebeleg“, die noch ohne Ladebeleg sind, je Zuordnung und Belegzeitraum.',
    selectDraft: 'Wählen Sie einen Entwurf, um ihn mit seiner Vorschau zu prüfen.',
    missingData: 'Angaben fehlen',
    kinds: { invoice: 'Rechnung', chargingReceipt: 'Ladebeleg' },
    issueAll: 'Alle ausstellen',
    issueAllConfirm_one:
      '{{count}} Entwurf ohne fehlende Angaben wird ausgestellt. Das lässt sich nicht rückgängig machen: Jedes Dokument erhält seine Nummer und das heutige Datum, und das PDF wird unveränderlich gespeichert.',
    issueAllConfirm_other:
      '{{count}} Entwürfe ohne fehlende Angaben werden ausgestellt, Rechnungen wie Ladebelege. Das lässt sich nicht rückgängig machen: Jedes Dokument erhält seine Nummer und das heutige Datum, und das PDF wird unveränderlich gespeichert.',
    issueAllSkips_one: '{{count}} Entwurf mit fehlenden Angaben wird übersprungen.',
    issueAllSkips_other: '{{count}} Entwürfe mit fehlenden Angaben werden übersprungen.',
    issueAllNow: 'Alle endgültig ausstellen',
    issuedAll: 'Ausgestellt: {{issued}}. Übersprungen: {{skipped}}.',
    backToList: 'Zurück zur Liste',
    previewOf: 'Vorschau des Entwurfs für {{name}}',
  },
  documents: {
    search: 'Nummer oder Kunde',
    searchNumber: 'Nummer',
    ofCustomer: 'Dokumente',
    noneOfCustomer: 'Noch keine Dokumente und keine Entwürfe.',
    issuedFrom: 'Ausgestellt von',
    issuedTo: 'Ausgestellt bis',
    filterLabel: 'Dokumente filtern',
    filters: {
      all: 'Alle',
      invoices: 'Rechnungen',
      chargingReceipts: 'Ladebelege',
      open: 'Offen',
      toCheck: 'Zu prüfen',
    },
    empty: 'Noch keine ausgestellten Dokumente.',
    emptyFilter: 'Kein Dokument passt zu diesem Filter.',
    number: 'Nummer',
    type: 'Art',
    types: { invoice: 'Rechnung', chargingReceipt: 'Ladebeleg' },
    date: 'Datum',
    period: 'Zeitraum',
    total: 'Betrag',
    issued: 'ausgestellt',
  },
  overview: {
    tilesLabel: 'Was zu tun ist',
    tiles: {
      unassignedTransactions: 'Nicht zugeordnete Ladevorgänge',
      heldTransactions: 'Zurückgehaltene Ladevorgänge',
      draftsToReview: 'Entwürfe zu prüfen',
      openInvoices: 'Offene Rechnungen',
      documentsToCheck: 'Dokumente zu prüfen',
      transactionsOfArchivedCustomers: 'Ladevorgänge archivierter Kunden',
    },
    recentlyIssued: 'Zuletzt ausgestellte Dokumente',
    allDocuments: 'Alle Dokumente',
  },
  discrepancies: {
    title: 'Abweichungen',
    intro:
      'Die aktuellen Daten weichen von diesem Dokument ab. Das Dokument bleibt unverändert. Korrigieren Sie es, oder bestätigen Sie, dass es bestehen bleibt.',
    badge_one: '{{count}} Abweichung',
    badge_other: '{{count}} Abweichungen',
    line: 'Position {{position}}',
    oldValue: 'Laut Dokument',
    newValue: 'Aktuell',
    noValue: 'kein Wert',
    raisedAt: 'festgestellt am {{time}}',
    causes: {
      sync: 'Die Synchronisierung hat den Ladevorgang in CitrineOS verändert vorgefunden.',
      assignment: 'Eine Zuordnung oder Befreiung wurde geändert.',
      householdPrice: 'Der Strompreis des Haushalts wurde geändert.',
    },
    fields: {
      citrineosTransactionId: 'Kennung des Ladevorgangs',
      authorization: 'Autorisierung',
      rawToken: 'Token',
      startedAt: 'Beginn',
      endedAt: 'Ende',
      meterStartWh: 'Zählerstand Beginn (kWh)',
      meterStopWh: 'Zählerstand Ende (kWh)',
      citrineosTotalKwh: 'Gesamtmenge laut CitrineOS (kWh)',
      stopReason: 'Grund des Endes',
      belonging: 'Zuordnung des Ladevorgangs',
      householdPrice: 'Strompreis des Haushalts je kWh',
    },
    belonging: {
      unassigned: 'Nicht zugeordnet',
      exempt: 'Befreit',
      assigned: '{{customer}} ({{number}}), {{billingMode}}',
    },
    note: 'Notiz',
    acknowledgeHint:
      'Das Dokument bleibt unverändert. Mit der Notiz werden Ihr Name und die Zeit festgehalten.',
    acknowledge: 'Geprüft, das Dokument bleibt bestehen',
    acknowledged: 'Bestätigt von {{name}}, {{time}}.',
  },
  chargingReceipts: {
    issueTitle: 'Ladebeleg für {{name}} ausstellen',
    chargingReceipt: 'Ladebeleg',
    ofAssignment: 'Ladebelege dieser Zuordnung',
    intro:
      'Ein Ladebeleg ist keine Rechnung: Er weist keine Umsatzsteuer aus, begründet keine Forderung und hat keinen Zahlungsstatus. Er gilt für eine Zuordnung mit der Abrechnungsart „Nur Ladebeleg“ und einen Belegzeitraum.',
    create: 'Ladebeleg erstellen',
    createFor: 'Ladebeleg-Entwurf für {{label}}',
    createIntro:
      'Ein Entwurf enthält die Ladevorgänge dieser Zuordnung, die im Belegzeitraum begonnen haben, einen Wert der Kostenbasis haben und auf keinem anderen Ladebeleg stehen. Ein Zeitraum über eine Grenze, die kein Belegzeitraum überschreiten darf, ergibt einen Entwurf je Teil.',
    createDraft: 'Entwurf erstellen',
    draftsCreated_one: 'Ein Entwurf wurde erstellt.',
    draftsCreated_other:
      '{{count}} Entwürfe wurden erstellt: Der Zeitraum reicht über eine Grenze, die kein Belegzeitraum überschreiten darf.',
    receiptPeriod: 'Belegzeitraum',
    draftOf: 'Ladebeleg-Entwurf für {{name}}',
    number: 'Belegnummer',
    date: 'Belegdatum',
    vehicle: 'Fahrzeug',
    sender: 'Absender',
    recipient: 'Empfänger',
    costBasis: 'Kostenbasis',
    statutoryValue: '{{year}}: {{price}} je kWh',
    householdPriceFrom: 'ab {{day}}: {{price}} je kWh',
    unitPrice: 'Preis je kWh',
    amount: 'Betrag',
    subtotal: 'Zwischensumme {{month}}',
    totalQuantity: 'Gesamtmenge',
    total: 'Gesamtbetrag',
    noTotal: 'nur Mengen',
    previewHint:
      'Die Vorschau ist die echte Darstellung des Ladebelegs, mit Wasserzeichen und ohne Nummer. Sie wird bei jedem Öffnen neu erzeugt.',
    previewOf: 'Vorschau des Ladebelegs für {{name}}',
    issueConfirm:
      'Ausstellen lässt sich nicht rückgängig machen: Der Ladebeleg erhält seine Nummer und das heutige Datum, und das PDF wird unveränderlich gespeichert.',
    blockers: {
      operatorName: 'Der Firmenname des Betreibers fehlt.',
      operatorAddress: 'Die Anschrift des Betreibers ist unvollständig.',
      customerName: 'Der Name des Kunden fehlt.',
      vehicleReference: 'Die Fahrzeugangabe der Zuordnung fehlt. Tragen Sie sie beim Kunden ein:',
      blockedLine:
        'Der Entwurf hat eine gesperrte Zeile. Beheben Sie die Ursache oder entfernen Sie die Zeile vom Entwurf.',
      referenceValueMissing:
        'Die Kostenbasis hat für das Jahr weder einen ausgelieferten Wert noch eine Überschreibung. Der Wert eines anderen Jahres wird nicht verwendet. Legen Sie eine Überschreibung an:',
    },
    missingReferenceValue: '{{name}} {{year}}: es fehlt ein Wert.',
    blockedNoValue: 'Gesperrt: Die Kostenbasis hat keinen Wert für den Starttag des Ladevorgangs.',
    refreshHint:
      'Im Belegzeitraum gibt es Ladevorgänge dieser Zuordnung ohne Ladebeleg, die nicht auf dem Entwurf stehen (Anzahl: {{count}}).',
    withdrawn: 'zurückgezogen',
    withdrawnNotice:
      'Dieser Ladebeleg wurde zurückgezogen. Er bleibt gespeichert und abrufbar; sein PDF ist unverändert.',
    withdrawnByUser: 'Zurückgezogen von',
    withdrawalReason: 'Grund der Rücknahme',
    replaces: 'Ersetzt Ladebeleg',
    replacedBy: 'Ersetzt durch Ladebeleg',
    willReplace:
      'Für diese Zuordnung und diesen Belegzeitraum wurde der Ladebeleg {{number}} vom {{date}} zurückgezogen. Dieser Entwurf ersetzt ihn: Der Ladebeleg nennt beim Ausstellen dessen Nummer und Datum.',
    withdraw: {
      title: 'Zurückziehen',
      intro:
        'Ein ausgestellter Ladebeleg wird nie geändert. Zur Korrektur wird er zurückgezogen; danach können seine Ladevorgänge auf einen neuen Ladebeleg, der ihn ersetzt.',
      action: 'Ladebeleg zurückziehen …',
      confirm:
        'Zurückziehen lässt sich nicht rückgängig machen. Es entsteht kein Dokument und keine Nummer, und es wird keine E-Mail versendet: Der Ladebeleg wird als zurückgezogen markiert, und seine Ladevorgänge sind wieder ohne Ladebeleg. Der Empfänger erfährt davon erst durch den Ladebeleg, der diesen ersetzt.',
      reasonHint: 'Der Grund wird gespeichert und auf kein Dokument gedruckt.',
      now: 'Endgültig zurückziehen',
    },
  },
  invoices: {
    issueTitle: 'Rechnung für {{name}} ausstellen',
    customer: 'Kunde',
    billingPeriod: 'Abrechnungszeitraum',
    noDrafts: 'Keine Entwürfe.',
    draft: 'Entwurf',
    draftOf: 'Entwurf für {{name}}',
    invoiceDate: 'Rechnungsdatum',
    total: 'Gesamtbetrag (brutto)',
    totalWithoutVat: 'Gesamtbetrag',
    includedVat: 'darin enthaltene Umsatzsteuer ({{rate}})',
    net: 'Nettobetrag',
    grossAtRate: 'davon zu {{rate}} (brutto)',
    netAtRate: 'Nettobetrag zu {{rate}}',
    taxRegime: 'Besteuerungsart',
    lines: 'Ladevorgänge',
    unitPrice: 'Preis je kWh (brutto)',
    flatFee: 'Pauschale (brutto)',
    amount: 'Betrag (brutto)',
    unitPriceWithoutVat: 'Preis je kWh',
    flatFeeWithoutVat: 'Pauschale',
    amountWithoutVat: 'Betrag',
    unitPriceNet: 'Preis je kWh (netto)',
    flatFeeNet: 'Pauschale (netto)',
    amountNet: 'Betrag (netto)',
    netSum: 'Summe (netto)',
    addedVat: 'zuzüglich Umsatzsteuer ({{rate}})',
    netSumAtRate: 'davon zu {{rate}} (netto)',
    priceKinds: { gross: 'Bruttopreise', net: 'Nettopreise' },
    severalDraftsCreated:
      'Für diesen Kunden sind {{count}} Entwürfe entstanden: Rechnungsentwürfe je Besteuerungsart und Preisart, Ladebeleg-Entwürfe je Zuordnung und Belegzeitraum. Jeder Entwurf wird für sich geprüft und ausgestellt.',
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
      operatorTaxIdentifier: 'Eine Steuerangabe des Betreibers fehlt ({{identifiers}}).',
      customerName: 'Der Name des Kunden fehlt.',
      customerAddress: 'Die Anschrift des Kunden ist unvollständig.',
      paymentTerm: 'Das Zahlungsziel fehlt.',
      lineWithoutAmount:
        'Der Entwurf hat eine gesperrte Zeile. Beheben Sie die Ursache oder entfernen Sie die Zeile vom Entwurf.',
      referenceValueMissing:
        'Ein Referenzwert, den dieser Entwurf braucht, hat für den Zeitraum weder einen ausgelieferten Wert noch eine Überschreibung. Legen Sie eine Überschreibung an:',
      twoTaxRegimes:
        'Die Besteuerungsart wurde geändert, seit dieser Entwurf erstellt wurde: Seine Ladevorgänge fallen nun unter zwei Besteuerungsarten. Löschen Sie den Entwurf und erstellen Sie die Entwürfe für den Zeitraum neu; je Besteuerungsart entsteht dann einer.',
      twoPriceKinds:
        'Die Besteuerungsart wurde geändert, seit dieser Entwurf erstellt wurde: Er enthält nun Ladevorgänge zu Bruttopreisen und zu Nettopreisen. Löschen Sie den Entwurf und erstellen Sie die Entwürfe für den Zeitraum neu; je Preisart entsteht dann einer.',
    },
    missingReferenceValue: '{{name}} am {{day}}: es fehlt ein Wert.',
    blockedLine: 'gesperrte Zeile',
    blockedHeld: 'Gesperrt: Der Ladevorgang ist zurückgehalten. {{reason}}',
    blockedNoPrice: 'Gesperrt: Der Ladevorgang hat keinen Preis für seinen Starttag.',
    removeLine: 'Entfernen',
    refreshHint:
      'Im Abrechnungszeitraum gibt es nicht abgerechnete Ladevorgänge dieses Kunden, die nicht auf dem Entwurf stehen (Anzahl: {{count}}).',
    refresh: 'Entwurf aktualisieren',
    deleteDraft: 'Entwurf löschen',
    deleteDraftConfirm:
      'Soll der Entwurf für {{name}} gelöscht werden? Seine Ladevorgänge bleiben erhalten und können wieder auf einen Entwurf kommen.',
    deleteDraftWithLastLine:
      'Dies ist der einzige Ladevorgang des Entwurfs für {{name}}. Wird er entfernt, wird der Entwurf gelöscht. Der Ladevorgang bleibt erhalten und kann wieder auf einen Entwurf kommen.',
    openPdf: 'PDF öffnen',
    invoice: 'Rechnung',
    issuedByUser: 'Ausgestellt von',
    cancelledByUser: 'Storniert von',
    dueOn: 'Fällig am',
    cancels: 'Storniert die Rechnung',
    cancelledBy: 'Diese Rechnung wurde storniert: {{cancellationInvoice}} {{number}} vom {{date}}.',
    showCancellationInvoice: '{{cancellationInvoice}} anzeigen',
    cancellationReason: 'Grund der Stornierung',
    status: {
      label: 'Status',
      open: 'offen',
      overdue: 'offen, überfällig',
      paid: 'bezahlt',
      cancelled: 'storniert',
    },
    payment: {
      markOpenConfirm:
        'Die Rechnung gilt wieder als offen. Zahlungsdatum und Notiz werden entfernt.',
      intro:
        'Der Zahlungsstatus wird von Hand gesetzt und lässt sich jederzeit zurücknehmen. Es gibt keine Teilzahlungen und keine Beträge.',
      paidDate: 'Bezahlt am',
      note: 'Notiz',
      markPaid: 'Als bezahlt markieren',
      markOpen: 'Wieder als offen markieren',
      overdueHint: 'Das Fälligkeitsdatum ist überschritten.',
    },
    cancel: {
      title: 'Stornieren',
      intro:
        'Eine ausgestellte Rechnung wird nie geändert. Zur Korrektur wird sie vollständig storniert; danach können ihre Ladevorgänge neu abgerechnet werden.',
      action: 'Rechnung stornieren …',
      confirm:
        'Stornieren lässt sich nicht rückgängig machen: Das Dokument, das sie storniert ({{cancellationInvoice}}), wird sofort mit der nächsten Rechnungsnummer und dem heutigen Datum ausgestellt, und die Ladevorgänge dieser Rechnung sind wieder nicht abgerechnet.',
      paidWarning:
        'Diese Rechnung ist als bezahlt markiert. Eine Erstattung müssen Sie außerhalb dieser Anwendung vornehmen.',
      reasonHint: 'Der Grund wird gespeichert und auf kein Dokument gedruckt.',
      now: 'Endgültig stornieren',
    },
  },
  delivery: {
    title: 'Zustellung',
    intro:
      'Jede Zustellung, per E-Mail oder als Download, wird festgehalten. Bekannt ist nur, was der Mailserver beim Senden antwortet: ob die E-Mail ankommt, erfährt die Anwendung nicht.',
    notYetSent: 'Noch nicht versendet',
    download: 'Herunterladen',
    send: 'Per E-Mail senden',
    none: 'Noch keine Zustellung.',
    blocked: {
      cancelled:
        'Eine stornierte Rechnung kann nicht mehr per E-Mail versendet werden. Sie bleibt herunterladbar.',
      withdrawn:
        'Ein zurückgezogener Ladebeleg kann nicht mehr per E-Mail versendet werden. Er bleibt herunterladbar.',
      customerArchived:
        'Die Dokumente eines archivierten Kunden können nicht per E-Mail versendet werden. Sie bleiben herunterladbar.',
    },
    columns: {
      time: 'Zeitpunkt',
      user: 'Benutzer',
      channel: 'Weg',
      recipients: 'Empfänger',
      outcome: 'Ergebnis',
    },
    channels: { email: 'E-Mail', download: 'Download' },
    outcomes: { accepted: 'An den Mailserver übergeben', failed: 'Fehlgeschlagen' },
    bcc: 'BCC: {{address}}',
    dialog: {
      title: '{{number}} per E-Mail senden',
      recipients: 'Empfänger',
      recipientsHint:
        'Mehrere Adressen mit Komma trennen. Die Angabe gilt nur für diese Zustellung; die Adresse des Kunden bleibt, wie sie ist.',
      noCustomerEmail: 'Beim Kunden ist keine E-Mail-Adresse hinterlegt.',
      bccNote: 'Eine Blindkopie geht an {{address}}.',
      attachment:
        'Das PDF wird angehängt. Der Text der E-Mail ist fest und in der Sprache des Dokuments.',
      sendNow: 'Senden',
      close: 'Schließen',
    },
    result: {
      accepted: 'An den Mailserver übergeben.',
      failed: 'Die Zustellung ist fehlgeschlagen. Antwort des Mailservers: {{response}}',
    },
    sendAll: {
      nothingIssued: 'Was Sie ausstellen, erscheint hier und lässt sich zusammen versenden.',
      title: 'Alle senden',
      intro:
        'Die soeben ausgestellten Dokumente, die noch nicht versendet sind, gehen jeweils als eine E-Mail an die Adresse des Kunden.',
      action: 'Alle senden',
      confirm_one: '{{count}} Dokument wird jetzt per E-Mail versendet:',
      confirm_other: '{{count}} Dokumente werden jetzt per E-Mail versendet:',
      nothingToSend: 'Kein Dokument der Liste hat einen Empfänger.',
      downloadOnly: 'keine E-Mail-Adresse: nur Download, wird übersprungen',
      now: 'Jetzt senden',
      sending: 'Wird gesendet …',
      done: '{{accepted}} an den Mailserver übergeben, {{failed}} fehlgeschlagen, {{skipped}} übersprungen.',
      forget: 'Liste leeren',
    },
    settings: {
      title: 'E-Mail',
      intro:
        'Dokumente gehen als PDF-Anhang einer E-Mail mit festem Text an den Kunden. Absender ist {{from}} mit dem Firmennamen als Anzeigenamen.',
      downloadOnly:
        'Für diese Instanz sind keine SMTP-Einstellungen hinterlegt: Dokumente lassen sich nur herunterladen. Die Angaben hier gelten, sobald das Senden von E-Mails eingerichtet ist.',
      replyTo: 'Antwortadresse (Reply-To)',
      replyToHint: 'Leer: Antworten gehen an die Absenderadresse.',
      bcc: 'BCC-Adresse',
      bccHint: 'Erhält eine Blindkopie jeder ausgehenden E-Mail.',
      signatures: { de: 'Signatur, deutsch', en: 'Signatur, englisch' },
      signatureHint:
        'Leer: Es wird eine Signatur aus Firmenname, Anschrift und Antwortadresse erzeugt.',
      generated: 'Erzeugte Signatur:',
      save: 'E-Mail-Einstellungen speichern',
      testTitle: 'E-Mail-Versand prüfen',
      test: 'Test-E-Mail senden',
      testIntro:
        'Die Test-E-Mail geht an Ihre eigene Adresse und an die BCC-Adresse, wenn eine eingetragen ist.',
      testAccepted: 'An den Mailserver übergeben, für {{recipient}}.',
      testFailed: 'Die Test-E-Mail ist fehlgeschlagen. Antwort des Mailservers: {{response}}',
    },
  },
}

export type Messages = typeof de
