import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { START_REPORT } from './paths'

/** Menutup hanya jendela server yang dibuka start-demo.ps1, beserta prosesnya. */
export default async function stopDemo() {
  if (!existsSync(START_REPORT)) return
  const { pids } = JSON.parse(readFileSync(START_REPORT, 'utf-8')) as { pids: number[] }
  for (const pid of pids) spawnSync('taskkill', ['/T', '/F', '/PID', String(pid)])
}
