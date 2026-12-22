import type { Core, EdgeSingular, Position } from 'cytoscape'
import { useEffect, useRef } from 'react'
import { readToken } from '../../lib/theme'
import { frameAt, type Timeline, type Token, type TokenKind } from './timeline'

interface Props {
  getGraph: () => Core | null
  timeline: Timeline
  /** Waktu animasi; dibaca setiap frame. */
  time: { current: number }
  reducedMotion: boolean
}

interface Colors {
  normal: string
  forced: string
  forcedInk: string
  remaining: string
  ring: string
}

/** Kanvas di atas Cytoscape tempat token digambar dan digerakkan. */
export function TokenOverlay({ getGraph, timeline, time, reducedMotion }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current!
    const colors: Colors = {
      normal: readToken('ink'),
      forced: readToken('danger'),
      forcedInk: readToken('danger-ink'),
      remaining: readToken('problem'),
      ring: readToken('surface'),
    }
    let frame = requestAnimationFrame(function draw(now) {
      const cy = getGraph()
      if (cy) paint(canvas, cy, timeline, time.current, now, colors, reducedMotion)
      frame = requestAnimationFrame(draw)
    })
    return () => cancelAnimationFrame(frame)
  }, [getGraph, timeline, time, reducedMotion])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      data-testid="token-overlay"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  )
}

function paint(
  canvas: HTMLCanvasElement,
  cy: Core,
  timeline: Timeline,
  time: number,
  now: number,
  colors: Colors,
  reducedMotion: boolean,
) {
  const ratio = window.devicePixelRatio || 1
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
  }
  const context = canvas.getContext('2d')
  if (!context) return
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  context.clearRect(0, 0, width, height)

  const zoom = cy.zoom()
  const pan = cy.pan()
  const toScreen = ({ x, y }: Position) => ({ x: x * zoom + pan.x, y: y * zoom + pan.y })
  const radius = Math.max(4, 9 * zoom)
  // Token tertinggal berkedip; bila gerakan dikurangi, warnanya tetap.
  const blink = reducedMotion ? 1 : 0.45 + 0.55 * (0.5 + 0.5 * Math.sin((now / 700) * Math.PI * 2))

  const frame = frameAt(timeline, time)
  const phase = frame.phase
  const progress = reducedMotion ? 1 : ease(frame.progress)
  const still = phase ? phase.still : timeline.finalTokens

  const drawToken = (at: Position, kind: TokenKind, scale = 1) => {
    if (scale <= 0.01) return
    context.beginPath()
    context.arc(at.x, at.y, radius * scale, 0, Math.PI * 2)
    context.fillStyle = kind === 'forced' ? colors.forced : kind === 'remaining' ? colors.remaining : colors.normal
    context.globalAlpha = kind === 'remaining' ? blink : 1
    context.fill()
    context.globalAlpha = 1
    context.lineWidth = Math.max(1.5, 2 * zoom)
    context.strokeStyle = colors.ring
    context.stroke()
  }

  const drawLabel = (at: Position, text: string, color: string) => {
    const size = Math.max(11, 14 * zoom)
    context.font = `600 ${size}px Inter, Segoe UI, sans-serif`
    context.textAlign = 'center'
    context.lineWidth = 4
    context.strokeStyle = colors.ring
    context.strokeText(text, at.x, at.y - radius - 6)
    context.fillStyle = color
    context.fillText(text, at.x, at.y - radius - 6)
  }

  // Beberapa token di satu place disusun melingkar kecil.
  const groups = new Map<string, { kind: TokenKind; scale: number }[]>()
  const put = (token: Token, scale = 1) => {
    const list = groups.get(token.place) ?? []
    list.push({ kind: token.kind, scale })
    groups.set(token.place, list)
  }
  still.forEach((token) => put(token))
  phase?.appearing.forEach((token) => put(token, progress))
  phase?.vanishing.forEach((token) => put(token, 1 - progress))

  for (const [place, tokens] of groups) {
    const node = cy.getElementById(place)
    if (node.empty()) continue
    const center = toScreen(node.position())
    tokens.forEach((token, index) => {
      const at = offset(center, index, tokens.length, radius)
      drawToken(at, token.kind, token.scale)
      if (token.kind === 'forced') drawLabel(at, 'dipaksa', colors.forcedInk)
    })
    if (tokens.some((t) => t.kind === 'remaining')) {
      drawLabel({ x: center.x, y: center.y - radius * 1.2 }, 'tertinggal', colors.remaining)
    }
  }

  for (const moving of phase?.moving ?? []) {
    const edge = cy.getElementById(moving.edge)
    if (edge.empty() || !edge.isEdge()) continue
    drawToken(toScreen(pointOnEdge(edge, progress)), moving.kind)
  }
}

function offset(center: Position, index: number, count: number, radius: number): Position {
  if (count === 1) return center
  const angle = (index / count) * Math.PI * 2 - Math.PI / 2
  const distance = radius * 1.3
  return { x: center.x + Math.cos(angle) * distance, y: center.y + Math.sin(angle) * distance }
}

function ease(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
}

/**
 * Titik di sepanjang arc (koordinat model). Arc dagre berupa unbundled-bezier:
 * rangkaian kurva kuadrat dengan titik kontrol dari layout, yang disambung di
 * tengah-tengah dua titik kontrol, sama seperti cara Cytoscape menggambarnya.
 */
export function pointOnEdge(edge: EdgeSingular, t: number): Position {
  const start = edge.sourceEndpoint()
  const end = edge.targetEndpoint()
  const controls = (edge.controlPoints() as Position[] | undefined) ?? []
  if (controls.length === 0) return lerp(start, end, t)
  const anchors = [start]
  controls.forEach((control, i) => {
    if (i > 0) anchors.push(lerp(controls[i - 1], control, 0.5))
  })
  anchors.push(end)
  // Satu kurva kuadrat per titik kontrol: anchors[i] → controls[i] → anchors[i+1].
  const segments = controls.length
  const scaled = Math.min(t, 0.9999) * segments
  const i = Math.floor(scaled)
  const local = scaled - i
  const a = anchors[i]
  const c = controls[i]
  const b = anchors[i + 1]
  const u = 1 - local
  return {
    x: u * u * a.x + 2 * u * local * c.x + local * local * b.x,
    y: u * u * a.y + 2 * u * local * c.y + local * local * b.y,
  }
}

function lerp(a: Position, b: Position, t: number): Position {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}
