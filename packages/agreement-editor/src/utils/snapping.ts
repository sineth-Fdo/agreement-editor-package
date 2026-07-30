/**
 * Smart-guide snapping for drag gestures (PowerPoint/Figma style).
 *
 * While an element moves, its left/centre/right (and top/middle/bottom) are
 * compared against a set of candidate lines: the region's centre lines, the
 * region edges, and the edges/centres of every other element in the same
 * region. Within the threshold the element "magnetises" to the nearest line
 * and the caller gets the line back to render as a visual guide.
 */
import { getContentSize, getRegionList } from './templateUtils'
import { Region, SnapGuideLine } from '../types/editor.types'
import {
  AgreementTemplate,
  ElementPosition,
  ElementSize
} from '../types/template.types'

interface SnapCandidate {
  position: number
  kind: SnapGuideLine['kind']
}

export interface SnapOutcome {
  x: number
  y: number
  guideX: SnapGuideLine | null
  guideY: SnapGuideLine | null
}

interface AxisHit {
  delta: number
  guide: SnapCandidate
}

/** Nearest candidate within threshold for any anchor (start/centre/end) of the element. */
const snapAxis = (
  value: number,
  extent: number,
  candidates: SnapCandidate[],
  threshold: number
): AxisHit | null => {
  const anchors = [0, extent / 2, extent]
  let best: AxisHit | null = null
  candidates.forEach((candidate) => {
    anchors.forEach((anchor) => {
      const delta = candidate.position - (value + anchor)
      if (
        Math.abs(delta) <= threshold &&
        (best === null || Math.abs(delta) < Math.abs(best.delta))
      ) {
        best = { delta, guide: candidate }
      }
    })
  })
  return best
}

export const computeSnap = (
  template: AgreementTemplate,
  region: Region,
  pageId: string | null,
  elementId: string,
  proposed: ElementPosition,
  size: ElementSize,
  threshold: number
): SnapOutcome => {
  const content = getContentSize(template.pageSetup)
  const regionW = content.width
  const regionH =
    region === 'header'
      ? template.header.height
      : region === 'footer'
        ? template.footer.height
        : content.height

  const vertical: SnapCandidate[] = [
    { position: 0, kind: 'edge' },
    { position: regionW / 2, kind: 'center' },
    { position: regionW, kind: 'edge' }
  ]
  const horizontal: SnapCandidate[] = [
    { position: 0, kind: 'edge' },
    { position: regionH / 2, kind: 'center' },
    { position: regionH, kind: 'edge' }
  ]

  const siblings = (getRegionList(template, region, pageId) || []).filter(
    (el) => el.id !== elementId
  )
  siblings.forEach((el) => {
    vertical.push(
      { position: el.position.x, kind: 'element' },
      { position: el.position.x + el.size.width / 2, kind: 'element' },
      { position: el.position.x + el.size.width, kind: 'element' }
    )
    horizontal.push(
      { position: el.position.y, kind: 'element' },
      { position: el.position.y + el.size.height / 2, kind: 'element' },
      { position: el.position.y + el.size.height, kind: 'element' }
    )
  })

  const hitX = snapAxis(proposed.x, size.width, vertical, threshold)
  const hitY = snapAxis(proposed.y, size.height, horizontal, threshold)

  return {
    x: hitX ? Math.round(proposed.x + hitX.delta) : proposed.x,
    y: hitY ? Math.round(proposed.y + hitY.delta) : proposed.y,
    guideX: hitX
      ? { position: hitX.guide.position, kind: hitX.guide.kind }
      : null,
    guideY: hitY
      ? { position: hitY.guide.position, kind: hitY.guide.kind }
      : null
  }
}
