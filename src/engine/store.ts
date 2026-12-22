// IndexedDB persistence (native API, no wrapper library). Separate stores per record type:
//   sessions: practice sessions (resume state) · attempts: one row per submitted answer · meta: small key-values
import type { Answer } from './grade.ts'
import type { Session } from './session.ts'

export interface Attempt {
  id?: number
  questionId: string
  sessionId: string
  mode: Session['mode']
  answer: Answer
  correct: boolean
  firstAttempt: boolean
  at: number
  timeMs: number
}

const DB_NAME = 'ajxpiacma'
let dbPromise: Promise<IDBDatabase> | null = null

function db(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const d = req.result
      d.createObjectStore('sessions', { keyPath: 'id' })
      d.createObjectStore('attempts', { keyPath: 'id', autoIncrement: true }).createIndex('questionId', 'questionId')
      d.createObjectStore('meta')
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => { dbPromise = null; reject(req.error) }
  })
  return dbPromise
}

function run<T>(store: string, mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return db().then(d => new Promise<T>((resolve, reject) => {
    const tx = d.transaction(store, mode)
    const req = op(tx.objectStore(store))
    tx.oncomplete = () => resolve(req.result)
    tx.onerror = tx.onabort = () => reject(tx.error ?? req.error)
  }))
}

export const getMeta = <T>(key: string) => run<T | undefined>('meta', 'readonly', s => s.get(key))
export const setMeta = (key: string, value: unknown) => run('meta', 'readwrite', s => s.put(value, key)).then(() => {})
export const getSession = (id: string) => run<Session | undefined>('sessions', 'readonly', s => s.get(id))
export const saveSession = (session: Session) => run('sessions', 'readwrite', s => s.put(session)).then(() => {})
export const allAttempts = () => run<Attempt[]>('attempts', 'readonly', s => s.getAll())
export const addAttempt = (a: Attempt) => run('attempts', 'readwrite', s => s.add(a)).then(() => {})
