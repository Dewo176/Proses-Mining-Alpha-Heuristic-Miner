import { useEffect, useRef, type ReactNode } from 'react'

interface Props {
  title: string
  onClose: () => void
  children: ReactNode
}

/** Dialog bawaan browser: fokus terkunci di dalam, Esc menutup. */
export function Dialog({ title, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      className="m-auto max-h-[90vh] w-[min(44rem,92vw)] overflow-auto rounded-xl border border-line bg-white p-6 text-ink shadow-2xl backdrop:bg-slate-900/40"
    >
      <h2 className="mb-3 text-xl font-bold">{title}</h2>
      {children}
    </dialog>
  )
}
