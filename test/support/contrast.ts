import type { Page } from '@playwright/test'

/**
 * What on the page misses the contrast of spec section 14: text below 7:1
 * against its background, or a form control whose border is below 3:1
 * against what surrounds it. Disabled controls are
 * exempt; checkboxes and radio buttons are drawn by the browser. It waits for
 * colors that are still changing, such as those of a button just pressed.
 */
export function contrastProblems(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const transitions = document.getAnimations().filter((one) => one instanceof CSSTransition)
    await Promise.allSettled(transitions.map((one) => one.finished))

    type Color = [number, number, number, number]
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('no canvas')
    /** Any CSS color as the browser paints it. */
    const parse = (css: string): Color => {
      context.clearRect(0, 0, 1, 1)
      context.fillStyle = css
      context.fillRect(0, 0, 1, 1)
      const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data
      return [r, g, b, a / 255]
    }
    const over = (top: Color, below: Color): Color => {
      const mix = (a: number, b: number) => a * top[3] + b * (1 - top[3])
      return [mix(top[0], below[0]), mix(top[1], below[1]), mix(top[2], below[2]), 1]
    }
    const luminance = ([r, g, b]: Color) => {
      const linear = (value: number) =>
        value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4
      return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
    }
    const ratio = (a: Color, b: Color) => {
      const [x, y] = [luminance(a), luminance(b)]
      return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
    }
    const backgroundOf = (element: Element | null): Color => {
      const layers: Color[] = []
      for (let at = element; at; at = at.parentElement) {
        const color = parse(getComputedStyle(at).backgroundColor)
        layers.push(color)
        if (color[3] === 1) break
      }
      return layers.reduceRight<Color>((below, top) => over(top, below), [255, 255, 255, 1])
    }
    const visible = (element: Element) =>
      element.checkVisibility({ visibilityProperty: true }) && !element.closest('.sr-only')
    const problems = new Set<string>()
    const check = (color: string, background: Color, least: number, what: string) => {
      const found = ratio(over(parse(color), background), background)
      if (found < least) problems.add(`${found.toFixed(2)}:1 instead of ${least}:1: ${what}`)
    }

    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (texts.nextNode()) {
      const text = texts.currentNode.textContent?.trim()
      const element = texts.currentNode.parentElement
      if (!text || !element || !visible(element)) continue
      if (element.closest('script, style, option, :disabled')) continue
      check(getComputedStyle(element).color, backgroundOf(element), 7, `text "${text}"`)
    }
    for (const control of document.querySelectorAll('input, select, textarea')) {
      if (!visible(control) || control.matches(':disabled, [type=checkbox], [type=radio]')) continue
      const name = control.id || control.getAttribute('aria-label') || control.tagName
      const style = getComputedStyle(control)
      const inside = backgroundOf(control)
      check(style.borderTopColor, backgroundOf(control.parentElement), 3, `border of ${name}`)
      check(style.color, inside, 7, `value of ${name}`)
      if (control.getAttribute('placeholder'))
        check(getComputedStyle(control, '::placeholder').color, inside, 7, `placeholder of ${name}`)
    }
    return [...problems]
  })
}
