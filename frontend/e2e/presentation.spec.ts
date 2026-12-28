/** Mode presentasi dan halaman Perbandingan model, pada dataset asuransi. */
import type { Core } from 'cytoscape'
import { expect, goTo, test, type Locator, type Page } from './test'

const FOLDER = 'test-results/desain/9-presentasi-perbandingan'
const SIZES = [
  [1440, 900],
  [1280, 720],
] as const

async function openInsurance(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Klaim asuransi' }).click()
  await page.getByRole('button', { name: 'Lanjut ke analisis' }).click({ timeout: 60_000 })
  await expect(page.getByTestId('petri-net')).toBeVisible()
}

async function shoot(page: Page, name: string, sizes: readonly (readonly [number, number])[] = SIZES) {
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 10_000 })
  await page.mouse.move(0, 0)
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(300)
    await page.screenshot({ path: `${FOLDER}/${name}-${width}x${height}.png` })
  }
  await page.setViewportSize({ width: 1440, height: 900 })
}

function onGraph<T>(net: Locator, read: (cy: Core) => T): Promise<T> {
  return net.evaluate(
    (element, source) => new Function('cy', `return (${source})(cy)`)((element as any)._cyreg.cy),
    read.toString(),
  )
}

const fitsInCanvas = (net: Locator) =>
  onGraph(net, (cy) => {
    const box = cy.elements().renderedBoundingBox()
    return box.x1 >= 0 && box.y1 >= 0 && box.x2 <= cy.width() && box.y2 <= cy.height()
  })

/** Ada token yang tergambar di kanvas overlay. */
async function hasTokens(overlay: Locator): Promise<boolean> {
  return overlay.evaluate((canvas: HTMLCanvasElement) => {
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
    for (let i = 3; i < data.length; i += 4) if (data[i] > 0) return true
    return false
  })
}

const rootFontSize = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.documentElement).fontSize)

