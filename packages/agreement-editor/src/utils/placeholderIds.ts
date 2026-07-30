/**
 * Placeholder ID generation for the export bundle.
 *
 * The exported HTML must never contain variable names — only opaque
 * generated IDs the backend resolves through the manifest:
 *
 *   scalar variable occurrence -> {{B9313AA001}}   (10-char hex)
 *   dynamic element            -> {{EL_CUSTOMER}}  (slug from element name)
 *   dynamic image              -> {{IMG_22}}       (counter)
 *   rule                       -> {{R_HIGH_VALUE}} (slug from rule name)
 *
 * One factory instance per export run guarantees uniqueness inside a bundle.
 */

const HEX = '0123456789ABCDEF'

export class PlaceholderIdFactory {
  private used = new Set<string>()

  private imgSeq = 0

  /** 10-char uppercase hex id, e.g. "B9313AA001". */
  variableId(): string {
    for (;;) {
      let id = ''
      for (let i = 0; i < 10; i += 1) {
        id += HEX[Math.floor(Math.random() * HEX.length)]
      }
      if (!this.used.has(id)) {
        this.used.add(id)
        return id
      }
    }
  }

  /** "EL_CUSTOMER" / "R_HIGH_VALUE" — slugged from a hint, deduped with _2, _3… */
  slugId(prefix: 'EL' | 'R', hint: string): string {
    const slug =
      hint
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 24) || 'ITEM'
    let id = `${prefix}_${slug}`
    let n = 2
    while (this.used.has(id)) {
      id = `${prefix}_${slug}_${n}`
      n += 1
    }
    this.used.add(id)
    return id
  }

  /** "IMG_1", "IMG_2", … for dynamic images. */
  imageId(): string {
    this.imgSeq += 1
    const id = `IMG_${this.imgSeq}`
    this.used.add(id)
    return id
  }
}

/** Short random template code, e.g. "AGR-7F3A2B". */
export const generateTemplateCode = (): string => {
  let suffix = ''
  for (let i = 0; i < 6; i += 1) {
    suffix += HEX[Math.floor(Math.random() * HEX.length)]
  }
  return `AGR-${suffix}`
}
