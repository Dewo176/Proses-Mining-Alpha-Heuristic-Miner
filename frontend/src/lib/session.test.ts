import { afterEach, expect, it } from 'vitest'
import { readSession, saveSession, type Session } from './session'

const session: Session = {
  datasetId: 'x1',
  filename: 'log.csv',
  source: { sample: 'kolom_berbeda', mapping: { case_col: 'No', activity_col: 'A', timestamp_col: 'T' } },
  criteria: { start_date: null, end_date: null, values: { user_type: ['RPA'] } },
}

afterEach(() => sessionStorage.clear())

it('mengingat dataset contoh, mapping, dan filternya', () => {
  saveSession(session)
  expect(readSession()).toEqual(session)
  saveSession(null)
  expect(readSession()).toBeNull()
})

it('tidak berpura-pura mengingat isi file pengguna', () => {
  saveSession({ ...session, source: { file: new File(['a'], 'log.csv') } })
  expect(readSession()).toEqual({ ...session, source: null })
})

it('mengabaikan isi penyimpanan yang rusak', () => {
  sessionStorage.setItem('dataset', '{rusak')
  expect(readSession()).toBeNull()
})
