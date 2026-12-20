import { expect, test as base } from '@playwright/test'

export * from '@playwright/test'

const LOCAL = /^(https?|wss?):\/\/(localhost|127\.0\.0\.1)(:\d+)?\//

/** Setiap test gagal bila halaman meminta apa pun dari luar laptop ini. */
export const test = base.extend<{ noInternet: void }>({
  noInternet: [
    async ({ context }, use) => {
      const external: string[] = []
      context.on('request', (request) => {
        const url = request.url()
        if (/^(https?|wss?):/.test(url) && !LOCAL.test(url)) external.push(url)
      })
      await use()
      expect(external, 'permintaan ke internet').toEqual([])
    },
    { auto: true },
  ],
})
