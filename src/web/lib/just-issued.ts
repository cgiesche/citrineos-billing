import { useSyncExternalStore } from 'react'

/** An issued document by where it lives: an Invoice or a Charging Receipt. */
export type IssuedDocument = { kind: 'invoice' | 'chargingReceipt'; id: string }

/**
 * The documents just issued in the Invoicing run, which "Send all" covers
 * (spec section 7.3). They are kept for this browser tab, so that the list is
 * still there after a look at one of the documents, and until the User clears
 * it. Which of them are not yet sent is the server's to say.
 */
const key = 'justIssued'
const listeners = new Set<() => void>()
let cached: { text: string; documents: IssuedDocument[] } = { text: '[]', documents: [] }

function read(): IssuedDocument[] {
  let text = '[]'
  try {
    text = sessionStorage.getItem(key) ?? '[]'
  } catch {
    // No storage: nothing was just issued.
  }
  if (text !== cached.text) {
    try {
      cached = { text, documents: JSON.parse(text) as IssuedDocument[] }
    } catch {
      cached = { text, documents: [] }
    }
  }
  return cached.documents
}

function write(documents: IssuedDocument[]) {
  try {
    sessionStorage.setItem(key, JSON.stringify(documents))
  } catch {
    // No storage: "Send all" then has nothing to offer.
  }
  for (const listener of listeners) listener()
}

export function rememberIssued(documents: IssuedDocument[]) {
  const known = read()
  const added = documents.filter((document) => !known.some((each) => each.id === document.id))
  if (added.length > 0) write([...known, ...added])
}

export function forgetIssued() {
  write([])
}

export function useJustIssued(): IssuedDocument[] {
  return useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, read)
}
