import { Dialog } from '../../components/Dialog'
import { SHORTCUT_HELP } from './shortcuts'

/** Daftar pintasan keyboard mode presentasi. */
export function HelpOverlay({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Pintasan keyboard" onClose={onClose}>
      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-2.5">
        {SHORTCUT_HELP.map(({ keys, action }) => (
          <div key={action} className="contents">
            <dt className="flex gap-1">
              {keys.map((key) => (
                <kbd
                  key={key}
                  className="min-w-8 rounded-md border border-line-strong bg-subtle px-2 py-0.5 text-center font-mono text-sm font-semibold shadow-[0_1px_0_var(--line-strong)]"
                >
                  {key}
                </kbd>
              ))}
            </dt>
            <dd>{action}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-5 text-sm text-muted">
        Pintasan tidak aktif saat mengetik di kolom isian. Tekan F11 agar browser
        memenuhi layar.
      </p>
    </Dialog>
  )
}
