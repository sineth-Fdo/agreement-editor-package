/**
 * Agreement Template JSON schema.
 *
 * ARCHITECTURE: This is the single source of truth persisted by the editor and
 * consumed later by the print/PDF renderer. It intentionally stores NO HTML —
 * every element is a typed JSON node (discriminated union on `type`) so the
 * renderer, validators and future tooling (versioning, diffing, permissions)
 * can reason about documents structurally.
 *
 * All dimensions are stored in CSS pixels at 96 DPI (A4 = 794 x 1123) so the
 * editor is WYSIWYG and the renderer can convert px -> mm deterministically.
 */

export type Orientation = 'portrait' | 'landscape'

export interface PageMargins {
  top: number
  right: number
  bottom: number
  left: number
}

export interface PageSetup {
  size: 'A4'
  orientation: Orientation
  margins: PageMargins
}

export type TextAlign = 'left' | 'center' | 'right' | 'justify'
export type BorderStyle = 'none' | 'solid' | 'dashed' | 'dotted'

/**
 * Visual style shared by every element. Kept flat (not nested CSS) so the
 * properties panel and the future renderer stay trivially mappable.
 */
export interface ElementStyle {
  fontFamily?: string
  fontSize?: number
  fontWeight?: 'normal' | 'bold'
  fontStyle?: 'normal' | 'italic'
  textDecoration?: 'none' | 'underline'
  color?: string
  /** Element background fill. */
  backgroundColor?: string
  /** Text highlight (marker) colour, rendered behind the text run. */
  highlightColor?: string
  textAlign?: TextAlign
  lineHeight?: number
  padding?: number
  margin?: number
  borderWidth?: number
  borderStyle?: BorderStyle
  borderColor?: string
  borderRadius?: number
  opacity?: number
  /** Degrees. Persisted now, editor UI is future-ready. */
  rotation?: number
}

/** Position is relative to the region the element lives in (page body, header or footer). */
export interface ElementPosition {
  x: number
  y: number
}

export interface ElementSize {
  width: number
  height: number
}

export interface ElementVisibility {
  hidden: boolean
  /**
   * FUTURE: expression evaluated against runtime data by the renderer,
   * e.g. "loan.amount > 100000". The editor only stores it today.
   */
  condition?: string
}

/* ------------------------------------------------------------------ */
/* Rules & formatters                                                   */
/* ------------------------------------------------------------------ */

/** Built-in formatter ids. `custom` carries a free-form expression in options. */
export type FormatterId =
  | 'uppercase'
  | 'lowercase'
  | 'titlecase'
  | 'currency'
  | 'date'
  | 'percentage'
  | 'ordinal'
  | 'phone'
  | 'nic'
  | 'custom'

export type ConditionOperator =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'contains'
  | 'startsWith'
  | 'empty'
  | 'notEmpty'

/** One visual condition row: <variable> <operator> <value>. */
export interface RuleCondition {
  id: string
  /** Runtime data path, e.g. "loan.amount". */
  variable: string
  operator: ConditionOperator
  /** Raw comparison value; the backend coerces numerics. Ignored for empty/notEmpty. */
  value: string
}

export interface ConditionGroup {
  combinator: 'and' | 'or'
  conditions: RuleCondition[]
}

interface RuleBase {
  id: string
  /** Friendly name; drives the exported R_ placeholder slug (e.g. "High Value" -> R_HIGH_VALUE). */
  name: string
  enabled: boolean
}

/** Shows/hides the whole element depending on runtime data. */
export interface VisibilityRule extends RuleBase {
  type: 'visibility'
  when: ConditionGroup
  action: 'show' | 'hide'
}

/** Replaces the element content with thenText/elseText at render time. */
export interface ConditionalTextRule extends RuleBase {
  type: 'conditionalText'
  when: ConditionGroup
  thenText: string
  elseText: string
}

