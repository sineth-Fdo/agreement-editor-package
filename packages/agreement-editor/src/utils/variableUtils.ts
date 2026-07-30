import { sampleValue } from '../models/variables'

const TOKEN_REGEX = /(\{\{[^{}]+\}\})/g

export interface TextChunk {
  kind: 'text' | 'token'
  value: string
  /** For tokens: the variable path without braces. */
  path?: string
}

/** Splits "Hello {{customer.name}}" into renderable chunks so inline variables can be highlighted. */
export const splitIntoChunks = (text: string): TextChunk[] =>
  text
    .split(TOKEN_REGEX)
    .filter((part) => part.length > 0)
    .map((part) => {
      const match = /^\{\{([^{}]+)\}\}$/.exec(part)
      return match
        ? { kind: 'token' as const, value: part, path: match[1].trim() }
        : { kind: 'text' as const, value: part }
    })

/** Replaces every {{path}} token with its sample value — used by Preview mode. */
export const resolveTextWithSamples = (text: string): string =>
  text.replace(TOKEN_REGEX, (token) => sampleValue(token.slice(2, -2).trim()))
