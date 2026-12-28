/** Kartu rumus: rumus per bagian, cara membacanya, dan contoh dari dataset asuransi. */
import { expect, test, type Page } from './test'

const FOLDER = 'test-results/desain/11-kartu-rumus'

async function openInsurance(page: Page) {
  await page.addInitScript(() => localStorage.setItem('model-lengkap', '1'))
  await page.goto('/')
  await page.getByRole('button', { name: 'Klaim asuransi' }).click()
  await page.getByRole('button', { name: 'Lanjut ke analisis' }).click({ timeout: 60_000 })
  await expect(page.getByTestId('petri-net')).toBeVisible()
}

async function openStep(page: Page, title: string) {
  await page.getByRole('navigation', { name: 'Daftar langkah' }).getByRole('button', { name: title }).click()
}

/** Foto kartu rumus beserta judul dan penjelasan langkahnya. */
async function shootCard(page: Page, name: string) {
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 10_000 })
  await page.mouse.move(0, 0)
  const step = page.locator('article').filter({ has: page.getByTestId('kartu-rumus') })
  await step.scrollIntoViewIfNeeded()
  await step.screenshot({ path: `${FOLDER}/${name}.png` })
}

for (const theme of ['terang', 'gelap'] as const) {
  test(`kartu rumus Alpha dan Heuristic, tema ${theme}`, async ({ page }) => {
    const prefix = theme === 'gelap' ? 'gelap-' : ''
    if (theme === 'gelap') await page.addInitScript(() => localStorage.setItem('tema', 'dark'))
    // Di bawah 700 px petri net tidak menempel di atas, jadi tidak menutupi kartu.
    await page.setViewportSize({ width: 1440, height: 680 })
    await openInsurance(page)

    await openStep(page, 'Himpunan aktivitas: T_L, T_I, dan T_O')
    const card = page.getByTestId('kartu-rumus')
    await expect(card.getByTestId('rumus')).toHaveText([
      'TL = { t | ∃σ ∈ L : t ∈ σ }',
      'TI = { t | ∃σ ∈ L : t = first(σ) }',
      'TO = { t | ∃σ ∈ L : t = last(σ) }',
    ])
    await expect(card.getByTestId('rumus').nth(1).locator('sub')).toHaveText('I')
    await expect(card).toContainText(
      'Di data ini: semua 30.000 case dimulai dengan a (First Notification of Loss (FNOL)), jadi TI = { a }',
    )
    await expect(card).toContainText('∃= ada setidaknya satu') // dt dan dd, dipisah oleh gap
    // Kotak rumus gelap yang lama tidak dipakai lagi.
    await expect(page.locator('article pre')).toHaveCount(0)
    await shootCard(page, `${prefix}alpha-himpunan-aktivitas`)

    await openStep(page, 'Footprint matrix')
    await expect(card).toContainText('kemungkinan besar ini noise')
    await shootCard(page, `${prefix}alpha-footprint`)

    await page.getByRole('button', { name: 'Heuristic Miner' }).click()
    await expect(page.getByTestId('petri-net')).toHaveAccessibleName(/7 place/)
    await openStep(page, 'Matriks dependency')
    await expect(card).toContainText(
      'a⇒b = (29.807 − 0) / (29.807 + 0 + 1) = 29.807 / 29.808 ≈ 0,99997 ≈ 1,000',
    )
    await shootCard(page, `${prefix}heuristic-dependency`)

    // Langkah yang sebelumnya tanpa rumus.
    await openStep(page, 'Seleksi arc')
    await expect(card.getByTestId('rumus')).toHaveCount(4)
    await expect(card).toContainText('b → d: 371 kali < 600')
    await shootCard(page, `${prefix}heuristic-seleksi-arc`)
    await openStep(page, 'Dependency graph')
    await expect(card).toContainText('Akhir = { f }')
    await shootCard(page, `${prefix}heuristic-dependency-graph`)
  })
}

test('kartu rumus di mode presentasi', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openInsurance(page)
  await openStep(page, 'Himpunan aktivitas: T_L, T_I, dan T_O')
  await page.keyboard.press('p')
  await expect(page.getByTestId('indikator-presentasi')).toBeVisible()
  const card = page.getByTestId('kartu-rumus')
  await expect(card).toBeVisible()
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 10_000 })
  // Panel langkah digulir sampai kartu rumus terlihat.
  await card.evaluate((element) => element.scrollIntoView({ block: 'start' }))
  await page.mouse.move(0, 0)
  await page.screenshot({ path: `${FOLDER}/presentasi-1280x720.png` })
})