/** Maps raw runtime values to display values (MONTH -> Monthly). */
export interface MappingRule extends RuleBase {
  type: 'mapping'
  /** Variable whose value is mapped. */
  variable: string
  cases: { id: string; when: string; then: string }[]
  defaultValue: string
}

/** Applies a formatter to one variable used by this element. */
export interface FormatterRule extends RuleBase {
  type: 'formatter'
  variable: string
  formatter: FormatterId
  options?: Record<string, string>
}

export type ElementRule =
  | VisibilityRule
  | ConditionalTextRule
  | MappingRule
  | FormatterRule

export type RuleType = ElementRule['type']

interface ElementBase {
  id: string
  /**
   * Optional friendly name shown in the panel and used as the export slug
   * hint for dynamic elements ("Customer" -> {{EL_CUSTOMER}}).
   */
  name?: string
  position: ElementPosition
  size: ElementSize
  style: ElementStyle
  visibility: ElementVisibility
  locked?: boolean
  /**
   * "Start on a new page": the element must begin at the top of a page.
   *
   * Honoured by the reflow pass, so it applies to the canvas, Preview and the
   * export alike. If anything sits above the element it moves to the next page
   * (taking whatever was below it along, to keep reading order); if nothing is
   * above it, it simply snaps to the top of the page it is already on, rather
   * than leaving a blank page behind.
   */
  pageBreakBefore?: boolean
  /**
   * Text flow across a page boundary (text / heading / paragraph only).
   *
   * When a paragraph no longer fits above the page bottom it is SPLIT: the
   * head keeps the lines that fit, and the remainder becomes a real element at
   * the top of the next page carrying `continuedFrom` back to the head, which
   * carries `continuesTo` forward. Both halves are materialised in the
   * template, because `.agreement-page` clips overflow on export — anything
   * not split would be silently truncated in the rendered document.
   *
   * The split is lossless and reversible: rejoining is a plain concatenation
   * of the two run lists, which is how the halves merge back when the text
   * shrinks. A chain (head → c1 → c2) is possible for very long text.
   */
  continuesTo?: string
  /** @see continuesTo — set on the continuation, pointing at the head. */
  continuedFrom?: string
  /** Business rules attached to this element (visual rule builder). */
  rules?: ElementRule[]
  /**
   * Raw CSS declarations for this element (e.g. "letter-spacing:1px;").
   * Exported as a class in the stylesheet + manifest, never inlined.
   */
  customCss?: string
}

/** text = single line label, heading = title, paragraph = long-form body copy. */
export type TextKind = 'text' | 'heading' | 'paragraph'

/**
 * Character-level formatting for a run of text. Every field is optional:
 * undefined means "inherit from the element's style". Explicit `false` on
 * the booleans OVERRIDES an element-level style (e.g. un-bolding one word
 * inside a bold heading).
 */
export interface TextMarks {
  bold?: boolean
  italic?: boolean
  underline?: boolean
  color?: string
  highlightColor?: string
  fontFamily?: string
  fontSize?: number
}

/** A contiguous stretch of identically-formatted text. */
export interface TextRun {
  text: string
  marks?: TextMarks
}

/**
 * A user-defined per-iteration word list for repeated text, e.g.
 * name "partLabel" + values ["THIRD PART", "FOURTH PART", "FIFTH PART"]
 * makes {{partLabel}} resolve to the value matching the iteration index.
 */
export interface SequenceVariable {
  id: string
  /** Token name used in the template, e.g. "partLabel" -> {{partLabel}}. */
  name: string
  /** One value per iteration, in order. */
  values: string[]
}

/**
 * Repeats a text element once per item of a runtime collection. The user
 * writes the paragraph ONCE; {{field}} tokens resolve against each item
 * (name, nic, address…), {{sequenceName}} tokens against `sequences`, and
 * the built-ins {{index}} (1, 2, 3…) / {{ordinal}} (1st, 2nd, 3rd…) against
 * the iteration number. Exported as a single {{EL_x}} placeholder.
 */
