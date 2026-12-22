import { BarChart3, Database, FileDown, GitCompareArrows, Workflow, type LucideIcon } from 'lucide-react'

export type Section = 'dataset' | 'discovery' | 'comparison' | 'business' | 'export'

export const SECTIONS: { id: Section; label: string; icon: LucideIcon }[] = [
  { id: 'dataset', label: 'Dataset', icon: Database },
  { id: 'discovery', label: 'Penemuan proses', icon: Workflow },
  { id: 'comparison', label: 'Perbandingan model', icon: GitCompareArrows },
  { id: 'business', label: 'Analisis bisnis', icon: BarChart3 },
  { id: 'export', label: 'Ekspor', icon: FileDown },
]

export const labelOf = (section: Section) => SECTIONS.find(({ id }) => id === section)!.label
