import { spawn, type ChildProcess } from 'node:child_process'
import path from 'node:path'
import { expect, test, type Page, goTo } from './test'

const PYTHON = path.resolve('../backend/.venv/Scripts/python.exe')
const net = (page: Page) => page.getByTestId('petri-net')
const summary = (page: Page) => page.getByLabel('Ringkasan dataset')

async function chooseSample(page: Page, title: string) {
  await page.getByRole('button', { name: title }).click()
}

async function openSample(page: Page, title: string) {
  await page.goto('/')
  await chooseSample(page, title)
  await page.getByRole('button', { name: 'Lanjut ke analisis' }).click({ timeout: 60_000 })
  await expect(net(page)).toBeVisible()
}

/** Backend kedua yang boleh dimatikan; permintaan halaman dialihkan ke sana. */
class OwnBackend {
  private process?: ChildProcess

  async start() {
    this.process = spawn(PYTHON, ['../frontend/e2e/offline_backend.py', '8001'], {
      cwd: '../backend',
      stdio: 'ignore',
    })
    await expect
      .poll(() => fetch('http://localhost:8001/api/health').then((r) => r.ok, () => false), {
        timeout: 30_000,
      })
      .toBe(true)
  }

  async stop() {
    const { process } = this
    if (!process || process.exitCode !== null || process.signalCode !== null) return
    const exited = new Promise((resolve) => process.once('exit', resolve))
    process.kill()
    await exited
  }

  async redirect(page: Page) {
    await page.route('http://localhost:8000/**', (route) =>
      route.continue({ url: route.request().url().replace(':8000', ':8001') }),
    )
  }
}

const backend = new OwnBackend()
test.afterEach(() => backend.stop())

test('penjaga jaringan: Chrome tidak bisa membuka alamat luar', async ({ browser }) => {
  // Konteks sendiri, supaya permintaan yang disengaja ini tidak dihitung oleh penjaga.
  const context = await browser.newContext()
  const page = await context.newPage()
  await expect(page.goto('http://example.com/')).rejects.toThrow('ERR_NAME_NOT_RESOLVED')
  await context.close()
})

test('penjaga jaringan: permintaan ke luar menggagalkan test', async ({ page }) => {
  test.fail()
  await page.goto('/')
  await page.evaluate(() => fetch('http://example.com/').catch(() => {}))
})

test('dataset contoh: alpha_bersih dan heuristic_cabang', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('model-lengkap', '1'))
  await page.goto('/')
  const menu = page.getByRole('region', { name: 'Dataset contoh' })
  await expect(menu.getByRole('listitem')).toHaveCount(5)
  await page.screenshot({ path: 'test-results/30-dataset-contoh.png', fullPage: true })

  await openSample(page, 'Pemesanan (log L1)')
  await expect(net(page)).toHaveAccessibleName('Petri net: 6 place, 5 transition, 14 arc')
  await expect(page.getByRole('region', { name: 'Peringatan' })).toHaveCount(0)
  await page.screenshot({ path: 'test-results/31-alpha-bersih.png' })

  await page.getByRole('button', { name: 'Ganti dataset' }).click()
  await chooseSample(page, 'Bengkel (XOR, AND, loop)')
  await page.getByRole('button', { name: 'Lanjut ke analisis' }).click()
  await page.getByRole('button', { name: 'Heuristic Miner' }).click()
  await expect(net(page)).toHaveAccessibleName('Petri net: 15 place, 9 transition, 6 τ, 32 arc')
  await page.screenshot({ path: 'test-results/32-heuristic-cabang.png' })
})

