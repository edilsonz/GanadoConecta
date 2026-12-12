import { FabricaIndexedDbFalsa } from '../test/indexedDbFalso'
import { expect, it } from 'vitest'
import type { Animal } from '../features/ganado/animalesApi'
import { AlmacenContextosOfflineIndexedDb } from './contextosOfflineDb'
import { abrirBaseOffline, ALMACEN_FICHAS_PREPARADAS } from './indexedDbOffline'
import { AlmacenFichasPreparadas } from './fichasPreparadas'

const usuarioId = '00000000-0000-4000-8000-000000000001'
const ganaderiaId = '00000000-0000-4000-8000-000000000002'
const otroUsuario = '00000000-0000-4000-8000-000000000003'
const animalId = '00000000-0000-4000-8000-000000000004'

async function preparar() {
  const db = new FabricaIndexedDbFalsa().factory
  let instante = new Date('2026-12-12T12:00:00Z')
  const ahora = () => instante
  const contextos = new AlmacenContextosOfflineIndexedDb({ indexedDB: db, ahora })
  const almacen = new AlmacenFichasPreparadas(db, undefined, ahora)
  const contexto = await contextos.guardarValidacion({
    usuarioId, ganaderiaId, rol: 'LECTOR', estado: 'ACTIVA', validadoEn: instante.toISOString(),
  })
  const animal = { animalId, ganaderiaId, nombre: 'Killa', sexo: 'HEMBRA', version: 2,
    estado: 'ACTIVO', observaciones: 'Nota privada', fotoPrincipalId: 'foto-privada' } as Animal
  await almacen.guardar(contexto, { items: [animal], siguienteCursor: 'opaco', consultadoEn: instante.toISOString() })
  return { almacen, contextos, reabrir: () => new AlmacenFichasPreparadas(db, undefined, ahora),
    cambiarHora: (iso: string) => { instante = new Date(iso) } }
}

it('reabre la copia para su lector y conserva solo los campos básicos del ámbito', async () => {
  const { reabrir } = await preparar()
  const copia = await reabrir().obtener(usuarioId, ganaderiaId)
  expect(copia?.fichas[0]).toMatchObject({ animalId, nombre: 'Killa', version: 2 })
  expect(JSON.stringify(copia)).not.toMatch(/Nota privada|foto-privada|opaco/)
  expect(await reabrir().obtener(otroUsuario, ganaderiaId)).toBeNull()
})

it('bloquea al vencer las 168 horas o detectar un reloj atrasado', async () => {
  const base = await preparar()
  base.cambiarHora('2026-12-19T12:00:00Z')
  expect(await base.almacen.obtener(usuarioId, ganaderiaId)).toBeNull()
  const atrasado = await preparar()
  atrasado.cambiarHora('2026-12-11T23:59:59Z')
  expect(await atrasado.almacen.obtener(usuarioId, ganaderiaId)).toBeNull()
})

it('retira la copia al revocar y no la recupera automáticamente con una nueva autorización', async () => {
  const { almacen, contextos } = await preparar()
  await contextos.bloquearAcceso(usuarioId, ganaderiaId)
  await contextos.guardarValidacion({
    usuarioId, ganaderiaId, rol: 'LECTOR', estado: 'ACTIVA', validadoEn: '2026-12-12T12:00:00Z',
  })
  expect(await almacen.obtener(usuarioId, ganaderiaId)).toBeNull()
})

it('migra V3 a V5 sin alterar los sobres, los recibos ni el contexto', async () => {
  const factory = new FabricaIndexedDbFalsa().factory
  const nombre = 'migracion-fichas-v3'
  const anteriores = ['operacionesPendientes', 'eventosSanitariosPendientes', 'contextosOffline']
  const sobre = { clave: 'original', operationId: animalId, estado: 'SINCRONIZADO', comprobante: { resultado: 'APLICADO' } }
  await new Promise<void>((resolve, reject) => {
    const apertura = factory.open(nombre, 3)
    apertura.onupgradeneeded = () => {
      for (const anterior of anteriores) apertura.result.createObjectStore(anterior, { keyPath: 'clave' })
    }
    apertura.onerror = () => reject(apertura.error)
    apertura.onsuccess = () => {
      const db = apertura.result
      const tx = db.transaction(anteriores, 'readwrite')
      tx.onabort = () => reject(tx.error)
      tx.oncomplete = () => { db.close(); resolve() }
      for (const anterior of anteriores) tx.objectStore(anterior).put(sobre)
    }
  })
  const actualizada = await abrirBaseOffline(factory, nombre)
  expect(actualizada.objectStoreNames.contains(ALMACEN_FICHAS_PREPARADAS)).toBe(true)
  for (const anterior of anteriores) {
    const conservado = await new Promise((resolve, reject) => {
      const read = actualizada.transaction(anterior).objectStore(anterior).get(sobre.clave)
      read.onsuccess = () => resolve(read.result)
      read.onerror = () => reject(read.error)
    })
    expect(conservado).toEqual(sobre)
  }
  actualizada.close()
})
