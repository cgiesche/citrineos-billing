/** How many documents one query asks for the PDFs of, so no answer grows without bound. */
export const PDF_BATCH = 50

/** A list in parts of at most `size` entries, in order. */
export const batchesOf = <T>(all: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(all.length / size) }, (_, index) =>
    all.slice(index * size, (index + 1) * size),
  )
