import { expect, test, type Page } from '@playwright/test'
import type { Core, NodeSingular } from 'cytoscape'
import path from 'node:path'

const DATASET = path.resolve('../backend/data/Insurance_claims_event_log.csv')

const screenshot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/${name}.png` })

const petriNet = (page: Page) => page.getByTestId('petri-net')

/** Jalankan fungsi pada graf Cytoscape yang sedang tampil di canvas. */
function onGraph<T>(page: Page, read: (cy: Core) => T): Promise<T> {
  return petriNet(page).evaluate(
    (element, source) => new Function('cy', `return (${source})(cy)`)((element as any)._cyreg.cy),
    read.toString(),
  )
}

async function uploadInsurance(page: Page) {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(DATASET)
  await expect(page.getByText('Memproses event log...')).toBeVisible()
}

test('alur demo: upload, Alpha Miner, lalu Heuristic Miner', async ({ page }) => {
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type())) problems.push(message.text())
  })

  await page.goto('/')
  await screenshot(page, '01-halaman-upload')
  await uploadInsurance(page)
  await screenshot(page, '02-sedang-memproses')

  await expect(page.getByText('berhasil dibaca')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByLabel('Ringkasan dataset')).toContainText('180.000 event')
  await expect(page.getByLabel('Ringkasan dataset')).toContainText('30.000 case')
  await screenshot(page, '03-ringkasan-dataset')
  await page.getByRole('button', { name: 'Lanjut ke analisis' }).click()

  // Alpha Miner
  await expect(petriNet(page)).toHaveAccessibleName('Petri net: 6 place, 6 transition, 12 arc')
  const warnings = page.getByRole('region', { name: 'Peringatan' })
  await expect(warnings).toContainText('Transition tanpa place input: e (Payment Sent)')
  await expect(warnings).toContainText('Kemungkinan noise')
  await screenshot(page, '04-alpha-petri-net')

  // Sorotan mengikuti langkah yang aktif
  await page.getByRole('button', { name: 'Footprint matrix' }).click()
  await expect(page.getByText('Langkah 4 dari 10')).toBeVisible()
  await expect(page.locator('td[data-style=parallel]').first()).toBeVisible()
  // Halaman menggulir sendiri: judul langkah tepat di bawah petri net yang menempel.
  const heading = page.getByRole('heading', { name: '4. Footprint matrix' })
  await expect(heading).toBeInViewport()
  const netBox = (await petriNet(page).boundingBox())!
  expect((await heading.boundingBox())!.y).toBeGreaterThan(netBox.y + netBox.height)
  expect(netBox.y).toBeGreaterThanOrEqual(0)
  await screenshot(page, '05-alpha-footprint')
  await page.getByRole('button', { name: 'Menyisakan pasangan maksimal' }).click()
  expect(await onGraph(page, (cy) => cy.$('.highlighted').map((e) => e.id()))).toEqual([
    'p1', 'p2', 'p3', 'p4',
  ])
  await screenshot(page, '06-alpha-sorotan-place')

  // Klik transition membuka panel detail
  await page.evaluate(() => window.scrollTo(0, 0))
  const position = await onGraph(page, (cy) => cy.getElementById('t_b').renderedPosition())
  await petriNet(page).click({ position })
  const detail = page.getByLabel('Detail transition')
  await expect(detail).toContainText('Assign Claim')
  await expect(detail).toContainText('30.000 event')
  await expect(detail).toContainText('tidak ada')
  await screenshot(page, '07-detail-transition')

  // Heuristic Miner: jalur lurus
  await page.getByRole('button', { name: 'Heuristic Miner' }).click()
  await expect(petriNet(page)).toHaveAccessibleName('Petri net: 7 place, 6 transition, 12 arc')
  await expect(page.getByText('Minimal 600 kali dari 30.000 case')).toBeVisible()
  const path_ = await onGraph(page, (cy) => {
    const visited: string[] = []
    let node = cy.nodes('.source').first() as NodeSingular
    while (node.nonempty()) {
      if (node.is('.transition')) visited.push(node.data('label').split('\n')[1])
      const next = node.outgoers('node')
      if (next.length > 1) throw new Error('jalur bercabang')
      node = next.first() as NodeSingular
    }
    return visited
  })
  expect(path_).toEqual([
    'First Notification of Loss (FNOL)',
    'Assign Claim',
    'Claim Decision',
    'Set Reserve',
    'Payment Sent',
    'Close Claim',
  ])
  await screenshot(page, '08-heuristic-jalur-lurus')

  // min_frequency_pct ke 0: arc noise ikut masuk
  await page.getByLabel('Frekuensi minimal').press('Home')
  await expect(page.getByText('Minimal 0 kali dari 30.000 case')).toBeVisible()
  await expect
    .poll(() => onGraph(page, (cy) => cy.edges().length))
    .toBeGreaterThan(12)
  await expect(page.getByRole('region', { name: 'Peringatan' })).toContainText('a → c (192 kali)')
  await screenshot(page, '09-heuristic-frekuensi-0')

  await page.getByRole('button', { name: 'Reset ke default' }).click()
  await expect(petriNet(page)).toHaveAccessibleName('Petri net: 7 place, 6 transition, 12 arc')
  await expect(page.getByLabel('Frekuensi minimal')).toHaveValue('2')

  // Ukuran proyektor kecil
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.getByRole('button', { name: 'Seleksi arc' }).click()
  await expect(page.getByRole('heading', { name: '5. Seleksi arc' })).toBeInViewport()
  await screenshot(page, '14-proyektor-1280x720')
  await page.setViewportSize({ width: 1440, height: 900 })

  // Semua langkah dalam satu halaman
  await page.getByRole('button', { name: 'Tampilkan semua langkah' }).click()
  await expect(page.locator('article')).toHaveCount(9)
  await page.screenshot({ path: 'test-results/10-semua-langkah.png', fullPage: true })

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Unduh PNG' }).click()
  await (await download).saveAs('test-results/11-unduhan-petri-net.png')

  // Refresh tidak menghilangkan dataset
  await page.reload()
  await expect(page.getByLabel('Ringkasan dataset')).toContainText('180.000 event')
  await page.getByRole('tab', { name: 'Analisis bisnis' }).click()
  await expect(page.getByText('Segera hadir')).toBeVisible()

  expect(problems).toEqual([])
})

test('CSV tanpa kolom timestamp memunculkan form mapping', async ({ page }) => {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles({
    name: 'tanpa-timestamp.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('case_id,activity,tgl\n1,Daftar,2024-01-01\n1,Bayar,2024-01-02\n'),
  })
  await expect(page.getByRole('alert')).toContainText('Kolom timestamp tidak ditemukan')

  const form = page.getByRole('form', { name: 'Mapping kolom' })
  const submit = form.getByRole('button', { name: 'Coba lagi dengan mapping ini' })
  await expect(form.getByLabel('Case id')).toHaveValue('case_id')
  await expect(form.getByLabel('Activity')).toHaveValue('activity')
  await expect(form.getByLabel('Timestamp')).toHaveValue('')
  await expect(submit).toBeDisabled()
  await screenshot(page, '12-form-mapping')

  await form.getByLabel('Timestamp').selectOption('tgl')
  await submit.click()
  await expect(page.getByText('tanpa-timestamp.csv berhasil dibaca')).toBeVisible()
  await screenshot(page, '13-mapping-berhasil')
})
