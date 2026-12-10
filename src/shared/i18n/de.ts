/**
 * The German message catalogue. Its shape is the type every other language
 * must match: a key missing or surplus in one language fails the type check.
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
}

export type Messages = typeof de