export interface RepeatConfig {
  enabled: boolean
  /** Runtime collection path, e.g. "loans". */
  collection: string
  minCount: number
  /** 0 = all items. */
  maxCount: number
  /** Text rendered between repetitions (e.g. "\n\n"). */
  separator: string
  sequences: SequenceVariable[]
}

export interface TextElement extends ElementBase {
  type: TextKind
  /**
   * Rich text as styled runs — still pure JSON, no HTML. Inline runtime
   * variables are allowed as {{path}} tokens inside run text and are
   * rendered as highlighted chips by the editor.
   */
  content: { runs: TextRun[] }
  /** When set+enabled, this element repeats per collection item on render. */
  repeat?: RepeatConfig
}

/** A standalone runtime-data placeholder, e.g. {{customer.name}}. */
export interface VariableElement extends ElementBase {
  type: 'variable'
  content: { path: string; label: string }
}

export interface ImageElement extends ElementBase {
  type: 'image'
  /**
   * NOTE: the editor stores a data-URL for instant preview. In production the
   * save pipeline should upload the asset and swap `src` for a CDN URL —
   * the schema is agnostic to which one it holds.
   */
  content: {
    src: string | null
    alt: string
    objectFit: 'contain' | 'cover' | 'fill'
    /** dynamic = src resolved at render time from `path`; exported as {{IMG_n}}. */
    sourceType?: 'static' | 'dynamic'
    /** Runtime data path for dynamic images, e.g. "customer.photo". */
    path?: string
  }
}

/** Auto-numbering / marker style for a table's leading numbering column. */
export type TableMarkerStyle =
  | 'none'
  | 'decimal'
  | 'lower-alpha'
  | 'upper-alpha'
  | 'lower-roman'
  | 'upper-roman'
  | 'bullet'
  | 'dash'

export type VerticalAlign = 'top' | 'middle' | 'bottom'

/** Which grid lines a table draws. */
export type TableBorderPreset = 'all' | 'outer' | 'rows' | 'none'

/** One table cell. Rich content (runs) + optional merge span + align override. */
export interface TableCell {
  id: string
  /** Rich cell content — same run model as text elements (variables + marks). */
  runs: TextRun[]
  /** Horizontal cells merged rightwards (>=2 merges; default 1). */
  colSpan?: number
  /** Vertical cells merged downwards among siblings (>=2 merges; default 1). */
  rowSpan?: number
  /** Per-cell horizontal align override (else column/header alignment). */
  align?: TextAlign
}

export interface TableRow {
  id: string
  cells: TableCell[]
  /** Minimum row height in px. */
  height: number
  /** Nested sub-rows for hierarchical (1, 1.1, 1.2…) clause numbering. */
  children?: TableRow[]
  /**
   * In a loopable table: `template` = the row repeated per collection item;
   * `static` = rendered once (header, total…). Undefined on non-loop tables.
   */
  role?: 'template' | 'static'
}

/** Per-column data type — drives the default format + value coercion. */
export type TableColumnType =
  | 'text'
  | 'number'
  | 'amount'
  | 'uppercase'
  | 'date'
  | 'time'

/** Per-column configuration (parallel to `columnWidths`, same length). */
export interface TableColumn {
  id: string
  type: TableColumnType
  /** Display format (currency symbol, date pattern…); reuses the formatters. */
  format?: VariableFormat
  /** Variable/field this column binds to (esp. the loop template row). */
  variable?: string
}

/** Makes a table repeat its template row per collection item. */
export interface TableLoop {
  enabled: boolean
  /** Runtime collection path, e.g. "loans". */
  collection: string
  minCount: number
  /** 0 = unlimited / all items. */
  maxCount: number
}

