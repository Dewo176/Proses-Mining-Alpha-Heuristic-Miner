import { animate, useReducedMotion } from 'framer-motion'
import { useEffect, useState } from 'react'

interface Props {
  value: number
  format: (value: number) => string
}

/**
 * Angka yang naik singkat dari nol saat pertama tampil. Pembaca layar dan test
 * langsung mendapat nilai akhirnya; tanpa animasi bila gerakan dikurangi.
 */
export function CountUp({ value, format }: Props) {
  const reduced = useReducedMotion()
  const [shown, setShown] = useState(reduced ? value : 0)
  useEffect(() => {
    if (reduced) {
      setShown(value)
      return
    }
    const controls = animate(0, value, { duration: 0.7, ease: 'easeOut', onUpdate: setShown })
    return () => controls.stop()
  }, [value, reduced])
  return (
    <>
      <span aria-hidden>{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </>
  )
}
