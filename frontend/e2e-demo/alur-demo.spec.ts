/**
 * Alur demo di kelas, berurutan, setelah start-demo.ps1: dataset asuransi →
 * Alpha → Heuristic (slider 2% → 0% → 2%) → Perbandingan model → Analisis
 * bisnis → Ekspor PDF → mode presentasi. Setiap langkah difoto dan diukur.
 */
import type { Core } from 'cytoscape'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { expect, goTo, test, type Locator, type Page } from '../e2e/test'
import { FOLDER, START_REPORT } from './paths'

const timings: { langkah: string; detik: number }[] = []
const pdfText: Record<string, number> = {}
let shots = 0

async function timed(name: string, action: () => Promise<void>) {
  const started = performance.now()
  await action()
  timings.push({ langkah: name, detik: Math.round(performance.now() - started) / 1000 })
}

async function shoot(page: Page, name: string, fullPage = false) {
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 10_000 })
  await page.mouse.move(0, 0)
  await page.waitForTimeout(300)
  shots += 1
  await page.screenshot({ path: `${FOLDER}/${String(shots).padStart(2, '0')}-${name}.png`, fullPage })
}

function onGraph<T>(net: Locator, read: (cy: Core) => T): Promise<T> {
  return net.evaluate(
    (element, source) => new Function('cy', `return (${source})(cy)`)((element as any)._cyreg.cy),
    read.toString(),
  )
}

async function hasTokens(overlay: Locator): Promise<boolean> {
  return overlay.evaluate((canvas: HTMLCanvasElement) => {
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
    for (let i = 3; i < data.length; i += 4) if (data[i] > 0) return true
    return false
  })
}

/** Ekspor dari halaman Ekspor; halaman PDF dirender ke PNG dan ukuran teksnya diukur. */
async function exportPdf(page: Page, name: string, ...pages: string[]) {
  const button = page.getByRole('button', { name: 'Buat PDF' })
  await expect(button).toBeEnabled({ timeout: 30_000 })
  const download = page.waitForEvent('download')
  await button.click()
  const target = `${FOLDER}/${name}.pdf`
  await (await download).saveAs(target)
  const output = execFileSync(
    path.resolve('../backend/.venv/Scripts/python'),
    ['e2e/render_pdf_pages.py', target, `${FOLDER}/${name}`, ...pages],
    { encoding: 'utf-8' },
  )
  const report = JSON.parse(output) as { pages: number; textPoints: number }
  pdfText[name] = report.textPoints
  expect(report.textPoints).toBeGreaterThanOrEqual(8)
  return report
}

const step = (page: Page, title: string) =>
  page.getByRole('navigation', { name: 'Daftar langkah' }).getByRole('button', { name: title }).click()