export interface TableElement extends ElementBase {
  type: 'table'
  content: {
    /** Row tree — top-level rows may hold nested `children`. */
    rows: TableRow[]
    /** Column widths as fractions of the element width (sum ~= 1) so tables scale when resized. */
    columnWidths: number[]
    /** Per-column type/format/binding (same length as `columnWidths`). */
    columns?: TableColumn[]
    /** When set + enabled, the template row repeats per collection item. */
    loop?: TableLoop
    /** First top-level row is a header (bold + fill). */
    headerRow: boolean
    /** Repeat the header row at the top of every printed page. */
    headerRepeat?: boolean
    /** Leading auto-numbering column (absent/`none` = no column). */
    numbering?: { style: TableMarkerStyle; startAt?: number }
    /** Per-column body alignment; falls back to `style.textAlign`. */
    columnAligns?: TextAlign[]
    /** Per-column header alignment; falls back to `columnAligns`. */
    headerAligns?: TextAlign[]
    /** Cell vertical alignment (default top). */
    verticalAlign?: VerticalAlign
    /** Header row background fill. */
    headerFill?: string
    /** Alternating body-row background. */
    zebra?: boolean
    /** Which grid lines to draw (default `all`). */
    borderPreset?: TableBorderPreset
  }
}

/** The logical inputs every signature template renders, whatever its layout. */
export type SignatureField = 'name' | 'role' | 'title' | 'date' | 'signature'

/* ------------------------------------------------------------------ */
/* Signature template definitions                                       */
/* ------------------------------------------------------------------ */

/**
 * A signature LAYOUT, as data.
 *
 * These live here rather than beside the registry because author-built
 * templates are persisted inside the document (`signatureTemplates` below),
 * which makes them part of the schema of record. The registry in
 * `models/signatureTemplates.ts` re-exports them, so nothing has to know that.
 */

/** Line styles a divider can draw. */
export type SignatureDividerStyle = 'solid' | 'dashed' | 'dotted' | 'double'

/**
 * Presentation of one authored line. Kept flat and optional — an unset field
 * inherits the signature element's own style, so a template never fights the
 * document's typography.
 */
export interface SignatureTextStyle {
  fontFamily?: string
  fontSize?: number
  bold?: boolean
  italic?: boolean
  underline?: boolean
  color?: string
  align?: TextAlign
  lineHeight?: number
  letterSpacing?: number
  /**
   * Letter case of the rendered line, variables included.
   *
   * Presentation, not data: `{{signer.name}}` still resolves to "John Smith"
   * and the manifest still carries the real value — the document just prints
   * it as JOHN SMITH. That is why it is a style and not a formatter baked
   * into the token.
   */
  textTransform?: 'uppercase' | 'lowercase' | 'capitalize'
  /** Space in px above / below the line. */
  spaceAbove?: number
  spaceBelow?: number
}

/**
 * An authored line of text. `runs` is the SAME rich-text model text elements
 * use, so inline `{{variable}}` tokens, per-run marks, the chip editor and the
 * paste rules all come along for free — and a variable stays atomic because a
 * token only ever exists as whole `{{path}}` text inside a run.
 */
export interface SignatureTextRow {
  kind: 'text'
  runs: TextRun[]
  style?: SignatureTextStyle
}

/** A horizontal line: the signature rule, a separator, a lead line. */
export interface SignatureDividerRow {
  kind: 'divider'
  line?: SignatureDividerStyle
  thickness?: number
  color?: string
  /** Percentage of the block's width (1-100). */
  width?: number
  align?: 'left' | 'center' | 'right'
  spaceAbove?: number
  spaceBelow?: number
}

/**
 * Side-by-side columns inside one signature block.
 *
 * Deliberately ONE level deep: this arranges the inside of a single block, it
 * is not a page-layout editor. Nested `row`s are dropped by the normaliser.
 */
export interface SignatureColumnsRow {
  kind: 'row'
  columns: SignatureRow[][]
  gap?: number
}

