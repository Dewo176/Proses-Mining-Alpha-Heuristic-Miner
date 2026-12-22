import { useMutation } from '@tanstack/react-query'
import { Filter, X } from 'lucide-react'
import { getDataset } from '../../api/client'
import type { Dataset, DatasetFilter } from '../../api/types'

interface Props {
  filter: DatasetFilter
  onRemoved: (dataset: Dataset) => void
}

export function ActiveFilter({ filter, onRemoved }: Props) {
  const remove = useMutation({
    mutationFn: () => getDataset(filter.source_dataset_id),
    onSuccess: onRemoved,
  })
  const description = filter.description.join('; ')
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      <span
        title={description}
        className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-accent-soft py-1 pr-1 pl-3 text-sm text-accent-ink"
      >
        <Filter className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate">
          <span className="font-semibold">Filter aktif:</span> {description}
        </span>
        <button
          className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 font-semibold hover:bg-accent/15"
          disabled={remove.isPending}
          onClick={() => remove.mutate()}
        >
          <X className="size-3.5" aria-hidden />
          Hapus filter
        </button>
      </span>
      {remove.error && (
        <span role="alert" className="text-sm text-danger-ink">
          {remove.error.message}
        </span>
      )}
    </div>
  )
}
