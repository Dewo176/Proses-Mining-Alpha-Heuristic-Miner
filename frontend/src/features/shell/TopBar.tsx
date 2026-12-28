import { FileDown, Filter, Presentation } from 'lucide-react'
import type { Dataset } from '../../api/types'
import { HeaderButton } from '../../components/HeaderButton'
import { SummaryChips } from '../../components/SummaryChips'
import { ActiveFilter } from '../filter/ActiveFilter'
import { ThemeToggle } from './ThemeToggle'

interface Props {
  dataset: Dataset
  exportLabel: string
  exportDisabled: boolean
  onFilter: () => void
  onExport: () => void
  onPresent: () => void
  onFilterRemoved: (dataset: Dataset) => void
}

export function TopBar(props: Props) {
  const { dataset, exportLabel, exportDisabled, onFilter, onExport, onPresent, onFilterRemoved } = props
  return (
    <header className="border-b border-line bg-surface">
      <div className="flex min-h-16 items-center gap-x-4 gap-y-2 px-6 py-2">
        <h1 className="min-w-0 truncate text-base font-semibold" title={dataset.filename}>
          {dataset.filename}
        </h1>
        <SummaryChips summary={dataset.summary} />
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <HeaderButton icon={Presentation} label="Mode presentasi (P)" onClick={onPresent} />
          <HeaderButton icon={Filter} label="Filter" onClick={onFilter} />
          <HeaderButton
            primary
            icon={FileDown}
            label={exportLabel}
            disabled={exportDisabled}
            onClick={onExport}
          />
        </div>
      </div>
      {dataset.filter && (
        <div className="px-6 pb-3">
          <ActiveFilter filter={dataset.filter} onRemoved={onFilterRemoved} />
        </div>
      )}
    </header>
  )
}