/**
 * One line of a signature block.
 *
 * The first six kinds describe BINDABLE SLOTS (`SignatureBlockConfig.fields`
 * says where the value comes from); the last three are what the Template
 * Builder produces, with variables written into the text as `{{path}}`.
 */
export type SignatureRow =
  /** Fixed wording the template itself owns, e.g. "APPROVED BY". */
  | { kind: 'heading'; text: string }
  /** The rule that is actually signed on. */
  | { kind: 'rule' }
  /** A value on its own line. */
  | { kind: 'field'; field: SignatureField }
  /** A caption under the rule, e.g. "Signature". */
  | { kind: 'caption'; text: string }
  /** "Date: ______" — a label, then the value or a rule when unbound. */
  | { kind: 'inline'; label: string; field: SignatureField }
  | { kind: 'spacer'; height: number }
  | SignatureTextRow
  | SignatureDividerRow
  | SignatureColumnsRow

export interface SignatureTemplateDefinition {
  id: string
  name: string
  description: string
  rows: SignatureRow[]
  /**
   * Bumped on every save of an author-built template. Nothing depends on it
   * yet; it exists so a future migration can tell an old stored layout from a
   * new one without a breaking schema change.
   */
  version?: number
  /** Presentation defaults the user's own styles override. */
  defaults?: {
    align?: 'left' | 'center' | 'right'
    /** Multiplier on the element's font size for secondary lines. */
    captionScale?: number
    ruleWidth?: number
  }
}

/**
 * Where one signature field's value comes from.
 *
 * Interpreted in the loop's scope when the block repeats over a collection (a
 * collection field path such as "name"), and as a global variable path
 * otherwise ("company.director"). Empty means the template renders that row's
 * blank rule/label with no value — which is what a printed form wants.
 */
export type SignatureFieldBindings = Partial<Record<SignatureField, string>>

/**
 * One run of signature blocks: its layout, where its data comes from, and how
 * many blocks it is allowed to produce.
 *
 * A signature area is a SEQUENCE of these sharing ONE grid — "BORROWER 1-2"
 * then "COBORROWER 1-3" continuing from wherever the borrowers ended, not on a
 * fresh row. Each group carries its own template and bindings, so a document
 * needs one signature element for a signing panel, not one per party.
 */
export interface SignatureGroupConfig {
  id: string
  /**
   * The party this group signs for, e.g. "BORROWER". Available inside the
   * template as `{{label}}`, alongside `{{index}}` / `{{ordinal}}`, so a
   * layout can title itself "BORROWER 1" without a template per party.
   */
  label: string
  /** Selected layout from the signature template registry. */
  templateId: string
  /**
   * Blocks always rendered, data or not — the blank lines a printed form
   * needs somebody to sign on.
   */
  minBlocks: number
  /** Ceiling on rendered blocks. 0 = no limit, matching RepeatConfig. */
  maxBlocks: number
  /** When enabled + bound, blocks past the minimum follow the data. */
  loop: { enabled: boolean; collection: string }
  /** Field -> data path. @see SignatureFieldBindings */
  fields: SignatureFieldBindings
  /** Dropped from the grid entirely — the other groups close up behind it. */
  hidden?: boolean
}

export interface SignatureBlockConfig {
  /** Blocks per row, shared by every group. >= 1. */
  columns: number
  /** Gap between blocks, in px. */
  gap: number
  /** Rendered in order into one continuous grid. */
  groups: SignatureGroupConfig[]
}

/**
 * A signature area: one layout (from the template registry) repeated across a
 * grid, optionally once per collection item.
 *
 * The element stores CONFIGURATION only. The visual structure lives in the
 * template registry and the values come from the variable/collection system,
 * so a template change never touches the data and vice versa.
 */
export interface SignatureElement extends ElementBase {
  type: 'signature'
  content: SignatureBlockConfig
}

export type AgreementElement =
  | TextElement
  | VariableElement
  | ImageElement
  | TableElement
  | SignatureElement

export type ElementType = AgreementElement['type']

