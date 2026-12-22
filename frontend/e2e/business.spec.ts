import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test, type Page, goTo } from './test'

const DATASET = path.resolve('../backend/data/Insurance_claims_event_log.csv')

const card = (page: Page, name: string) => page.getByRole('region', { name, exact: true })

async function openBusinessTab(page: Page) {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(DATASET)
  await page.getByRole('button', { name: 'Lanjut ke analisis' }).click({ timeout: 60_000 })
  await goTo(page, 'Analisis bisnis')
  await expect(card(page, 'Ringkasan KPI')).toBeVisible({ timeout: 30_000 })
}

async function screenshotCard(page: Page, title: string, name: string) {
  // Mouse disingkirkan supaya tooltip tidak menutupi grafik.
  await page.mouse.move(0, 0)
  await card(page, title).screenshot({ path: `test-results/${name}.png` })
}

/** Error JavaScript dan pesan console selama test. */
function watchProblems(page: Page): string[] {
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type())) problems.push(message.text())
  })
  return problems
}

test('analisis bisnis pada dataset asli', async ({ page }) => {
  const problems = watchProblems(page)
  await openBusinessTab(page)

  const kpi = card(page, 'Ringkasan KPI')
  await expect(kpi).toContainText('Artinya bagi bisnis:')
  await expect(kpi).toContainText('30.000')
  await expect(kpi).toContainText('35,0 hari')
  await expect(kpi).toContainText('97,55%')
  await expect(kpi).toContainText('Total claim_amount')
  await screenshotCard(page, 'Ringkasan KPI', '20-kpi')

  const variants = card(page, 'Analisis varian')
  const sequence = variants.getByRole('list', { name: 'Urutan aktivitas' })
  await expect(variants.locator('.recharts-bar-rectangle')).toHaveCount(10)
  await variants.getByRole('button', { name: 'Varian 2', exact: true }).click()
  await expect(sequence.getByRole('listitem')).toHaveText([
    'First Notification of Loss (FNOL)',
    /Claim Decision$/,
    /Assign Claim$/,
    /Set Reserve$/,
    /Payment Sent$/,
    /Close Claim$/,
  ])
  await screenshotCard(page, 'Analisis varian', '21-varian')
  // Klik batang grafik memilih varian yang sama seperti klik di tabel.
  await variants.locator('.recharts-bar-rectangle').nth(1).click()
  await expect(variants.getByText('Urutan aktivitas varian 3')).toBeVisible()
  await variants.getByLabel(/Sertakan varian 1/).check()
  await screenshotCard(page, 'Analisis varian', '21-varian-utama')

  const waiting = card(page, 'Waktu tunggu dan bottleneck')
  await expect(waiting.getByRole('list', { name: 'Bottleneck' }).getByRole('listitem')).toHaveText([
    /Dari First Notification of Loss \(FNOL\) ke Assign Claim butuh median 15,0 hari, terlama/,
  ])
  const graph = page.getByTestId('process-graph')
  const edges = () =>
    graph.evaluate((element) =>
      (element as any)._cyreg.cy.edges().map((edge: any) => ({
        label: edge.data('label'),
        color: edge.data('color'),
        bottleneck: edge.hasClass('bottleneck'),
        hidden: edge.hasClass('label-hidden'),
      })),
    )
  const main = await edges()
  expect(main).toHaveLength(5)
  expect(main.filter((edge: any) => edge.hidden)).toEqual([])
  expect(main.filter((edge: any) => edge.bottleneck)).toEqual([
    { label: '15,0 hari', color: 'rgb(185, 28, 28)', bottleneck: true, hidden: false },
  ])
  await screenshotCard(page, 'Waktu tunggu dan bottleneck', '22-waktu-tunggu')
  await waiting.getByLabel(/transisi yang jarang/).check()
  await expect.poll(async () => (await edges()).length).toBe(20)
  const table = waiting.getByRole('table', { name: 'Waktu tunggu per transisi' })
  await table.getByRole('button', { name: 'Jumlah' }).click()
  await expect(table.getByRole('row').nth(1)).toContainText('29.807')
  await table.getByRole('button', { name: 'Jumlah' }).click()
  await expect(table.getByRole('row').nth(1)).toContainText('(jarang)')
  await screenshotCard(page, 'Waktu tunggu dan bottleneck', '22-waktu-tunggu-semua')

  const segments = card(page, 'Segmentasi')
  await expect(segments.getByRole('table', { name: 'Segmentasi user_type' })).toContainText('RPA')
  // user_type harus berada di atas kolom lain.
  await expect(segments.getByRole('table').first()).toHaveAccessibleName('Segmentasi user_type')
  const skipped = segments.getByRole('list', { name: 'Kolom yang tidak dibandingkan' })
  await expect(skipped).toContainText('agent_name punya 25.862 nilai berbeda untuk 30.000 case')
  await expect(segments.getByRole('button', { name: 'agent_name' })).toHaveCount(0)
  await screenshotCard(page, 'Segmentasi', '23-segmentasi')
  await segments.getByRole('button', { name: 'car_year' }).click()
  await expect(segments.getByRole('table', { name: 'Segmentasi car_year' })).toContainText('2022')
  await segments.getByLabel('Grafik').nth(1).selectOption('Mengikuti varian utama')
  await screenshotCard(page, 'Segmentasi', '23-segmentasi-car-year')

  const trend = card(page, 'Tren bulanan')
  await expect(trend.locator('.recharts-line-curve')).toHaveCount(2)
  await screenshotCard(page, 'Tren bulanan', '24-tren')

  const deviations = card(page, 'Kasus menyimpang berisiko')
  const kinds = deviations.getByRole('table', { name: 'Jenis penyimpangan' })
  await expect(kinds.getByRole('row').nth(1)).toContainText('Klaim ditutup sebelum pembayaran')
  await expect(kinds.getByRole('row').nth(2)).toContainText('Pembayaran sebelum keputusan klaim')
  const count = deviations.getByRole('status')
  await expect(count).toHaveText('1–10 dari 735 case')
  await screenshotCard(page, 'Kasus menyimpang berisiko', '25-penyimpangan')
  await deviations.getByRole('button', { name: 'Berikutnya' }).click()
  await expect(count).toHaveText('11–20 dari 735 case')
  await kinds.getByRole('button', { name: /Pembayaran sebelum keputusan klaim/ }).click()
  await expect(count).toHaveText('1–8 dari 8 case')
  await deviations.getByLabel('Cari').fill('rpa')
  await expect(count).toHaveText(/dari [1-7] case/)
  await deviations.getByLabel('Cari').fill('')
  await expect(count).toHaveText('1–8 dari 8 case')
  const download = page.waitForEvent('download')
  await deviations.getByRole('button', { name: 'Unduh CSV' }).click()
  const csv = await download
  expect(csv.suggestedFilename()).toBe('case-menyimpang.csv')
  await csv.saveAs('test-results/25-case-menyimpang.csv')
  const lines = readFileSync('test-results/25-case-menyimpang.csv', 'utf-8').trim().split('\r\n')
  expect(lines).toHaveLength(9)
  expect(lines[0]).toContain('case_id,penyimpangan,varian,durasi_jam,claim_amount')
  await screenshotCard(page, 'Kasus menyimpang berisiko', '25-penyimpangan-terfilter')

  expect(problems).toEqual([])
})

