/**
 * Preview reflow.
 *
 * The editor is an absolute-position canvas: every element sits at a fixed
 * (x, y) with the height the author drew. That is exact for static content,
 * but a repeat element expands to N repetitions in Preview and becomes TALLER
 * than its box — so it would render straight through whatever sits below it.
 *
 * This hook measures what each element actually rendered as, and pushes every
 * element that starts BELOW a grown one down by the extra height. Elements
 * beside a grown element (their top is above its bottom) are left alone, so
 * two-column layouts don't drift apart.
 *
 * Edit mode never uses this — the canvas keeps exact boxes so dragging,
 * snapping and resizing stay predictable.
 */
import { useCallback, useLayoutEffect, useRef, useState } from 'react'

import { AgreementElement } from '../types/template.types'

/** Elements whose rendered height can exceed the authored box in Preview. */
export const canGrowInPreview = (el: AgreementElement): boolean =>
  (el.type === 'text' || el.type === 'heading' || el.type === 'paragraph') &&
  !!el.repeat &&
  el.repeat.enabled &&
  !!el.repeat.collection

/** Sub-pixel noise must not trigger a reflow loop. */
const GROWTH_EPSILON = 1

type Offsets = Record<string, number>

const sameOffsets = (a: Offsets, b: Offsets): boolean => {
  const aKeys = Object.keys(a)
  const bKeys = Object.keys(b)
  if (aKeys.length !== bKeys.length) return false
  return aKeys.every(
    (k) => Math.abs((a[k] || 0) - (b[k] || 0)) < GROWTH_EPSILON
  )
}

export interface PreviewFlow {
  /** Ref callback for an element's positioned wrapper. */
  register: (id: string) => (node: HTMLDivElement | null) => void
  /** Extra px this element must move down to clear the ones above it. */
  offsetOf: (id: string) => number
}

export const usePreviewFlow = (
  elements: AgreementElement[],
  enabled: boolean
): PreviewFlow => {
  const nodes = useRef(new Map<string, HTMLDivElement>())
  const [offsets, setOffsets] = useState<Offsets>({})

  const register = useCallback(
    (id: string) => (node: HTMLDivElement | null) => {
      if (node) nodes.current.set(id, node)
      else nodes.current.delete(id)
    },
    []
  )

  const measure = useCallback(() => {
    // offsetHeight, not getBoundingClientRect: it is layout px, unaffected by
    // any zoom transform an ancestor may apply.
    const growth = new Map<string, number>()
    elements.forEach((el) => {
      const node = nodes.current.get(el.id)
      if (!node) return
      const extra = node.offsetHeight - el.size.height
      if (extra > GROWTH_EPSILON) growth.set(el.id, extra)
    })

    const next: Offsets = {}
    if (growth.size > 0) {
      elements.forEach((el) => {
        let delta = 0
        elements.forEach((other) => {
          const extra = growth.get(other.id)
          if (!extra || other.id === el.id) return
          // Strictly below: the grown element's authored bottom edge is at or
          // above this element's top edge.
          if (other.position.y + other.size.height <= el.position.y) {
            delta += extra
          }
        })
        if (delta > 0) next[el.id] = delta
      })
    }

    // translateY does not affect layout, so re-measuring after applying the
    // offsets yields the same growth — the equality guard settles it there.
    setOffsets((prev) => (sameOffsets(prev, next) ? prev : next))
  }, [elements])

  useLayoutEffect(() => {
    if (!enabled) {
      setOffsets((prev) => (Object.keys(prev).length ? {} : prev))
      return undefined
    }
    measure()

    // Sample data, web fonts and image decoding all land after the first
    // layout pass; observing the wrappers re-measures when they actually do.
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(measure)
    nodes.current.forEach((node) => observer.observe(node))
    return () => observer.disconnect()
  }, [enabled, measure])

  const offsetOf = useCallback((id: string) => offsets[id] || 0, [offsets])

  return { register, offsetOf }
}