test('mode presentasi: tata letak, pintasan keyboard, dan bantuan', async ({ page }) => {
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openInsurance(page)
  const sidebar = page.getByRole('navigation', { name: 'Navigasi utama' })
  const indicator = page.getByTestId('indikator-presentasi')

  // Masuk lewat ikon di top bar.
  await page.getByRole('button', { name: 'Mode presentasi' }).click()
  await expect(indicator).toHaveText('Alpha Miner · Langkah 1 dari 10')
  await expect(sidebar).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Ekspor PDF' })).toHaveCount(0)
  expect(await rootFontSize(page)).toBe('20px')

  // ← → pindah langkah; petri net tumbuh mengikuti.
  await page.keyboard.press('ArrowRight')
  await expect(indicator).toHaveText('Alpha Miner · Langkah 2 dari 10')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await expect(indicator).toHaveText('Alpha Miner · Langkah 1 dari 10')
  for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowRight')
  await expect(indicator).toHaveText('Alpha Miner · Langkah 8 dari 10')
  await expect(page.getByRole('heading', { name: '8. Menghubungkan place' })).toBeVisible()

  // Petri net mendapat bagian terbesar layar; langkah di panel bawah.
  const net = page.getByTestId('petri-net')
  const netBox = (await net.boundingBox())!
  expect(netBox.height).toBeGreaterThan(900 * 0.5)
  expect(netBox.width).toBeGreaterThan(1440 * 0.65)
  const steps = page.getByRole('region', { name: 'Langkah perhitungan' })
  expect((await steps.boundingBox())!.y).toBeGreaterThan(netBox.y + netBox.height)
  // Presentasi selalu satu langkah per layar.
  await expect(page.getByRole('button', { name: 'Tampilkan semua langkah' })).toHaveCount(0)
  await page.waitForTimeout(500)
  await shoot(page, 'presentasi-alpha-langkah-8')

  // F: pas layar setelah diperbesar.
  await page.getByRole('button', { name: 'Perbesar' }).click()
  await page.getByRole('button', { name: 'Perbesar' }).click()
  await page.mouse.move(0, 0)
  expect(await fitsInCanvas(net)).toBe(false)
  await page.keyboard.press('f')
  await expect.poll(() => fitsInCanvas(net)).toBe(true)

  // Spasi: putar lalu jeda simulasi token.
  const replay = page.getByRole('region', { name: 'Simulasi token' })
  await expect(replay.getByRole('combobox', { name: 'Varian' })).toBeEnabled()
  await page.keyboard.press(' ')
  await expect(replay.getByRole('button', { name: 'Jeda' })).toBeVisible()
  await page.waitForTimeout(1200)
  await page.keyboard.press(' ')
  await expect(replay.getByRole('button', { name: 'Putar' })).toBeVisible()
  await expect(replay).toContainText('Kejadian')
  await shoot(page, 'presentasi-simulasi-token', [[1440, 900]])
  await replay.getByRole('button', { name: 'Ulang' }).click()

  // M: ganti metode, mulai dari langkah 1.
  await page.keyboard.press('m')
  await expect(indicator).toHaveText('Heuristic Miner · Langkah 1 dari 9')
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight')
  await expect(indicator).toHaveText('Heuristic Miner · Langkah 5 dari 9')
  await page.waitForTimeout(500)
  await shoot(page, 'presentasi-heuristic-seleksi-arc')

  // ?: overlay bantuan; Esc menutup overlay saja.
  await page.keyboard.press('?')
  const help = page.getByRole('dialog', { name: 'Pintasan keyboard' })
  await expect(help).toBeVisible()
  await expect(help).toContainText('Ganti metode (Alpha ↔ Heuristic)')
  await shoot(page, 'bantuan-pintasan')
  await page.keyboard.press('Escape')
  await expect(help).toHaveCount(0)
  await expect(indicator).toBeVisible()
  // Tombol ? di pojok juga membukanya.
  await page.getByRole('button', { name: 'Pintasan keyboard' }).click()
  await expect(help).toBeVisible()
  await page.keyboard.press('?')
  await expect(help).toHaveCount(0)

  // 1–4: pindah halaman.
  await page.keyboard.press('2')
  await expect(indicator).toHaveText('Perbandingan model · Alpha dan Heuristic')
  await expect(page.getByTestId('petri-net')).toHaveCount(2)
  await expect(page.getByText('dihitung dengan pm4py')).toBeVisible({ timeout: 40_000 })
  await shoot(page, 'presentasi-perbandingan')
  await page.keyboard.press('3')
  await expect(indicator).toHaveText('Analisis bisnis')
  await expect(page.getByRole('region', { name: 'Ringkasan KPI' })).toBeVisible()
  await shoot(page, 'presentasi-analisis-bisnis', [[1440, 900]])

  // Pintasan mati saat mengetik di kolom isian.
  const search = page.getByRole('searchbox').first()
  await search.click()
  await page.keyboard.type('2p')
  await expect(search).toHaveValue('2p')
  await expect(indicator).toHaveText('Analisis bisnis')
  await search.fill('')
  await search.blur()

  await page.keyboard.press('4')
  await expect(indicator).toHaveText('Ekspor · Heuristic Miner')
  // Kembali ke Penemuan proses di langkah yang sama.
  await page.keyboard.press('1')
  await expect(indicator).toHaveText('Heuristic Miner · Langkah 5 dari 9')

  // Esc keluar; P masuk dan keluar lagi.
  await page.keyboard.press('Escape')
  await expect(indicator).toHaveCount(0)
  await expect(sidebar).toBeVisible()
  expect(await rootFontSize(page)).toBe('16px')
  // Di luar mode presentasi, pintasan lain tidak aktif.
  await page.keyboard.press('2')
  await expect(page.getByRole('heading', { name: 'Penemuan proses' })).toBeVisible()
  await page.keyboard.press('p')
  await expect(indicator).toBeVisible()
  await page.keyboard.press('P')
  await expect(indicator).toHaveCount(0)
})

