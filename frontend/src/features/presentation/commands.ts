/**
 * Perintah dari pintasan keyboard ke komponen yang sedang tampil, misalnya
 * "putar token" ke panel simulasi. Komponen yang tidak tampil tidak mendengar.
 */
import { useEffect, useRef } from 'react'

export type Command = 'fit' | 'play'

const bus = new EventTarget()

export function sendCommand(command: Command) {
  bus.dispatchEvent(new Event(command))
}

export function useCommand(command: Command, handler: () => void) {
  const latest = useRef(handler)
  useEffect(() => {
    latest.current = handler
  })
  useEffect(() => {
    const listener = () => latest.current()
    bus.addEventListener(command, listener)
    return () => bus.removeEventListener(command, listener)
  }, [command])
}
