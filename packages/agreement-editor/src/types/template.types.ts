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

export type AgreementElement =
  | TextElement
  | VariableElement
  | ImageElement
  | TableElement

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
  createdAt: string
  updatedAt: string
}
