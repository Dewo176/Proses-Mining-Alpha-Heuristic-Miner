import type { Block, CellStyle, SetsBlock, TableBlock } from '../api/types'
import { formatInteger, formatNumber } from '../lib/format'

/** Satu penampil untuk semua block dari semua miner. */
export function BlockRenderer({ block }: { block: Block }) {
  switch (block.type) {
    case 'table':
      return <Table block={block} />
    case 'sets':
      return <Sets block={block} />
    case 'text':
      return (
        <p className="w-fit max-w-[110ch] rounded-lg border border-line bg-subtle px-4 py-3 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
          {block.content}
        </p>
      )
  }
}

const CELL_STYLES: Record<CellStyle, string> = {
  causal: 'bg-success-soft font-semibold text-success-ink',
  reverse: 'bg-accent-soft font-semibold text-accent-ink',
  parallel: 'bg-warning-soft font-semibold text-warning-ink',
  unrelated: 'bg-subtle text-muted',
  accepted: 'bg-success-soft font-semibold text-success-ink',
  rejected: 'bg-danger-soft text-danger-ink',
  forced: 'bg-warning-soft font-semibold text-warning-ink',
}

/** Backend menambahkan ini ke caption bila tabel dipotong. */
const TRUNCATED = /^(.*) \(ditampilkan (\d+) dari (\d+) baris\)$/

function Table({ block }: { block: TableBlock }) {
  const truncated = TRUNCATED.exec(block.caption)
  const caption = truncated ? truncated[1] : block.caption
  // Kolom pertama tanpa judul berarti tabel matriks: isinya judul baris.
  const isMatrix = block.columns[0] === ''

  function align(column: number): string {
    if (isMatrix) return 'text-center'
    return typeof block.rows[0]?.[column] === 'number' ? 'text-right' : 'text-left'
  }

  return (
    <figure>
      <figcaption className="mb-2 text-sm font-semibold">{caption}</figcaption>
      <div className="w-fit max-w-full overflow-x-auto rounded-lg border border-line">
        <table className="border-collapse text-sm">
          <thead>
            <tr className="bg-subtle text-muted">
              {block.columns.map((column, index) => (
                <th
                  key={index}
                  scope="col"
                  className={`border-b border-line px-3 py-1.5 whitespace-nowrap ${align(index)} ${isMatrix ? 'min-w-12' : ''}`}
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, rowIndex) => (
              <tr
                key={rowIndex}
                className={`border-b border-line last:border-b-0 ${isMatrix ? '' : 'even:bg-zebra hover:bg-subtle'}`}
              >
                {row.map((cell, index) => {
                  const content = typeof cell === 'number' ? formatNumber(cell) : cell
                  if (isMatrix && index === 0) {
                    return (
                      <th key={index} scope="row" className="bg-subtle px-3 py-1.5 text-muted">
                        {content}
                      </th>
                    )
                  }
                  const style = block.cell_styles?.[rowIndex][index]
                  return (
                    <td
                      key={index}
                      data-style={style ?? undefined}
                      className={`border-l border-line px-3 py-1.5 tabular-nums first:border-l-0 ${align(index)} ${style ? CELL_STYLES[style] : ''}`}
                    >
                      {content}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {truncated && (
        <p role="note" className="mt-2 text-sm text-muted">
          Tabel dipotong: ditampilkan {formatInteger(Number(truncated[2]))} dari{' '}
          {formatInteger(Number(truncated[3]))} baris.
        </p>
      )}
    </figure>
  )
}

function Sets({ block }: { block: SetsBlock }) {
  return (
    <dl className="space-y-2 rounded-lg border border-line bg-subtle px-4 py-3 font-mono text-sm">
      {block.items.map(({ label, value }) => (
        <div key={label} className="flex gap-2">
          <dt className="font-semibold whitespace-nowrap text-accent-ink">{label} =</dt>
          <dd className="[overflow-wrap:anywhere]">
            {value.length ? `{ ${value.join(', ')} }` : '∅'}
          </dd>
        </div>
      ))}
    </dl>
  )
}
