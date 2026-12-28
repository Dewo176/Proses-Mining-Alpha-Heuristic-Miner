/**
 * Penulisan rumus, sama dengan `_notation_markup` di backend/app/export/blocks.py.
 *
 * - `T_L` menjadi T dengan subscript L. Nama parameter seperti `min_frequency`
 *   tidak tersentuh karena hurufnya tidak berdiri sendiri.
 * - Karakter subscript Unicode (t₁, tᵢ₊₁) dijadikan subscript biasa, karena
 *   glyph-nya di banyak font terlalu kecil.
 * - Bila `variables`, huruf tunggal dicetak miring sebagai variabel.
 */
export type NotationToken =
  | { kind: 'text'; text: string }
  | { kind: 'variable'; text: string }
  | { kind: 'subscript'; text: string }

const NOTATION =
  /(?<![A-Za-z0-9_])([A-Za-z])(?:_([A-Za-z0-9]{1,2}))?(?![A-Za-z0-9_])|([\u2080-\u208b\u1d62\u2099\u2c7c]+)/g

const UNICODE_SUBSCRIPTS: Record<string, string> = Object.fromEntries(
  [...'₀₁₂₃₄₅₆₇₈₉₊₋ᵢₙⱼ'].map((char, index) => [char, '0123456789+-inj'[index]]),
)

export function notationTokens(text: string, variables = false): NotationToken[] {
  const tokens: NotationToken[] = []
  const pushText = (value: string) => {
    if (!value) return
    const last = tokens.at(-1)
    if (last?.kind === 'text') last.text += value
    else tokens.push({ kind: 'text', text: value })
  }
  let last = 0
  for (const match of text.matchAll(NOTATION)) {
    const [whole, base, subscript, unicodeSubscript] = match
    const start = match.index
    if (base && !subscript && !variables) continue
    pushText(text.slice(last, start))
    if (unicodeSubscript) {
      const converted = [...unicodeSubscript].map((char) => UNICODE_SUBSCRIPTS[char]).join('')
      tokens.push({ kind: 'subscript', text: converted })
    } else {
      if (variables) tokens.push({ kind: 'variable', text: base })
      else pushText(base)
      if (subscript) tokens.push({ kind: 'subscript', text: subscript })
    }
    last = start + whole.length
  }
  pushText(text.slice(last))
  return tokens
}
