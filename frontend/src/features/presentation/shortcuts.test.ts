import { describe, expect, it } from 'vitest'
import { isEditable, shortcutFor } from './shortcuts'

const key = (k: string, extra: object = {}) => ({ key: k, ...extra })

describe('pintasan mode presentasi', () => {
  it('di luar presentasi hanya P yang aktif', () => {
    expect(shortcutFor(key('p'), false)).toEqual({ kind: 'toggle' })
    expect(shortcutFor(key('P'), false)).toEqual({ kind: 'toggle' })
    for (const k of ['ArrowRight', 'm', ' ', 'f', '1', '?', 'Escape']) {
      expect(shortcutFor(key(k), false)).toBeNull()
    }
  })

  it('di dalam presentasi', () => {
    expect(shortcutFor(key('ArrowLeft'), true)).toEqual({ kind: 'step', delta: -1 })
    expect(shortcutFor(key('ArrowRight'), true)).toEqual({ kind: 'step', delta: 1 })
    expect(shortcutFor(key('M'), true)).toEqual({ kind: 'method' })
    expect(shortcutFor(key(' '), true)).toEqual({ kind: 'play' })
    expect(shortcutFor(key('f'), true)).toEqual({ kind: 'fit' })
    expect(shortcutFor(key('?'), true)).toEqual({ kind: 'help' })
    expect(shortcutFor(key('Escape'), true)).toEqual({ kind: 'exit' })
    expect(shortcutFor(key('1'), true)).toEqual({ kind: 'section', section: 'discovery' })
    expect(shortcutFor(key('2'), true)).toEqual({ kind: 'section', section: 'comparison' })
    expect(shortcutFor(key('3'), true)).toEqual({ kind: 'section', section: 'business' })
    expect(shortcutFor(key('4'), true)).toEqual({ kind: 'section', section: 'export' })
    expect(shortcutFor(key('5'), true)).toBeNull()
    expect(shortcutFor(key('0'), true)).toBeNull()
    expect(shortcutFor(key('x'), true)).toBeNull()
  })

  it('tombol dengan Ctrl, Alt, atau Cmd dibiarkan', () => {
    expect(shortcutFor(key('p', { ctrlKey: true }), true)).toBeNull()
    expect(shortcutFor(key('f', { metaKey: true }), true)).toBeNull()
    expect(shortcutFor(key('1', { altKey: true }), true)).toBeNull()
  })

  it('mati saat fokus di kolom isian, kecuali Esc', () => {
    const input = document.createElement('input')
    const text = { target: input }
    expect(shortcutFor(key('2', text), true)).toBeNull()
    expect(shortcutFor(key('p', text), false)).toBeNull()
    expect(shortcutFor(key(' ', text), true)).toBeNull()
    expect(shortcutFor(key('Escape', text), true)).toEqual({ kind: 'exit' })
  })

  it('mengenali kolom isian', () => {
    const make = (tag: string, type?: string) => {
      const element = document.createElement(tag)
      if (type) element.setAttribute('type', type)
      return element
    }
    expect(isEditable(make('input'))).toBe(true)
    expect(isEditable(make('input', 'search'))).toBe(true)
    expect(isEditable(make('input', 'range'))).toBe(true)
    expect(isEditable(make('textarea'))).toBe(true)
    expect(isEditable(make('select'))).toBe(false)
    expect(isEditable(make('input', 'checkbox'))).toBe(false)
    expect(isEditable(make('button'))).toBe(false)
    expect(isEditable(document.body)).toBe(false)
    expect(isEditable(null)).toBe(false)
  })
})
