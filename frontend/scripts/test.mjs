// Terminal VS Code di Windows bisa memberi cwd "c:\..." (huruf kecil). Vitest lalu
// memuat dirinya dua kali dan gagal dengan "failed to find the current suite".
// Karena itu Vitest dijalankan dari path yang huruf drive-nya sudah dibesarkan.
import { spawnSync } from 'node:child_process'

const cwd = process.cwd().replace(/^[a-z]:/, (drive) => drive.toUpperCase())
const args = ['node_modules/vitest/vitest.mjs', 'run', ...process.argv.slice(2)]
process.exit(spawnSync(process.execPath, args, { cwd, stdio: 'inherit' }).status ?? 1)
