/** Mode wizard: petri net tumbuh mengikuti langkah perhitungan (dataset asuransi). */
import type { Core } from 'cytoscape'
import { expect, test, type Page } from './test'

const FOLDER = 'test-results/desain/8-model-tumbuh'
const SIZES = [
  [1440, 900],
  [1280, 720],
] as const

const petriNet = (page: Page) => page.getByTestId('petri-net')

function onGraph<T>(page: Page, read: (cy: Core) => T): Promise<T> {
  return petriNet(page).evaluate(
    (element, source) => new Function('cy', `return (${source})(cy)`)((element as any)._cyreg.cy),
    read.toString(),
  )
}

/** Id elemen petri net yang terlihat, per jenis. */
const visible = (page: Page) =>
  onGraph(page, (cy) => {
    const shown = cy.elements().not('.reveal-hidden')
    return {
      places: shown.nodes('.place').length,
      transitions: shown.nodes('.transition, .silent').length,
      arcs: shown.edges().not('.dependency').length,
      dependency: shown.edges('.dependency').length,
    }
  })

const positions = (page: Page) =>
  onGraph(page, (cy) =>
    Object.fromEntries(
      cy.nodes().not('.ghost').map((node) => [node.id(), (node as any).position()] as const),
    ),
  )

async function openInsurance(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Klaim asuransi' }).click()
  await page.getByRole('button', { name: 'Lanjut ke analisis' }).click({ timeout: 60_000 })
  await expect(petriNet(page)).toBeVisible()
}

/** Pilih langkah dari daftar, lalu pastikan petri net terlihat di layar. */
async function openStep(page: Page, title: string) {
  await page.getByRole('navigation', { name: 'Daftar langkah' }).getByRole('button', { name: title }).click()
  await page.evaluate(() => window.scrollTo(0, 0))
}

async function shoot(page: Page, name: string, sizes: readonly (readonly [number, number])[] = SIZES) {
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 10_000 })
  await page.mouse.move(0, 0)
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: `${FOLDER}/${name}-${width}x${height}.png` })
  }
  await page.setViewportSize({ width: 1440, height: 900 })
}

test('Alpha: petri net tumbuh dari T_L, P_L, sampai F_L', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openInsurance(page)
  await expect(petriNet(page)).toHaveAccessibleName('Petri net: 6 place, 6 transition, 12 arc')
  const layout = await positions(page)
  const steps = page.getByRole('navigation', { name: 'Daftar langkah' }).getByRole('button')
  await expect(steps).toHaveCount(10)
  const titles = await steps.allTextContents()

  // Sebelum T_L: kanvas kosong.
  await expect(petriNet(page).locator('..').getByText('Model belum terbentuk')).toBeVisible()
  expect(await visible(page)).toEqual({ places: 0, transitions: 0, arcs: 0, dependency: 0 })

  const expected = [
    { places: 0, transitions: 0, arcs: 0 }, // event log
    { places: 0, transitions: 6, arcs: 0 }, // T_L
    { places: 0, transitions: 6, arcs: 0 }, // directly-follows
    { places: 0, transitions: 6, arcs: 0 }, // footprint
    { places: 0, transitions: 6, arcs: 0 }, // X_L
    { places: 0, transitions: 6, arcs: 0 }, // Y_L
    { places: 6, transitions: 6, arcs: 0 }, // P_L
    { places: 6, transitions: 6, arcs: 12 }, // F_L
    { places: 6, transitions: 6, arcs: 12 }, // petri net akhir
    { places: 6, transitions: 6, arcs: 12 }, // diagnostik
  ]
  const fresh = [0, 6, 0, 0, 0, 0, 6, 12, 0, 0]
  for (const [index, title] of titles.entries()) {
    await openStep(page, title.replace(/^\d+/, ''))
    await expect(page.getByText(`Langkah ${index + 1} dari 10`)).toBeVisible()
    await expect.poll(() => visible(page)).toEqual({ ...expected[index], dependency: 0 })
    // Elemen yang baru muncul diberi warna aksen sebentar.
    if (fresh[index]) {
      await expect.poll(() => onGraph(page, (cy) => cy.$('.reveal-new').length)).toBe(fresh[index])
    } else {
      expect(await onGraph(page, (cy) => cy.$('.reveal-new').length)).toBe(0)
    }
    // Posisi node tidak berubah antar langkah.
    expect(await positions(page)).toEqual(layout)
    if (index === 1 || index === 6 || index === 7) await page.waitForTimeout(450)
    await shoot(page, `alpha-${String(index + 1).padStart(2, '0')}`)
  }
  await expect.poll(() => onGraph(page, (cy) => cy.$('.reveal-new').length)).toBe(0)

  // Sorotan Y_L menunjuk place yang belum terbentuk, jadi tidak ada yang diredupkan.
  await openStep(page, 'Menyisakan pasangan maksimal (Y_L)')
  expect(await onGraph(page, (cy) => cy.$('.highlighted').map((e) => e.id()))).toEqual([
    'p1', 'p2', 'p3', 'p4',
  ])
  expect(await onGraph(page, (cy) => cy.$('.dimmed').length)).toBe(0)

  // Toggle "Tampilkan model lengkap" mematikan efeknya, dan pilihan itu diingat.
  await openStep(page, 'Event log sebagai kumpulan trace')
  const toggle = page.getByLabel('Tampilkan model lengkap')
  await toggle.check()
  expect(await visible(page)).toEqual({ places: 6, transitions: 6, arcs: 12, dependency: 0 })
  await expect(page.getByText('Model belum terbentuk')).toHaveCount(0)
  await page.reload()
  await expect(petriNet(page)).toHaveAccessibleName(/6 place/)
  await expect(page.getByLabel('Tampilkan model lengkap')).toBeChecked()
  await page.getByLabel('Tampilkan model lengkap').uncheck()
  await expect.poll(() => visible(page)).toEqual({ places: 0, transitions: 0, arcs: 0, dependency: 0 })

  // Tombol di kanvas kosong juga menyalakannya.
  await petriNet(page).locator('..').getByRole('button', { name: 'Tampilkan model lengkap' }).click()
  await expect(page.getByLabel('Tampilkan model lengkap')).toBeChecked()
  await page.getByLabel('Tampilkan model lengkap').uncheck()

  // Peringatan yang diklik selalu memakai model lengkap.
  const noInput = page.getByRole('button', { name: 'Transition tanpa place input' })
  await noInput.click()
  expect(await visible(page)).toEqual({ places: 6, transitions: 6, arcs: 12, dependency: 0 })
  await noInput.click()

  // "Tampilkan semua langkah" selalu memakai model lengkap.
  await page.getByRole('button', { name: 'Tampilkan semua langkah' }).click()
  await expect.poll(() => visible(page)).toEqual({ places: 6, transitions: 6, arcs: 12, dependency: 0 })
  await expect(page.getByLabel('Tampilkan model lengkap')).toHaveCount(0)
  await page.getByRole('button', { name: 'Tampilkan per langkah' }).click()

  // Ekspor PDF tetap memakai model lengkap, walau kanvas sedang kosong.
  await expect.poll(() => visible(page)).toEqual({ places: 0, transitions: 0, arcs: 0, dependency: 0 })
  const request = page.waitForRequest('**/export/pdf')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Ekspor PDF' }).click()
  await page.getByRole('dialog', { name: 'Ekspor PDF' }).getByRole('button', { name: 'Buat PDF' }).click()
  const body = (await request).postDataBuffer()!
  await download
  // Gambar model lengkap jauh lebih besar daripada kanvas kosong.
  expect(body.length).toBeGreaterThan(50_000)
})

