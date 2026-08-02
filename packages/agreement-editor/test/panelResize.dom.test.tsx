// @vitest-environment jsdom
/**
 * Resizable side panels, and the one rule that makes them safe: the CANVAS
 * keeps its middle. Each panel has its own min/max, but the effective ceiling
 * is whatever is left of the shell after the other panel, the two handles and
 * `CANVAS_MIN_WIDTH` — otherwise two comfortable panels add up to more than a
 * laptop screen and push the document out of view.
 *
 * Driven through the keyboard, which is both the accessible path and the one
 * jsdom can express faithfully (it has no layout, so pointer geometry would be
 * fiction). The pointer drag is verified against a real browser instead.
 *
 * Rendered with react-dom directly (no testing library in this package).
 */
import React, { act, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import PanelResizer from '../src/components/PanelResizer'
import { usePanelWidths } from '../src/hooks/usePanelWidths'
import {
  CANVAS_MIN_WIDTH,
  PANEL_HANDLE_WIDTH,
  PROPERTIES_WIDTH,
  SIDEBAR_WIDTH
} from '../src/models/constants'

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

const SHELL_WIDTH = 900
const HANDLES = 2 * PANEL_HANDLE_WIDTH

function Shell() {
  const shellRef = useRef<HTMLDivElement>(null)
  const panels = usePanelWidths(shellRef)
  return (
    <div ref={shellRef} data-testid="shell" style={{ display: 'flex' }}>
      <aside data-testid="sidebar" style={{ width: panels.sidebar }} />
      <PanelResizer
        side="left"
        label="Resize sidebar"
        width={panels.sidebar}
        min={SIDEBAR_WIDTH.min}
        max={panels.maxFor('sidebar')}
        onResize={(w) => panels.setWidth('sidebar', w)}
        onReset={() => panels.reset('sidebar')}
      />
      <main data-testid="canvas" style={{ flex: 1 }} />
      <PanelResizer
        side="right"
        label="Resize properties panel"
        width={panels.properties}
        min={PROPERTIES_WIDTH.min}
        max={panels.maxFor('properties')}
        onResize={(w) => panels.setWidth('properties', w)}
        onReset={() => panels.reset('properties')}
      />
      <aside data-testid="properties" style={{ width: panels.properties }} />
    </div>
  )
}

let container: HTMLElement
let root: ReturnType<typeof createRoot>

const widthOf = (testId: string): number =>
  parseInt(
    (container.querySelector(`[data-testid="${testId}"]`) as HTMLElement).style
      .width,
    10
  )

const handle = (label: string): HTMLElement =>
  container.querySelector(`[aria-label="${label}"]`) as HTMLElement

const press = (label: string, key: string, times = 1): void => {
  for (let i = 0; i < times; i += 1) {
    act(() => {
      handle(label).dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true })
      )
    })
  }
}

/** jsdom has no layout: give the shell the width the clamp reasons about. */
const setShellWidth = (width: number): void => {
  Object.defineProperty(
    container.querySelector('[data-testid="shell"]') as HTMLElement,
    'clientWidth',
    { configurable: true, get: () => width }
  )
}

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => {
    root.render(<Shell />)
  })
  setShellWidth(SHELL_WIDTH)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('panel resizing', () => {
  it('starts at the default widths', () => {
    expect(widthOf('sidebar')).toBe(SIDEBAR_WIDTH.default)
    expect(widthOf('properties')).toBe(PROPERTIES_WIDTH.default)
  })

  it('widens the sidebar towards the canvas', () => {
    press('Resize sidebar', 'ArrowRight')
    expect(widthOf('sidebar')).toBeGreaterThan(SIDEBAR_WIDTH.default)
  })

  it('never squeezes the canvas below its minimum', () => {
    // Far more presses than there is room for.
    press('Resize sidebar', 'ArrowRight', 40)
    press('Resize properties panel', 'ArrowLeft', 40)

    // The handles live in the same row, so they come off the canvas too.
    const canvas =
      SHELL_WIDTH - widthOf('sidebar') - widthOf('properties') - HANDLES
    expect(canvas).toBeGreaterThanOrEqual(CANVAS_MIN_WIDTH)
  })

  it('stops one panel at what the other one left it', () => {
    press('Resize sidebar', 'ArrowRight', 40)
    // The sidebar's own max is bigger than this: the canvas is the binder.
    expect(widthOf('sidebar')).toBe(
      SHELL_WIDTH - PROPERTIES_WIDTH.default - CANVAS_MIN_WIDTH - HANDLES
    )
    expect(widthOf('sidebar')).toBeLessThan(SIDEBAR_WIDTH.max)
  })

  it('stops at each panel’s own minimum', () => {
    press('Resize sidebar', 'ArrowLeft', 40)
    press('Resize properties panel', 'ArrowRight', 40)
    expect(widthOf('sidebar')).toBe(SIDEBAR_WIDTH.min)
    expect(widthOf('properties')).toBe(PROPERTIES_WIDTH.min)
  })

  it('moves in bigger steps with Shift', () => {
    // A wide shell, so the step is what is measured and not the clamp.
    setShellWidth(1600)
    press('Resize sidebar', 'ArrowRight')
    const oneStep = widthOf('sidebar') - SIDEBAR_WIDTH.default
    press('Resize sidebar', 'Home')
    act(() => {
      handle('Resize sidebar').dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowRight',
          shiftKey: true,
          bubbles: true
        })
      )
    })
    expect(widthOf('sidebar') - SIDEBAR_WIDTH.default).toBe(oneStep * 4)
  })

  it('restores the default width', () => {
    press('Resize properties panel', 'ArrowLeft', 5)
    expect(widthOf('properties')).not.toBe(PROPERTIES_WIDTH.default)
    press('Resize properties panel', 'Home')
    expect(widthOf('properties')).toBe(PROPERTIES_WIDTH.default)
  })

  it('exposes the live bounds to assistive tech', () => {
    press('Resize sidebar', 'ArrowRight', 40)
    const separator = handle('Resize sidebar')
    expect(separator.getAttribute('role')).toBe('separator')
    expect(separator.getAttribute('aria-valuenow')).toBe(
      String(widthOf('sidebar'))
    )
    // The advertised maximum is the canvas-aware one, not the static ceiling.
    expect(separator.getAttribute('aria-valuemax')).toBe(
      String(SHELL_WIDTH - PROPERTIES_WIDTH.default - CANVAS_MIN_WIDTH - HANDLES)
    )
  })
})
