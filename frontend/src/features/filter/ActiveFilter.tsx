import { useMutation } from '@tanstack/react-query'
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
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="rounded-full bg-accent-soft px-3 py-0.5 [overflow-wrap:anywhere]">
        <strong>Filter aktif:</strong> {filter.description.join('; ')}
      </span>
      <button
        className="font-semibold text-accent underline"
        disabled={remove.isPending}
        onClick={() => remove.mutate()}
      >
        Hapus filter
      </button>
      {remove.error && (
        <span role="alert" className="text-danger-ink">
          {remove.error.message}
        </span>
      )}
    </div>
  )
}
