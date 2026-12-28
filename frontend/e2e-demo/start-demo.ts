import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { FOLDER, START_REPORT } from './paths'
import stopDemo from './stop-demo'

const isListening = (url: string) =>
  fetch(url, { signal: AbortSignal.timeout(2000) }).then(
    () => true,
    () => false,
  )

/** Menjalankan start-demo.ps1 seperti di kelas dan mencatat berapa lama sampai siap. */
export default async function startDemo() {
  mkdirSync(FOLDER, { recursive: true })
  for (const url of ['http://127.0.0.1:8000/api/health', 'http://localhost:5173']) {
    if (await isListening(url)) {
      throw new Error(`${url} sudah berjalan. Tutup dulu, supaya start-demo.ps1 diukur dari nol.`)
    }
  }
  const started = performance.now()
  const run = spawnSync(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.resolve('../start-demo.ps1'), '-NoBrowser'],
    { encoding: 'utf-8', timeout: 600_000 },
  )
  const seconds = (performance.now() - started) / 1000
  const output = `${run.stdout ?? ''}${run.stderr ?? ''}`
  const pids = [...output.matchAll(/PID jendela (\d+)/g)].map((match) => Number(match[1]))
  writeFileSync(
    START_REPORT,
    JSON.stringify({ seconds: Math.round(seconds * 10) / 10, exitCode: run.status, pids, output }, null, 2),
  )
  console.log(`start-demo.ps1 selesai dalam ${seconds.toFixed(1)} detik (kode keluar ${run.status}).`)
  if (run.status !== 0 || !output.includes('Siap untuk demo')) {
    await stopDemo()
    throw new Error(`start-demo.ps1 gagal:\n${output}`)
  }
}
