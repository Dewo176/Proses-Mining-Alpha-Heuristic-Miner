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
        <p className="w-fit max-w-[110ch] rounded-md border border-line bg-slate-50 px-3 py-2 whitespace-pre-wrap [overflow-wrap:anywhere]">
          {block.content}
        </p>
      )
  }
}

const CELL_STYLES: Record<CellStyle, string> = {
  causal: 'bg-green-200 font-bold text-green-950',
  reverse: 'bg-sky-200 font-bold text-sky-950',
  parallel: 'bg-amber-200 font-bold text-amber-950',
  unrelated: 'bg-slate-100 text-slate-600',
  accepted: 'bg-green-200 font-bold text-green-950',
  rejected: 'bg-red-100 text-red-900',
  forced: 'bg-amber-200 font-bold text-amber-950',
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
      <figcaption className="mb-1.5 font-semibold">{caption}</figcaption>
      <div className="w-fit max-w-full overflow-x-auto rounded-md border border-line">
        <table className="border-collapse">
          <thead>
            <tr className="bg-slate-200">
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
              <tr key={rowIndex} className="border-b border-line last:border-b-0">
                {row.map((cell, index) => {
                  const content = typeof cell === 'number' ? formatNumber(cell) : cell
                  if (isMatrix && index === 0) {
                    return (
                      <th key={index} scope="row" className="bg-slate-200 px-3 py-1.5">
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
        <p role="note" className="mt-1.5 text-muted">
          Tabel dipotong: ditampilkan {formatInteger(Number(truncated[2]))} dari{' '}
          {formatInteger(Number(truncated[3]))} baris.
        </p>
      )}
    </figure>
  )
}

function Sets({ block }: { block: SetsBlock }) {
  return (
    <dl className="space-y-1.5 font-mono">
      {block.items.map(({ label, value }) => (
        <div key={label} className="flex gap-2">
          <dt className="font-bold whitespace-nowrap">{label} =</dt>
          <dd className="[overflow-wrap:anywhere]">
            {value.length ? `{ ${value.join(', ')} }` : '∅'}
          </dd>
        </div>
      ))}
    </dl>
  )
}