test('perbandingan model: petri net berdampingan, zoom sinkron, token bersamaan', async ({
  page,
}) => {
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openInsurance(page)
  await goTo(page, 'Perbandingan model')

  const alpha = page.getByRole('region', { name: 'Model Alpha Miner' })
  const heuristic = page.getByRole('region', { name: 'Model Heuristic Miner' })
  await expect(alpha.getByTestId('petri-net')).toHaveAccessibleName(/6 place, 6 transition/)
  await expect(heuristic.getByTestId('petri-net')).toHaveAccessibleName(/7 place, 6 transition/)
  await expect(heuristic).toContainText('parameter di slider: semua default')
  // Berdampingan.
  const [a, h] = [(await alpha.boundingBox())!, (await heuristic.boundingBox())!]
  expect(Math.abs(a.y - h.y)).toBeLessThan(2)
  expect(h.x).toBeGreaterThan(a.x + a.width)

  // Zoom tersinkron: skala sama di kedua petri net.
  const zooms = async () =>
    Promise.all([alpha, heuristic].map((side) => onGraph(side.getByTestId('petri-net'), (cy) => cy.zoom())))
  await expect.poll(async () => new Set(await zooms()).size).toBe(1)
  const [before] = await zooms()
  const controls = page.getByRole('group', { name: 'Zoom kedua petri net' })
  await controls.getByRole('button', { name: 'Perbesar' }).click()
  const [z1, z2] = await zooms()
  expect(z1).toBeCloseTo(before * 1.25, 5)
  expect(z2).toBeCloseTo(z1, 5)
  await controls.getByRole('button', { name: 'Pas layar' }).click()
  const fitted = await zooms()
  expect(fitted[0]).toBeCloseTo(before, 5)
  expect(fitted[1]).toBeCloseTo(before, 5)
  for (const side of [alpha, heuristic]) expect(await fitsInCanvas(side.getByTestId('petri-net'))).toBe(true)

  // Tabel metrik pm4py: nilai terbaik disorot, plus kesimpulan.
  const evaluation = page.getByRole('region', { name: 'Perbandingan Alpha dan Heuristic' })
  await expect(evaluation).toContainText('dihitung dengan pm4py', { timeout: 40_000 })
  await expect(evaluation).toContainText('Heuristic Miner (default) lebih layak dipakai')
  const rows = evaluation.getByRole('table').getByRole('row')
  await expect(rows.nth(1).locator('[data-best]')).toHaveCount(0)
  // Heuristic default dan slider seri: fitness, case cocok penuh, precision, sound.
  await expect(rows.nth(2).locator('[data-best]')).toHaveCount(4)
  await expect(rows.nth(3).locator('[data-best]')).toHaveCount(4)
  await shoot(page, 'perbandingan-awal')

  // Simulasi token Varian 2 di kedua model sekaligus.
  const panel = page.getByRole('region', { name: 'Simulasi token kedua model' })
  const variant = panel.getByRole('combobox', { name: 'Varian' })
  await expect(variant).toBeEnabled()
  await variant.selectOption({ index: 1 })
  await expect(variant.locator('option:checked')).toHaveText(/^Varian 2 · /)
  await expect(panel.getByRole('button', { name: 'Putar' })).toBeEnabled()
  await panel.getByRole('button', { name: 'Putar' }).click()
  await page.waitForTimeout(2500)
  await panel.getByRole('button', { name: 'Jeda' }).click()
  const overlays = page.getByTestId('token-overlay')
  await expect(overlays).toHaveCount(2)
  for (const overlay of await overlays.all()) await expect.poll(() => hasTokens(overlay)).toBe(true)
  await expect(alpha).toContainText('Kejadian')
  await expect(heuristic).toContainText('Kejadian')
  await page.evaluate(() => window.scrollTo(0, 0))
  await shoot(page, 'perbandingan-animasi-berjalan')

  // Sampai selesai: masing-masing dengan penghitung dan kesimpulannya.
  await panel.getByRole('button', { name: '2×' }).click()
  await panel.getByRole('button', { name: 'Putar' }).click()
  await expect(heuristic.getByRole('status')).toHaveText(
    'Model Heuristic tidak bisa memutar varian ini: 1 token dipaksa dan 1 token tertinggal ' +
      '(fitness 0,857).',
    { timeout: 30_000 },
  )
  await expect(alpha.getByRole('status')).toContainText('Model Alpha tidak bisa memutar varian ini', {
    timeout: 30_000,
  })
  await expect(heuristic.getByTestId('counter-missing')).toHaveText('m1')
  await expect(heuristic.getByTestId('counter-remaining')).toHaveText('r1')
  await expect(alpha.getByTestId('counter-remaining')).not.toHaveText('r0')
  await page.evaluate(() => window.scrollTo(0, 0))
  await shoot(page, 'perbandingan-animasi-selesai')

  // Ulang mengembalikan keduanya ke awal.
  await panel.getByRole('button', { name: 'Ulang' }).click()
  await expect(overlays).toHaveCount(0)
  await expect(heuristic.getByTestId('counter-produced')).toHaveText('p0')
})