const comparison = 'Perbandingan Alpha dan Heuristic'

test('perbandingan model memakai parameter di slider', async ({ page }) => {
  const problems = watchProblems(page)
  await openBusinessTab(page)
  await goTo(page, 'Perbandingan model')
  const evaluation = card(page, comparison)
  const rows = evaluation.getByRole('table').getByRole('row')
  await expect(evaluation).toContainText('dihitung dengan pm4py', { timeout: 40_000 })
  await expect(rows.nth(1)).toHaveText(/Alpha Miner0,8750,00%0,811✗ Tidak/)
  await expect(rows.nth(2)).toHaveText(/default\)0,99697,55%1,000✓ Ya/)
  await expect(rows.nth(3)).toContainText('Slider masih di nilai default.')
  await expect(evaluation).toContainText('Heuristic Miner (default) lebih layak dipakai')

  await goTo(page, 'Penemuan proses')
  await page.getByRole('button', { name: 'Heuristic Miner' }).click()
  await page.getByLabel('Frekuensi minimal').press('Home')
  await goTo(page, 'Perbandingan model')
  await expect(evaluation).toContainText('Parameter di slider: Frekuensi minimal 0,0%')
  await expect(rows.nth(3)).toHaveText(/slider\)0,99897,55%1,000✗ Tidak/)
  await screenshotCard(page, comparison, '26-perbandingan-model')
  expect(problems).toEqual([])
})

