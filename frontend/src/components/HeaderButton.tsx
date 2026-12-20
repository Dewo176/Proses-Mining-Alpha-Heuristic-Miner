import type { ReactNode } from 'react'

export const ICONS = {
  filter: <path d="M3 5h18l-7 8.5V20l-4-2v-4.5z" />,
  pdf: (
    <>
      <path d="M12 3v11m0 0-4-4m4 4 4-4" />
      <path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
    </>
  ),
  dataset: (
    <>
      <path d="M4 8h14m0 0-4-4m4 4-4 4" />
      <path d="M20 16H6m0 0 4-4m-4 4 4 4" />
    </>
  ),
}

interface Props {
  icon: ReactNode
  label: string
  onClick: () => void
  disabled?: boolean
  primary?: boolean
}

/** Di layar sempit hanya ikonnya yang tampil; namanya tetap ada di tooltip. */
export function HeaderButton({ icon, label, onClick, disabled, primary }: Props) {
  return (
    <button
      className={`${primary ? 'btn-primary' : 'btn'} flex items-center gap-2 max-wide:px-2.5`}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden
        className="size-5 fill-none stroke-current stroke-2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {icon}
      </svg>
      <span className="max-wide:hidden">{label}</span>
    </button>
  )
}
