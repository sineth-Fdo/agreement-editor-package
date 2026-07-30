/**
 * Shared deepClone-mutate helper for properties panels — every change made
 * through it is a single undo step.
 */
import { useEditorStore } from '../../store/editorStore'
import { AgreementElement } from '../../types/template.types'
import { deepClone } from '../../utils/deepClone'

type Patcher<T extends AgreementElement> = (fn: (el: T) => void) => void

export const usePatch = <T extends AgreementElement>(
  element: T
): Patcher<T> => {
  return (fn) =>
    useEditorStore.getState().updateElement(element.id, (el) => {
      const next = deepClone(el) as T
      fn(next)
      return next
    })
}