test('filter dataset, header, dan PDF dengan analisis bisnis', async ({ page }) => {
  await openBusinessTab(page)
  const header = page.getByRole('banner')
  const summary = page.getByLabel('Ringkasan dataset')

  // Top bar selalu satu baris; di layar yang lebih sempit tombolnya hanya ikon.
  for (const [width, height] of [[1280, 720], [1440, 900], [1600, 900]]) {
    await page.setViewportSize({ width, height })
    expect((await header.boundingBox())!.height).toBeLessThan(70)
    const button = header.getByRole('button', { name: 'Ekspor PDF' })
    await expect(button).toHaveAttribute('title', 'Ekspor PDF')
    await expect(button.getByText('Ekspor PDF')).toBeVisible({ visible: width > 1535 })
    await expect(page.getByRole('button', { name: 'Ganti dataset' })).toBeVisible()
    await page.screenshot({ path: `test-results/27-header-${width}.png` })
  }

  await page.setViewportSize({ width: 1280, height: 720 })

  // Filter tanpa hasil: pesan jelas, dataset tidak berubah
  const dialog = page.getByRole('dialog', { name: 'Filter dataset' })
  await header.getByRole('button', { name: 'Filter' }).click()
  await expect(dialog.getByRole('button', { name: 'Terapkan filter' })).toBeDisabled()
  await dialog.getByLabel(/^Chevrolet/).check()
  await dialog.getByLabel(/^Civic/).check()
  await dialog.getByRole('button', { name: 'Terapkan filter' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Tidak ada case yang cocok')
  await expect(dialog.getByRole('alert')).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: 'test-results/28-filter-kosong.png' })

  await dialog.getByLabel(/^Chevrolet/).uncheck()
  await dialog.getByLabel(/^Civic/).uncheck()
  await dialog.getByLabel('Dari').fill('2021-01-01')
  await dialog.getByLabel('Sampai').fill('2021-12-31')
  await dialog.getByLabel(/^RPA/).check()
  await dialog.getByRole('button', { name: 'Terapkan filter' }).click()
  await expect(dialog).toBeHidden()
  await expect(header).toContainText(
    'Filter aktif: case dimulai 1 Januari 2021 – 31 Desember 2021; user_type: RPA',
  )
  await expect(summary).not.toContainText('30.000 case')
  // Tab tidak berpindah, dan analisisnya dihitung ulang untuk subset itu.
  await expect(card(page, 'Ringkasan KPI')).not.toContainText('30.000')
  await expect(card(page, 'Segmentasi')).toContainText('user_type hanya punya satu nilai')
  await goTo(page, 'Perbandingan model')
  await expect(card(page, comparison)).toContainText('dihitung dengan pm4py', { timeout: 40_000 })
  await goTo(page, 'Analisis bisnis')
  await expect(card(page, 'Ringkasan KPI')).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: 'test-results/28-filter-aktif.png' })

  // Dialog mengingat filter yang sedang dipakai
  await header.getByRole('button', { name: 'Filter', exact: true }).click()
  await expect(dialog.getByLabel(/^RPA/)).toBeChecked()
  await dialog.getByRole('button', { name: 'Batal' }).click()

  // PDF dari subset, dengan bagian bisnis tercentang karena dibuka dari tab ini
  await header.getByRole('button', { name: 'Ekspor PDF' }).click()
  const exporting = page.getByRole('dialog', { name: 'Ekspor PDF' })
  await expect(exporting.getByLabel('Sertakan ringkasan analisis bisnis')).toBeChecked()
  await page.screenshot({ path: 'test-results/29-dialog-ekspor.png' })
  const download = page.waitForEvent('download')
  await exporting.getByRole('button', { name: 'Buat PDF' }).click()
  await (await download).saveAs('test-results/29-terfilter.pdf')

  // Refresh mempertahankan filter; menghapusnya mengembalikan dataset asli
  await page.reload()
  await expect(header).toContainText('Filter aktif:')
  await header.getByRole('button', { name: 'Hapus filter' }).click()
  await expect(summary).toContainText('30.000 case')
  await expect(header).not.toContainText('Filter aktif')

  // PDF lengkap dataset asli
  await header.getByRole('button', { name: 'Ekspor PDF' }).click()
  await exporting.getByLabel('Sertakan ringkasan analisis bisnis').check()
  const full = page.waitForEvent('download')
  await exporting.getByRole('button', { name: 'Buat PDF' }).click()
  await (await full).saveAs('test-results/29-dengan-bisnis.pdf')
  execFileSync(path.resolve('../backend/.venv/Scripts/python'), [
    'e2e/render_pdf_pages.py',
    'test-results/29-dengan-bisnis.pdf',
    'test-results/29-dengan-bisnis',
    'bisnis=Ringkasan analisis bisnis',
    'penyimpangan=Kasus menyimpang berisiko',
  ])
})