test('Heuristic: dependency graph, lalu konversi dengan τ yang memudar', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openInsurance(page)
  await page.getByRole('button', { name: 'Heuristic Miner' }).click()
  await expect(petriNet(page)).toHaveAccessibleName('Petri net: 7 place, 6 transition, 12 arc')
  const layout = await positions(page)

  // Langkah frekuensi: aktivitas saja.
  expect(await visible(page)).toEqual({ places: 0, transitions: 6, arcs: 0, dependency: 0 })

  // Seleksi arc: dependency graph biasa, antar aktivitas.
  await openStep(page, 'Seleksi arc')
  await expect.poll(() => visible(page)).toEqual({ places: 0, transitions: 6, arcs: 0, dependency: 5 })
  expect(await onGraph(page, (cy) => cy.$('.reveal-new').length)).toBe(5)
  const labels = await onGraph(page, (cy) => cy.edges('.dependency').map((e) => e.data('label')))
  expect(labels.every((label: string) => /^0,\d{3}$|^≈1,000$/.test(label))).toBe(true)
  expect(await positions(page)).toEqual(layout)
  await page.waitForTimeout(450)
  await shoot(page, 'heuristic-05-seleksi-arc')

  await openStep(page, 'Dependency graph')
  expect(await visible(page)).toEqual({ places: 0, transitions: 6, arcs: 0, dependency: 5 })
  // Arc dependency yang sama tidak dianggap baru.
  expect(await onGraph(page, (cy) => cy.$('.reveal-new').length)).toBe(0)

  // Konversi: petri net lengkap; τ yang dihapus memudar lalu hilang.
  await openStep(page, 'Konversi ke petri net')
  await expect.poll(() => visible(page)).toEqual({ places: 7, transitions: 6, arcs: 12, dependency: 0 })
  const ghosts = await onGraph(page, (cy) => cy.nodes('.ghost').map((n) => n.data('label')))
  expect(ghosts.length).toBeGreaterThan(0)
  await expect(petriNet(page).locator('..')).toContainText('Dihapus saat penyederhanaan:')
  expect(await positions(page)).toEqual(layout)
  await page.waitForTimeout(450)
  await shoot(page, 'heuristic-08-konversi-awal', [[1440, 900]])
  await expect.poll(() => onGraph(page, (cy) => cy.nodes('.ghost').length), { timeout: 5000 }).toBe(0)
  await shoot(page, 'heuristic-08-konversi-akhir')

  // Kembali ke Seleksi arc: arc petri net disembunyikan lagi, posisi tetap.
  await openStep(page, 'Seleksi arc')
  expect(await visible(page)).toEqual({ places: 0, transitions: 6, arcs: 0, dependency: 5 })
  expect(await positions(page)).toEqual(layout)
})

test('model tumbuh tanpa animasi bila prefers-reduced-motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openInsurance(page)
  await openStep(page, 'Himpunan aktivitas: T_L, T_I, dan T_O')
  // Tanpa animasi, elemen langsung tampil penuh; warna aksennya tetap ada.
  const state = await onGraph(page, (cy) => ({
    opacity: cy.getElementById('t_a').style('opacity'),
    width: cy.getElementById('t_a').style('width'),
    accent: cy.getElementById('t_a').hasClass('reveal-new'),
  }))
  expect(state).toEqual({ opacity: '1', width: '168px', accent: true })
})