test('alur demo lengkap setelah start-demo.ps1', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const net = page.getByTestId('petri-net')

  await test.step('Halaman awal dan dataset asuransi', async () => {
    await timed('Buka aplikasi (halaman awal)', async () => {
      await page.goto('/')
      await expect(page.getByRole('button', { name: 'Klaim asuransi' })).toBeVisible()
    })
    await shoot(page, 'halaman-awal')
    await timed('Muat dataset asuransi (180.000 event)', async () => {
      await page.getByRole('button', { name: 'Klaim asuransi' }).click()
      await expect(page.getByLabel('Ringkasan dataset')).toContainText('180.000 event', {
        timeout: 60_000,
      })
    })
    await expect(page.getByLabel('Ringkasan dataset')).toContainText('30.000 case')
    await shoot(page, 'dataset-asuransi-dimuat')
  })

  await test.step('Alpha Miner: langkah, peringatan, animasi token', async () => {
    await timed('Penemuan proses: Alpha Miner', async () => {
      await page.getByRole('button', { name: 'Lanjut ke analisis' }).click()
      await expect(net).toHaveAccessibleName('Petri net: 6 place, 6 transition, 12 arc')
    })
    await expect(page.getByText('Model belum terbentuk')).toBeVisible()
    await shoot(page, 'alpha-langkah-1-event-log')
    for (const [title, name] of [
      ['Himpunan aktivitas', 'alpha-langkah-2-T_L'],
      ['Footprint matrix', 'alpha-langkah-4-footprint'],
      ['Menentukan place', 'alpha-langkah-7-P_L'],
      ['Menghubungkan place', 'alpha-langkah-8-F_L'],
      ['Diagnostik', 'alpha-langkah-10-diagnostik'],
    ]) {
      await step(page, title)
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.waitForTimeout(450)
      await shoot(page, name)
    }

    const warnings = page.getByRole('region', { name: 'Peringatan' })
    await expect(warnings.getByRole('listitem')).toHaveText([
      'Transition tanpa place input',
      'Transition tanpa place output',
      'Kemungkinan noise',
    ])
    await warnings.getByRole('button', { name: 'Transition tanpa place input' }).click()
    await expect.poll(() => onGraph(net, (cy) => cy.$('.highlighted').map((e) => e.id()))).toEqual([
      't_e',
    ])
    await page.evaluate(() => window.scrollTo(0, 0))
    await shoot(page, 'alpha-peringatan-disorot')
    await warnings.getByRole('button', { name: 'Transition tanpa place input' }).click()

    const replay = page.getByRole('region', { name: 'Simulasi token' })
    await expect(replay.getByRole('combobox', { name: 'Varian' })).toBeEnabled()
    await replay.getByRole('button', { name: 'Putar' }).click()
    await page.waitForTimeout(1800)
    await replay.getByRole('button', { name: 'Jeda' }).click()
    await expect.poll(() => hasTokens(page.getByTestId('token-overlay'))).toBe(true)
    await shoot(page, 'alpha-animasi-token-berjalan')
    await replay.getByRole('button', { name: '2×' }).click()
    await replay.getByRole('button', { name: 'Putar' }).click()
    await expect(replay.getByRole('status')).toHaveText(
      'Model Alpha tidak bisa memutar varian ini: 2 token tertinggal (fitness 0,875).',
      { timeout: 30_000 },
    )
    await shoot(page, 'alpha-animasi-token-selesai')
    await replay.getByRole('button', { name: 'Ulang' }).click()
  })

  await test.step('Heuristic Miner: slider 2% → 0% → 2%', async () => {
    // Slider lebih mudah dibaca dengan model lengkap.
    await page.getByLabel('Tampilkan model lengkap').check()
    await timed('Penemuan proses: Heuristic Miner', async () => {
      await page.getByRole('button', { name: 'Heuristic Miner' }).click()
      await expect(net).toHaveAccessibleName('Petri net: 7 place, 6 transition, 12 arc')
    })
    const frequency = page.getByLabel('Frekuensi minimal')
    await expect(frequency).toHaveValue('2')
    await expect(page.getByText('Minimal 600 kali dari 30.000 case')).toBeVisible()
    await shoot(page, 'heuristic-frekuensi-2persen')

    await timed('Slider frekuensi 2% → 0%', async () => {
      await frequency.press('Home')
      await expect(page.getByText('Minimal 0 kali dari 30.000 case')).toBeVisible()
      await expect.poll(() => onGraph(net, (cy) => cy.edges().length)).toBeGreaterThan(12)
    })
    await page.waitForTimeout(300)
    await shoot(page, 'heuristic-frekuensi-0persen')

    await timed('Slider frekuensi 0% → 2%', async () => {
      await frequency.fill('2')
      await expect(page.getByText('Minimal 600 kali dari 30.000 case')).toBeVisible()
      await expect(net).toHaveAccessibleName('Petri net: 7 place, 6 transition, 12 arc')
    })
    await shoot(page, 'heuristic-frekuensi-kembali-2persen')
  })

  await test.step('Perbandingan model', async () => {
    await timed('Halaman Perbandingan model (dua petri net + pm4py)', async () => {
      await goTo(page, 'Perbandingan model')
      await expect(page.getByTestId('petri-net')).toHaveCount(2)
      await expect(page.getByText('dihitung dengan pm4py')).toBeVisible({ timeout: 60_000 })
    })
    const evaluation = page.getByRole('region', { name: 'Perbandingan Alpha dan Heuristic' })
    await expect(evaluation).toContainText('Heuristic Miner (default) lebih layak dipakai')
    await shoot(page, 'perbandingan-model')
    const panel = page.getByRole('region', { name: 'Simulasi token kedua model' })
    await panel.getByRole('combobox', { name: 'Varian' }).selectOption({ index: 1 })
    await expect(panel.getByRole('button', { name: 'Putar' })).toBeEnabled()
    await panel.getByRole('button', { name: 'Putar' }).click()
    await page.waitForTimeout(2500)
    await panel.getByRole('button', { name: 'Jeda' }).click()
    await expect(page.getByTestId('token-overlay')).toHaveCount(2)
    await shoot(page, 'perbandingan-animasi-token')
    await panel.getByRole('button', { name: 'Ulang' }).click()
    await evaluation.scrollIntoViewIfNeeded()
    await shoot(page, 'perbandingan-tabel-pm4py')
  })

  await test.step('Analisis bisnis', async () => {
    await timed('Halaman Analisis bisnis', async () => {
      await goTo(page, 'Analisis bisnis')
      await expect(page.getByRole('region', { name: 'Ringkasan KPI' })).toBeVisible()
    })
    await page.evaluate(() => window.scrollTo(0, 0))
    await shoot(page, 'analisis-bisnis')
    await shoot(page, 'analisis-bisnis-satu-halaman', true)
  })

  await test.step('Ekspor PDF', async () => {
    await timed('Halaman Ekspor', async () => {
      await goTo(page, 'Ekspor')
      await expect(page.getByRole('heading', { name: 'Isi laporan' })).toBeVisible()
    })
    await shoot(page, 'ekspor')
    await timed('Buat PDF Heuristic Miner', async () => {
      await exportPdf(page, 'pdf-heuristic', 'petri-net=Angka di dalam kotak')
    })
    await page.getByRole('button', { name: 'Alpha Miner' }).click()
    await timed('Buat PDF Alpha Miner', async () => {
      await exportPdf(page, 'pdf-alpha', 'petri-net=Angka di dalam kotak')
    })
  })

  await test.step('Mode presentasi', async () => {
    const indicator = page.getByTestId('indikator-presentasi')
    await timed('Masuk mode presentasi', async () => {
      await page.getByRole('button', { name: 'Mode presentasi' }).click()
      await expect(indicator).toHaveText('Ekspor · Alpha Miner')
    })
    await page.keyboard.press('1')
    await expect(indicator).toHaveText('Alpha Miner · Langkah 1 dari 10')
    for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowRight')
    await expect(indicator).toHaveText('Alpha Miner · Langkah 8 dari 10')
    await page.waitForTimeout(450)
    await shoot(page, 'presentasi-alpha-langkah-8')
    await page.keyboard.press('m')
    await expect(indicator).toHaveText('Heuristic Miner · Langkah 1 dari 9')
    const replay = page.getByRole('region', { name: 'Simulasi token' })
    await expect(replay.getByRole('button', { name: 'Putar' })).toBeEnabled()
    await page.keyboard.press(' ')
    await expect(replay.getByRole('button', { name: 'Jeda' })).toBeVisible()
    await page.waitForTimeout(1500)
    await page.keyboard.press(' ')
    await shoot(page, 'presentasi-heuristic-token')
    await page.keyboard.press('?')
    await expect(page.getByRole('dialog', { name: 'Pintasan keyboard' })).toBeVisible()
    await shoot(page, 'presentasi-bantuan')
    await page.keyboard.press('Escape')
    await page.keyboard.press('2')
    await expect(indicator).toHaveText('Perbandingan model · Alpha dan Heuristic')
    await expect(page.getByText('dihitung dengan pm4py')).toBeVisible({ timeout: 30_000 })
    await shoot(page, 'presentasi-perbandingan')
    await page.keyboard.press('Escape')
    await expect(indicator).toHaveCount(0)
  })

  const start = JSON.parse(readFileSync(START_REPORT, 'utf-8')) as { seconds: number }
  const report = { startDemoDetik: start.seconds, halaman: timings, pdfTeksPt: pdfText }
  writeFileSync(`${FOLDER}/waktu.json`, JSON.stringify(report, null, 2))
  console.log(`start-demo.ps1 sampai siap: ${start.seconds} detik`)
  console.table(timings)
  console.log('Ukuran teks petri net di PDF (pt):', pdfText)
})
