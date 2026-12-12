import { expect, it } from 'vitest'
import { FabricaIndexedDbFalsa } from '../test/indexedDbFalso'
import { AlmacenContextosOfflineIndexedDb } from './contextosOfflineDb'
import { abrirBaseOffline, ALMACEN_OPERACIONES } from './indexedDbOffline'
import { AlmacenOperacionesPendientesIndexedDb } from './operacionesPendientesDb'
import { archivarPendienteOffline } from './archivarPendienteOffline'

it('archiva solo un conflicto propio autorizado y conserva los datos e identificadores originales', async () => {
  const { factory } = new FabricaIndexedDbFalsa()
  const usuarioId = '00000000-0000-4000-8000-000000000001'
  const ganaderiaId = '00000000-0000-4000-8000-000000000002'
  const operationId = '00000000-0000-4000-8000-000000000003'
  const animalId = '00000000-0000-4000-8000-000000000004'
  const ahora = () => new Date('2026-12-12T12:00:00Z')
  const ambito = { usuarioId, ganaderiaId }
  const contextos = new AlmacenContextosOfflineIndexedDb({ indexedDB: factory, ahora })
  const almacen = new AlmacenOperacionesPendientesIndexedDb({ formatoHistorico: true, indexedDB: factory, ahora })
  await contextos.guardarValidacion({ ...ambito, rol: 'LECTOR', estado: 'ACTIVA', validadoEn: ahora().toISOString() })
  await almacen.guardarPendiente(ambito, { operationId, animalId, sexo: 'HEMBRA',
    nombre: 'Pendiente original', schemaVersion: 2, baseVersion: 0, tipo: 'CREAR_ANIMAL' })
  expect(await archivarPendienteOffline(ambito, operationId, 'animal', factory, ahora)).toBe(false)
  await almacen.actualizarEstado(ambito, operationId, 'CONFLICTO', 'CONFLICTO')
  expect(await archivarPendienteOffline(ambito, operationId, 'animal', factory, ahora)).toBe(false)
  await contextos.guardarValidacion({ ...ambito, rol: 'EDITOR', estado: 'ACTIVA', validadoEn: ahora().toISOString() })
  expect(await archivarPendienteOffline({ usuarioId: animalId, ganaderiaId },
    operationId, 'animal', factory, ahora)).toBe(false)
  expect(await archivarPendienteOffline(ambito, operationId, 'animal', factory, ahora)).toBe(true)
  expect(await archivarPendienteOffline(ambito, operationId, 'animal', factory, ahora)).toBe(false)
  expect(await almacen.listarPendientes(ambito)).toEqual([])
  const db = await abrirBaseOffline(factory)
  const conservado = await new Promise((resolve, reject) => {
    const consulta = db.transaction(ALMACEN_OPERACIONES).objectStore(ALMACEN_OPERACIONES)
      .get(usuarioId + ':' + ganaderiaId + ':' + operationId)
    consulta.onsuccess = () => resolve(consulta.result)
    consulta.onerror = () => reject(consulta.error)
  })
  expect(conservado).toMatchObject({ operationId, animalId, estado: 'CONFLICTO', confirmacion: null,
    archivadaEnLocal: ahora().toISOString(), payload: { operationId, animalId, nombre: 'Pendiente original' } })
  db.close()
})
