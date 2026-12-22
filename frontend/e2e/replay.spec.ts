/** Simulasi token: animasi token-based replay varian utama di dataset asuransi. */
import { expect, test, type Locator, type Page } from './test'

const SIZES = [
  [1280, 720],
  [1440, 900],
] as const

async function openInsurance(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Klaim asuransi' }).click()
  await page.getByRole('button', { name: 'Lanjut ke analisis' }).click({ timeout: 60_000 })
  await expect(page.getByTestId('petri-net')).toBeVisible()
}

async function shoot(page: Page, name: string) {
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 10_000 })
  await page.mouse.move(0, 0)
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(300)
    await page.screenshot({ path: `test-results/desain/7-simulasi-token/${name}-${width}x${height}.png` })
  }
}

/** Ada token yang tergambar di kanvas overlay. */
async function hasTokens(overlay: Locator): Promise<boolean> {
  return overlay.evaluate((canvas: HTMLCanvasElement) => {
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
    for (let i = 3; i < data.length; i += 4) if (data[i] > 0) return true
    return false
  })
}

async function runMainVariant(page: Page, method: 'alpha' | 'heuristic', conclusion: string) {
  const panel = page.getByRole('region', { name: 'Simulasi token' })
  const variant = panel.getByRole('combobox', { name: 'Varian' })
  await expect(variant).toBeEnabled()
  await expect(variant.locator('option:checked')).toHaveText(
    'Varian 1 · 97,55% · a → b → c → d → e → f',
  )
  await expect(panel).toContainText('Tekan Putar untuk mulai')

  // Awal: token pertama muncul di place awal.
  await panel.getByRole('button', { name: 'Langkah maju' }).click()
  await expect(panel).toContainText('Kejadian 1 dari 8')
  const overlay = page.getByTestId('token-overlay')
  await expect(overlay).toBeVisible()
  await expect.poll(() => hasTokens(overlay)).toBe(true)
  await shoot(page, `${method}-awal`)

  // Tengah: animasi dijeda saat token sedang berjalan.
  for (let i = 0; i < 3; i++) await panel.getByRole('button', { name: 'Langkah maju' }).click()
  await expect(panel).toContainText('Kejadian 4 dari 8')
  await panel.getByRole('button', { name: 'Putar' }).click()
  await page.waitForTimeout(500)
  await panel.getByRole('button', { name: 'Jeda' }).click()
  await expect(panel.getByRole('status')).toHaveCount(0)
  await shoot(page, `${method}-tengah`)

  // Akhir: kesimpulan dan fitness sama dengan backend.
  await panel.getByRole('button', { name: '2×' }).click()
  await expect(panel.getByRole('button', { name: '2×' })).toHaveAttribute('aria-pressed', 'true')
  await panel.getByRole('button', { name: 'Putar' }).click()
  await expect(panel.getByRole('status')).toHaveText(conclusion, { timeout: 20_000 })
  await expect(panel.getByRole('button', { name: 'Putar' })).toBeVisible()
  await shoot(page, `${method}-akhir`)

  // Ulang mengembalikan ke awal, dan overlay hilang.
  await panel.getByRole('button', { name: 'Ulang' }).click()
  await expect(panel).toContainText('Tekan Putar untuk mulai')
  await expect(overlay).toHaveCount(0)
}

test('simulasi token varian utama: Alpha dan Heuristic', async ({ page }) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openInsurance(page)

  await runMainVariant(
    page,
    'alpha',
    'Model Alpha tidak bisa memutar varian ini: 2 token tertinggal (fitness 0,875).',
  )
  const panel = page.getByRole('region', { name: 'Simulasi token' })
  await panel.getByRole('button', { name: 'Putar' }).click()
  await expect(panel.getByTestId('replay-fitness')).toHaveText('0,875', { timeout: 30_000 })
  await expect(panel.getByTestId('counter-remaining')).toHaveText('r2')
  await panel.getByRole('button', { name: 'Ulang' }).click()

  await page.getByRole('button', { name: 'Heuristic Miner' }).click()
  await expect(page.getByTestId('petri-net')).toHaveAccessibleName(/7 place/)
  await runMainVariant(
    page,
    'heuristic',
    'Varian ini cocok penuh dengan model Heuristic: setiap aktivitas bisa dijalankan tanpa ' +
      'token dipaksa, dan tidak ada token tertinggal (fitness 1,000).',
  )

  // Sorotan langkah perhitungan dimatikan selama simulasi.
  await page.getByRole('button', { name: 'Seleksi arc' }).click()
  await expect(panel).not.toContainText('Sorotan langkah perhitungan dimatikan')
  await panel.getByRole('button', { name: 'Langkah maju' }).click()
  await expect(panel).toContainText('Sorotan langkah perhitungan dimatikan selama simulasi')
  await panel.getByRole('button', { name: 'Ulang' }).click()
  await expect(panel).not.toContainText('Sorotan langkah perhitungan dimatikan')
})

test('varian noise di Heuristic menunjukkan token dipaksa', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openInsurance(page)
  await page.getByRole('button', { name: 'Heuristic Miner' }).click()
  await expect(page.getByTestId('petri-net')).toHaveAccessibleName(/7 place/)
  const panel = page.getByRole('region', { name: 'Simulasi token' })
  const variant = panel.getByRole('combobox', { name: 'Varian' })
  await expect(variant).toBeEnabled()
  await variant.selectOption({ index: 1 })
  await expect(variant.locator('option:checked')).toHaveText(/^Varian 2 · /)
  await panel.getByRole('button', { name: '2×' }).click()
  await panel.getByRole('button', { name: 'Putar' }).click()
  await expect(panel.getByRole('status')).toHaveText(
    'Model Heuristic tidak bisa memutar varian ini: 1 token dipaksa dan 1 token tertinggal ' +
      '(fitness 0,857).',
    { timeout: 20_000 },
  )
  // Token yang dipaksa juga ikut dihitung di penghitung m.
  await expect(panel.getByRole('group', { name: 'Kecepatan' })).toBeVisible()
  await expect(panel.getByTestId('counter-missing')).toHaveText('m1')
  await expect(panel.getByTestId('counter-remaining')).toHaveText('r1')
})
