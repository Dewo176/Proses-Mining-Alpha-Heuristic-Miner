/**
 * Screenshot untuk meninjau desain, per tahap desain ulang:
 *   DESAIN_TAHAP=1-fondasi npx playwright test design
 * Tanpa variabel itu, hasilnya masuk ke test-results/desain/akhir/.
 */
import { expect, test, type Page } from './test'

const STAGE = process.env.DESAIN_TAHAP ?? 'akhir'
const SIZES = [
  [1280, 720],
  [1440, 900],
] as const

async function shoot(page: Page, name: string, prepare?: () => Promise<void>) {
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height })
    await prepare?.()
    // Mouse disingkirkan supaya tidak ada tooltip atau hover yang tertangkap.
    await page.mouse.move(0, 0)
    await page.waitForTimeout(250)
    await page.screenshot({ path: `test-results/desain/${STAGE}/${name}-${width}x${height}.png` })
  }
}

async function openSample(page: Page, title: string) {
  await page.getByRole('button', { name: 'Muat dataset contoh' }).click()
  await page.getByRole('button', { name: title }).click()
}

async function openInsurance(page: Page) {
  await page.goto('/')
  await openSample(page, 'Klaim asuransi')
  await page.getByRole('button', { name: 'Lanjut ke analisis' }).click({ timeout: 60_000 })
  await expect(page.getByTestId('petri-net')).toBeVisible()
}

for (const theme of ['terang', 'gelap'] as const) {
  test(`screenshot desain, tema ${theme}`, async ({ page }) => {
    const prefix = theme === 'gelap' ? 'gelap-' : ''
    if (theme === 'gelap') await page.addInitScript(() => localStorage.setItem('tema', 'dark'))

    await page.goto('/')
    await shoot(page, `${prefix}01-halaman-awal`)

    // Upload ditahan sebentar supaya tampilan prosesnya bisa difoto.
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    await page.route('**/api/samples/heuristic_cabang', async (route) => {
      await held
      await route.continue()
    })
    await openSample(page, 'Bengkel (XOR, AND, loop)')
    await expect(page.getByText('Memproses event log...')).toBeVisible()
    await shoot(page, `${prefix}02-upload-proses`)
    release()
    await expect(page.getByRole('button', { name: 'Lanjut ke analisis' })).toBeVisible()
    await shoot(page, `${prefix}03-upload-selesai`)

    await openInsurance(page)
    await shoot(page, `${prefix}04-petri-net-alpha`)
    await page.getByRole('button', { name: 'Heuristic Miner' }).click()
    await expect(page.getByTestId('petri-net')).toHaveAccessibleName(/7 place/)
    await shoot(page, `${prefix}05-petri-net-heuristic`)
    await page.getByRole('button', { name: 'Seleksi arc' }).click()
    await shoot(page, `${prefix}06-langkah-perhitungan`)

    await page.getByRole('tab', { name: 'Analisis bisnis' }).click()
    await expect(page.getByRole('region', { name: 'Ringkasan KPI' })).toBeVisible()
    await expect(page.getByText('dihitung dengan pm4py')).toBeVisible({ timeout: 40_000 })
    await shoot(page, `${prefix}07-analisis-bisnis`, () => page.evaluate(() => window.scrollTo(0, 0)))
  })
}
