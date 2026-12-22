import { ArrowLeftRight, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Logo, LogoMark } from '../../components/Logo'
import { Tooltip } from '../../components/ui/tooltip'
import { cn } from '../../lib/utils'
import { SECTIONS, type Section } from './sections'

const STORAGE_KEY = 'sidebar-ciut'

interface Props {
  section: Section
  onNavigate: (section: Section) => void
  onChangeDataset: () => void
}

export function Sidebar({ section, onNavigate, onChangeDataset }: Props) {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(STORAGE_KEY) === '1')

  function toggle() {
    localStorage.setItem(STORAGE_KEY, collapsed ? '0' : '1')
    setCollapsed(!collapsed)
  }

  return (
    <aside
      data-collapsed={collapsed}
      className={cn(
        'sticky top-0 flex h-screen shrink-0 flex-col border-r border-line bg-surface transition-[width] duration-200',
        collapsed ? 'w-16' : 'w-60',
      )}
    >
      <div className="flex h-16 items-center px-4">
        {collapsed ? <LogoMark className="mx-auto" /> : <Logo />}
      </div>
      <nav aria-label="Navigasi utama" className="flex-1 px-3 py-2">
        <ul className="space-y-1">
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <li key={id}>
              <Item collapsed={collapsed} label={label}>
                <button
                  aria-current={section === id ? 'page' : undefined}
                  aria-label={collapsed ? label : undefined}
                  onClick={() => onNavigate(id)}
                  className={cn(
                    'flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-semibold transition-colors',
                    section === id
                      ? 'bg-accent-soft text-accent-ink'
                      : 'text-muted hover:bg-subtle hover:text-ink',
                  )}
                >
                  <Icon className="size-5 shrink-0" aria-hidden />
                  {!collapsed && label}
                </button>
              </Item>
            </li>
          ))}
        </ul>
      </nav>
      <div className="space-y-1 border-t border-line px-3 py-3">
        <Item collapsed={collapsed} label="Ganti dataset">
          <button
            onClick={onChangeDataset}
            aria-label={collapsed ? 'Ganti dataset' : undefined}
            className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-semibold text-muted hover:bg-subtle hover:text-ink"
          >
            <ArrowLeftRight className="size-5 shrink-0" aria-hidden />
            {!collapsed && 'Ganti dataset'}
          </button>
        </Item>
        <Item collapsed={collapsed} label="Perlebar sidebar">
          <button
            onClick={toggle}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Perlebar sidebar' : 'Ciutkan sidebar'}
            className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm text-muted hover:bg-subtle hover:text-ink"
          >
            {collapsed ? (
              <PanelLeftOpen className="size-5 shrink-0" aria-hidden />
            ) : (
              <PanelLeftClose className="size-5 shrink-0" aria-hidden />
            )}
            {!collapsed && 'Ciutkan'}
          </button>
        </Item>
      </div>
    </aside>
  )
}

/** Saat diciutkan hanya ikon yang tampil; namanya muncul sebagai tooltip. */
function Item({ collapsed, label, children }: { collapsed: boolean; label: string; children: ReactNode }) {
  if (!collapsed) return <>{children}</>
  return (
    <Tooltip content={label} side="right">
      {children}
    </Tooltip>
  )
}
