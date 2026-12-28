import type { Core, NodeSingular } from 'cytoscape'
import { execFileSync } from 'node:child_process'
import { statSync } from 'node:fs'
import path from 'node:path'
import { expect, test, type Locator, type Page, goTo } from './test'

const DATASET = path.resolve('../backend/data/Insurance_claims_event_log.csv')

const screenshot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/${name}.png` })

/** Momen penting demo, dalam dua ukuran layar. Berakhir di 1440×900. */
async function screenshotBothSizes(page: Page, name: string, show?: Locator) {
  for (const [width, height] of [[1280, 720], [1440, 900]]) {
    await page.setViewportSize({ width, height })
    // Petri net minimal setengah layar dan seluruhnya pas di dalam canvas.
    await expect
      .poll(() =>
        onGraph(page, (cy) => {
          const box = cy.elements().renderedBoundingBox()
          return box.x1 >= 0 && box.y1 >= 0 && box.x2 <= cy.width() && box.y2 <= cy.height()
        }),
      )
      .toBe(true)
    expect((await petriNet(page).boundingBox())!.height).toBeGreaterThanOrEqual(height / 2)
    await show?.evaluate((element) => element.scrollIntoView({ block: 'end' }))
    await screenshot(page, `${name}-${width}x${height}`)
  }
}

const idsOf = (page: Page, selector: string) =>
  petriNet(page).evaluate(
    (element, query) => (element as any)._cyreg.cy.$(query).map((e: any) => e.id()) as string[],
    selector,
  )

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
  // Model tumbuh diuji di reveal.spec.ts; di sini selalu model lengkap.
  await page.getByLabel('Tampilkan model lengkap').check()

  // Alpha Miner
  await expect(petriNet(page)).toHaveAccessibleName('Petri net: 6 place, 6 transition, 12 arc')
  const warnings = page.getByRole('region', { name: 'Peringatan' })
  await expect(warnings.getByRole('listitem')).toHaveText([
    'Transition tanpa place input',
    'Transition tanpa place output',
    'Kemungkinan noise',
  ])
  await warnings.getByRole('button', { name: 'Tampilkan' }).click()
  await expect(warnings).toContainText('Transition tanpa place input: e (Payment Sent)')
  await warnings.getByRole('button', { name: 'Ciutkan' }).click()
  await screenshot(page, '04-alpha-petri-net')

  // Klik peringatan menyorot elemennya; klik lagi membatalkan
  const noInput = warnings.getByRole('button', { name: 'Transition tanpa place input' })
  await noInput.click()
  expect(await idsOf(page, '.highlighted')).toEqual(['t_e'])
  // Peringatan noise juga menyebut b sampai f, tetapi tidak memberi tanda oranye.
  expect((await idsOf(page, '.problem')).sort()).toEqual(['t_b', 't_e'])
  await screenshotBothSizes(page, '04-alpha-peringatan-tanpa-input')
  await noInput.click()
  expect(await idsOf(page, '.highlighted')).not.toEqual(['t_e'])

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
  await screenshotBothSizes(
    page,
    '05-alpha-footprint',
    page.locator('table', { has: page.locator('td[data-style=parallel]') }).first(),
  )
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
  expect(await idsOf(page, '.problem')).toEqual([])
  // Jalur lurus cukup lega, jadi semua label dependency harus tampil.
  expect(await idsOf(page, '.label-hidden')).toEqual([])
  await expect(page.getByLabel('Legenda')).not.toContainText('Silent transition')
  await screenshotBothSizes(page, '08-heuristic-default')

  // min_frequency_pct ke 0: arc noise ikut masuk
  await page.getByLabel('Frekuensi minimal').press('Home')
  await expect(page.getByText('Minimal 0 kali dari 30.000 case')).toBeVisible()
  await expect
    .poll(() => onGraph(page, (cy) => cy.edges().length))
    .toBeGreaterThan(12)
  expect(await idsOf(page, '.problem')).toEqual([])
  await screenshotBothSizes(page, '09-heuristic-frekuensi-0')
  const noise = warnings.getByRole('button', { name: 'Kemungkinan noise' })
  await noise.click()
  expect(await idsOf(page, 'edge.highlighted')).toContain('t_a->p2')
  await screenshot(page, '09-heuristic-sorotan-noise')
  await warnings.getByRole('button', { name: 'Tampilkan' }).click()
  await expect(warnings).toContainText(
    'b → d (371 kali), d → f (359 kali), c → e (358 kali), a → c (192 kali)',
  )
  await screenshot(page, '09-heuristic-peringatan-terbuka')

  // Legenda hanya memuat jenis elemen yang ada, dan bisa diciutkan
  const legend = page.getByLabel('Legenda')
  await expect(legend).toContainText('Silent transition')
  await expect(legend).not.toContainText('Masalah struktural')
  await legend.getByRole('button', { name: 'Ciutkan' }).click()
  await expect(legend.getByRole('listitem')).toHaveCount(0)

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
  await goTo(page, 'Analisis bisnis')
  await expect(page.getByRole('region', { name: 'Ringkasan KPI' })).toBeVisible()

  expect(problems).toEqual([])
})

/** Simpan PDF dari tombol ekspor, lalu render halaman yang diminta ke PNG. */
async function exportPdf(page: Page, name: string, ...pages: string[]) {
  const button = page.getByRole('button', { name: 'Ekspor PDF' })
  await expect(button).toBeEnabled()
  const download = page.waitForEvent('download')
  await button.click()
  const dialog = page.getByRole('dialog', { name: 'Ekspor PDF' })
  await expect(dialog.getByLabel('Sertakan ringkasan analisis bisnis')).not.toBeChecked()
  await dialog.getByRole('button', { name: 'Buat PDF' }).click()
  await expect(page.getByRole('button', { name: 'Membuat PDF...' })).toBeDisabled()
  const file = await download
  const target = `test-results/${name}.pdf`
  await file.saveAs(target)
  await expect(button).toBeEnabled()
  const output = execFileSync(
    path.resolve('../backend/.venv/Scripts/python'),
    ['e2e/render_pdf_pages.py', target, `test-results/${name}`, ...pages],
    { encoding: 'utf-8' },
  )
  const report = JSON.parse(output) as { pages: number; files: string[]; textPoints: number }
  const size = Math.round(statSync(target).size / 1024)
  console.log(`${name}: ${report.pages} halaman, ${size} KB, teks petri net ${report.textPoints} pt`)
  // Teks di dalam kotak transition harus terbaca di kertas.
  expect(report.textPoints).toBeGreaterThanOrEqual(8)
  return { ...report, filename: file.suggestedFilename() }
}

test('ekspor PDF untuk kedua metode', async ({ page }) => {
  await uploadInsurance(page)
  await page.getByRole('button', { name: 'Lanjut ke analisis' }).click({ timeout: 60_000 })
  await page.getByLabel('Tampilkan model lengkap').check()
  const visualState = () =>
    onGraph(page, (cy) => [
      cy.elements().map((e) => `${e.id()} ${[...e.classes()].sort()} ${e.selected()}`),
      cy.zoom(),
      cy.pan(),
    ])

  await page.getByRole('button', { name: 'Heuristic Miner' }).click()
  await expect(petriNet(page)).toHaveAccessibleName('Petri net: 7 place, 6 transition, 12 arc')
  const heuristic = await exportPdf(
    page,
    '15-heuristic',
    'petri-net=Angka di dalam kotak',
    'dependency-matrix=Contoh 1, arc utama',
    'seleksi-arc=5. Seleksi arc',
  )
  expect(heuristic.pages).toBeGreaterThan(3)
  expect(heuristic.filename).toMatch(
    /^process-mining_heuristic_Insurance_claims_event_log_\d{4}-\d\d-\d\d\.pdf$/,
  )

  // Net yang rumit, dengan parameter yang diubah pengguna
  await page.getByLabel('Frekuensi minimal').press('Home')
  await expect(page.getByText('Minimal 0 kali dari 30.000 case')).toBeVisible()
  await exportPdf(page, '15-heuristic-0', 'petri-net=Angka di dalam kotak')

  // Alpha, saat ada sorotan dan transition terpilih: keduanya harus kembali.
  await page.getByRole('button', { name: 'Alpha Miner' }).click()
  await expect(petriNet(page)).toHaveAccessibleName('Petri net: 6 place, 6 transition, 12 arc')
  const position = await onGraph(page, (cy) => cy.getElementById('t_c').renderedPosition())
  await petriNet(page).click({ position })
  await page.getByRole('button', { name: 'Transition tanpa place input' }).click()
  expect(await idsOf(page, '.highlighted')).toEqual(['t_e'])
  const before = await visualState()
  const alpha = await exportPdf(
    page,
    '15-alpha',
    'petri-net=Angka di dalam kotak',
    'footprint=4. Footprint matrix',
    'diagnostik=10. Diagnostik',
  )
  expect(alpha.pages).toBeGreaterThan(3)
  expect(alpha.filename).toContain('process-mining_alpha_')
  expect(await visualState()).toEqual(before)

  // Server mati di tengah jalan
  await page.route('**/export/pdf', (route) => route.abort())
  await page.getByRole('button', { name: 'Ekspor PDF' }).click()
  await page.getByRole('button', { name: 'Buat PDF' }).click()
  // Server ternyata masih hidup, jadi dataset yang sama langsung bisa dipakai lagi.
  const recovery = page.getByRole('dialog', { name: 'Server tidak bisa dihubungi' })
  await recovery.getByRole('button', { name: 'Muat ulang dataset' }).click()
  await expect(recovery).toBeHidden()
  await expect(page.getByRole('alert')).toContainText('Ekspor PDF gagal')
  await expect(page.getByRole('alert')).toContainText('Tidak bisa terhubung ke server')
  await screenshot(page, '16-ekspor-gagal')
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
