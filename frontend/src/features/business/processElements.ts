/** Graf proses: aktivitas sebagai kotak, arc berwarna menurut waktu tunggunya. */
import type { ElementDefinition } from 'cytoscape'
import type { Waiting, WaitingTransition } from '../../api/types'
import { arcWidth, frequencyImage, shorten } from '../../components/petriNetElements'
import { formatInteger } from '../../lib/format'

/** Hijau, kuning, merah. Cukup gelap untuk garis di atas latar putih. */
const HEAT_STOPS = [
  [21, 128, 61],
  [202, 138, 4],
  [185, 28, 28],
]

/** Versi tema gelap: lebih terang, supaya garisnya tetap kontras di latar gelap. */
const DARK_HEAT_STOPS = [
  [74, 222, 128],
  [250, 204, 21],
  [248, 113, 113],
]

/** 0 (tercepat) menjadi hijau, 1 (terlambat) menjadi merah. */
export function heatColor(heat: number, dark = false): string {
  const stops = dark ? DARK_HEAT_STOPS : HEAT_STOPS
  const position = Math.min(1, Math.max(0, heat)) * (stops.length - 1)
  const index = Math.min(Math.floor(position), stops.length - 2)
  const mix = stops[index].map((from, channel) =>
    Math.round(from + (stops[index + 1][channel] - from) * (position - index)),
  )
  return `rgb(${mix.join(', ')})`
}

export function transitionId({ source, target }: { source: string; target: string }): string {
  return JSON.stringify([source, target])
}

/** Aktivitas yang tidak punya arc tetap digambar, supaya tidak terkesan hilang. */
export function processElements(
  { activities, bottlenecks }: Waiting,
  shown: WaitingTransition[],
  colors: { text?: string; dark?: boolean } = {},
): ElementDefinition[] {
  const slowest = new Set(bottlenecks.map(transitionId))
  const maxCount = Math.max(1, ...shown.map((transition) => transition.count))
  return [
    ...activities.map(({ name, events }) => ({
      group: 'nodes' as const,
      data: {
        id: name,
        label: shorten(name),
        frequencyText: formatInteger(events),
        frequencyImage: frequencyImage(formatInteger(events), colors.text),
      },
      classes: 'transition',
    })),
    ...shown.map((transition) => ({
      group: 'edges' as const,
      data: {
        id: transitionId(transition),
        source: transition.source,
        target: transition.target,
        label: transition.median.text,
        count: transition.count,
        width: arcWidth(transition.count, maxCount),
        color: heatColor(transition.heat, colors.dark),
      },
      classes: slowest.has(transitionId(transition)) ? 'bottleneck' : '',
    })),
  ]
}

export type SortKey = 'name' | 'count' | 'median' | 'p90' | 'mean' | 'share'

export const nameOf = ({ source, target }: WaitingTransition) => `${source} → ${target}`

const VALUES: Record<Exclude<SortKey, 'name'>, (t: WaitingTransition) => number> = {
  count: (t) => t.count,
  median: (t) => t.median.seconds,
  p90: (t) => t.p90.seconds,
  mean: (t) => t.mean.seconds,
  share: (t) => t.share_of_time,
}

export function sortTransitions(
  transitions: WaitingTransition[],
  key: SortKey,
  descending: boolean,
): WaitingTransition[] {
  const sorted = [...transitions].sort((a, b) =>
    key === 'name' ? nameOf(a).localeCompare(nameOf(b), 'id') : VALUES[key](a) - VALUES[key](b),
  )
  return descending ? sorted.reverse() : sorted
}