export interface HeaderFooterConfig {
  enabled: boolean
  height: number
  /** Header/footer elements repeat on every page automatically. */
  elements: AgreementElement[]
}

export interface TemplatePage {
  id: string
  elements: AgreementElement[]
}

/* ------------------------------------------------------------------ */
/* Template-authored custom variables                                   */
/* ------------------------------------------------------------------ */

/** How a display value is formatted (reuses the formatter registry). */
export interface VariableFormat {
  type: FormatterId
  options?: Record<string, string>
}

/**
 * A variable the AUTHOR creates in the editor (as opposed to the host's
 * injected catalog). The editor only stores the definition; the backend
 * evaluates computed/accumulator values at render time.
 *  - constant:    a fixed `value`.
 *  - sequence:    one `values[]` entry per loop iteration (loop-scoped).
 *  - computed:    an `expression` over other variables/fields.
 *  - accumulator: a running fold over a loop — `initial` + per-item `step`.
 */
export type CustomVariableKind =
  | 'constant'
  | 'sequence'
  | 'computed'
  | 'accumulator'

/** `loop` variables are only offered inside loopable paragraphs / table rows. */
export type VariableScope = 'global' | 'loop'

export interface CustomVariable {
  id: string
  /** Token name — referenced as {{name}}. */
  name: string
  label: string
  kind: CustomVariableKind
  scope: VariableScope
  format?: VariableFormat
  /** constant. */
  value?: string
  /** sequence — one value per iteration. */
  values?: string[]
  /** computed — expression, e.g. "{{loan.amount}} - {{fees}}". */
  expression?: string
  /** accumulator — starting value and per-iteration step expression. */
  initial?: string
  step?: string
  /** Loop kinds may bind to a specific collection. */
  collection?: string
}

/**
 * What a variable prints when the runtime data has nothing behind it.
 *
 *  - `token` — leave the raw `{{path}}` visible (the editor's default: an
 *    unresolved variable is a proofing signal, not a blank space).
 *  - `empty` — print nothing.
 *  - `text`  — print `text` ("Not Applicable", "N/A", "—").
 *
 * This is the AUTHOR's choice, made in the editor, never something the host's
 * variable catalog dictates: the same `{{customer.nic}}` is "N/A" on one form
 * and deliberately blank on another.
 */
export type EmptyValueMode = 'token' | 'empty' | 'text'

export interface EmptyValueRule {
  mode: EmptyValueMode
  /** Only meaningful for mode `text`. */
  text?: string
}

export interface EmptyValuePolicy {
  /** Applied to every variable without an entry in `byPath`. */
  default: EmptyValueRule
  /** Per-variable overrides, keyed by the token path as the author wrote it. */
  byPath?: Record<string, EmptyValueRule>
}

export interface AgreementTemplate {
  schemaVersion: 1
  id: string
  /**
   * Stable business code identifying this template to the backend
   * (e.g. "AGR-7F3A2B"). Editable in Document settings; kept across versions.
   */
  code: string
  name: string
  /** Bumped on every save — foundation for template versioning. */
  version: number
  pageSetup: PageSetup
  header: HeaderFooterConfig
  footer: HeaderFooterConfig
  pages: TemplatePage[]
  /** Author-defined variables (constant / sequence / computed / accumulator). */
  variables?: CustomVariable[]
  /**
   * What to print where a variable has no value — a document-wide default
   * plus per-variable overrides. Absent means the editor default
   * (`{ mode: 'token' }`), which is what every pre-existing template gets.
   */
  emptyValues?: EmptyValuePolicy
  /**
   * Signature layouts the author built in this document's Template Builder.
   *
   * They travel WITH the template, which is what makes them survive a reload
   * without this package owning any storage — and what stops editing one from
   * silently altering a different saved agreement.
   */
  signatureTemplates?: SignatureTemplateDefinition[]
  createdAt: string
  updatedAt: string
}
