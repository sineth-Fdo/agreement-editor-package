'use client'

/**
 * Public entry point of the Agreement Designer.
 *
 * Host applications import ONLY from the package root:
 *
 *   import {
 *     AgreementEditor,
 *     AgreementEditorHandle,
 *     AgreementTemplate,
 *     VariableGroup,
 *     exportTemplateToHtml
 *   } from 'agreement-editor'
 *
 * Everything below this barrel is internal and free to change — deep imports
 * are not part of the semver contract (and `exports` in package.json blocks
 * them).
 *
 * The package is one React Server Components CLIENT boundary: the built
 * dist/index.js carries a `'use client'` banner, so a server component may
 * import types from here freely but must not CALL these functions.
 */
export { default as AgreementEditor } from './components/AgreementEditor'
export type {
  AgreementEditorProps,
  AgreementEditorHandle
} from './components/AgreementEditor'
export type { ToolbarFeatures } from './components/Toolbar/Toolbar'

// Template JSON schema
export * from './types/template.types'

// Variable & collection catalogs — the variable catalog has no built-in
// default; the host supplies it via the `variables` prop (typically JSON).
export type { VariableDefinition, VariableGroup } from './models/variables'
// Collections have no built-in default; the host supplies them via the
// `collections` prop (typically JSON).
export type {
  CollectionDefinition,
  CollectionField
} from './models/collections'

// "What shows where there is no value" — the author's policy, stored in the
// template (see AgreementTemplate.emptyValues), never in the host's catalog.
export {
  DEFAULT_EMPTY_RULE,
  describeEmptyRule,
  emptyValueRule,
  EMPTY_VALUE_MODES
} from './models/emptyValues'
// Variables a template actually references — what the empty-value panel lists.
export { usedVariables } from './utils/usedVariables'
export type { UsedVariable } from './utils/usedVariables'

// Extensibility registries
export {
  registerElementDefinition,
  getElementDefinitions
} from './models/elementRegistry'
export type { ElementDefinition } from './models/elementRegistry'
export { registerFormatter, getFormatters } from './models/formatters'
export type { FormatterDefinition } from './models/formatters'
// Signature block layouts.
//
// The package ships NONE, exactly as it ships no variables and no collections.
// Two tiers resolve through the same lookup: what the host registers here, and
// what the author builds in the editor. The latter live in
// `AgreementTemplate.signatureTemplates`, so they are persisted by whatever
// already persists the template — this package still owns no storage.
// `findSignatureTemplate` returns null when nothing answers to an id.
export {
  registerSignatureTemplate,
  registerSignatureTemplates,
  getSignatureTemplates,
  findSignatureTemplate,
  signatureTemplateSource,
  normalizeSignatureTemplate,
  validateSignatureTemplate,
  signatureTemplateTokens,
  createSignatureTemplateDraft,
  templateFields
} from './models/signatureTemplates'
export type {
  SignatureTemplateSource,
  SignatureTemplateValidation
} from './models/signatureTemplates'

// Backend export bundle (agreement.html + agreement.json manifest)
export { exportTemplateToHtml } from './utils/htmlExport'
export type {
  AgreementManifest,
  ExportBundle,
  HtmlExportResult,
  ManifestElement,
  ManifestRule,
  ManifestVariable
} from './utils/htmlExport'

// Template helpers
export { createEmptyTemplate } from './utils/templateUtils'
export { migrateTemplate } from './utils/persistence'
export {
  importTemplateJson,
  importHtmlToTemplate
} from './utils/importTemplate'