test('dataset contoh: tidak valid dan kolom berbeda', async ({ page }) => {
  await page.goto('/')
  await chooseSample(page, 'Tanpa kolom timestamp')
  await expect(page.getByRole('alert')).toContainText('Kolom timestamp tidak ditemukan')
  await expect(page.getByRole('alert')).toContainText('tidak_valid.csv tidak bisa diproses')
  await expect(page.getByRole('button', { name: 'Lanjut ke analisis' })).toHaveCount(0)
  await page.screenshot({ path: 'test-results/33-tidak-valid.png', fullPage: true })

  await chooseSample(page, 'Nama kolom tidak standar')
  const form = page.getByRole('form', { name: 'Mapping kolom' })
  await form.getByLabel('Case id').selectOption('No Klaim')
  await form.getByLabel('Activity').selectOption('Kegiatan')
  await form.getByLabel('Timestamp').selectOption('Waktu Kejadian')
  await page.screenshot({ path: 'test-results/34-kolom-berbeda.png', fullPage: true })
  await form.getByRole('button', { name: 'Coba lagi dengan mapping ini' }).click()
  await page.getByRole('button', { name: 'Lanjut ke analisis' }).click()
  await expect(summary(page)).toContainText('30 case')
})

test('backend mati lalu restart: dataset dan filter dimuat ulang', async ({ page }) => {
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  await backend.start()
  await backend.redirect(page)
  await openSample(page, 'Bengkel (XOR, AND, loop)')
  await page.getByRole('button', { name: 'Filter' }).click()
  await page.getByRole('dialog').getByRole('checkbox').first().check()
  await page.getByRole('button', { name: 'Terapkan filter' }).click()
  await expect(page.getByRole('banner')).toContainText('Filter aktif:')
  const filtered = await summary(page).textContent()
  // Tunggu semua permintaan halaman ini selesai (termasuk simulasi token), supaya
  // dialog server mati muncul karena klik berikutnya, bukan karena permintaan lama.
  await expect(
    page.getByRole('region', { name: 'Simulasi token' }).getByRole('combobox', { name: 'Varian' }),
  ).toBeEnabled()
  await page.waitForLoadState('networkidle')

  await backend.stop()
  await page.getByRole('button', { name: 'Heuristic Miner' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Server tidak bisa dihubungi')
  await page.screenshot({ path: 'test-results/35-server-mati.png' })
  const reload = dialog.getByRole('button', { name: 'Muat ulang dataset' })
  await reload.click()
  await expect(dialog.getByRole('status')).toContainText('Server masih belum bisa dihubungi')

  await backend.start()
  await reload.click()
  await expect(dialog).toBeHidden()
  await expect(net(page)).toBeVisible()
  await expect(page.getByRole('banner')).toContainText('Filter aktif:')
  expect(await summary(page).textContent()).toBe(filtered)

  // Restart tanpa disadari, lalu halaman di-refresh.
  await backend.stop()
  await backend.start()
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Dataset hilang dari memori server')
  await page.screenshot({ path: 'test-results/36-dataset-hilang.png' })
  await page.getByRole('button', { name: 'Muat ulang dataset' }).click()
  await expect(page.getByRole('banner')).toContainText('Filter aktif:')
  expect(await summary(page).textContent()).toBe(filtered)
  expect(problems).toEqual([])
})

test('file dari pengguna dimuat ulang dari memori browser', async ({ page }) => {
  await backend.start()
  await backend.redirect(page)
  await page.goto('/')
  await page
    .locator('input[type=file]')
    .setInputFiles(path.resolve('../demo_data/heuristic_cabang.csv'))
  await page.getByRole('button', { name: 'Lanjut ke analisis' }).click()
  await expect(net(page)).toBeVisible()

  await backend.stop()
  await backend.start()
  await goTo(page, 'Analisis bisnis')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Dataset hilang dari memori server')
  await dialog.getByRole('button', { name: 'Muat ulang dataset' }).click()
  await expect(page.getByRole('region', { name: 'Ringkasan KPI' })).toBeVisible()

  // Setelah refresh, isi file tidak lagi diingat: pengguna diminta memilihnya lagi.
  await backend.stop()
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Server tidak bisa dihubungi')
  await backend.start()
  await page.getByRole('button', { name: 'Muat ulang dataset' }).click()
  await expect(page.getByRole('alert')).toContainText('Pilih lagi file heuristic_cabang.csv')
  await expect(page.getByText('Tarik file event log ke sini')).toBeVisible()
})
