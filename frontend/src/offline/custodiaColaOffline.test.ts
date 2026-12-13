// @vitest-environment node
import { expect, it } from 'vitest'
import type { Animal } from '../features/ganado/animalesApi'
import { FabricaIndexedDbFalsa } from '../test/indexedDbFalso'
import { BovedaFichasOffline } from './bovedaFichasOffline'
import { AlmacenContextosOfflineIndexedDb } from './contextosOfflineDb'
import { abrirRegistro, CustodiaColaOffline, protegerRegistro } from './custodiaColaOffline'
import { AlmacenEventosSanitariosPendientesIndexedDb } from './eventosSanitariosPendientesDb'
import { abrirBaseOffline, ALMACEN_EVENTOS_SANITARIOS, ALMACEN_OPERACIONES } from './indexedDbOffline'
import { AlmacenOperacionesPendientesIndexedDb } from './operacionesPendientesDb'

const uid = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const ambito = { usuarioId: uid(1), ganaderiaId: uid(2) }
const idAnimal = uid(3)
const idOperacion = uid(4)
const idEvento = uid(5)
const operacionSanitaria = uid(6)
const lease = uid(7)
const instante = '2026-12-12T12:00:00Z'
const ahora = () => new Date(instante)
const frase = 'piedra ichu nevado durazno mirador'
const nueva = 'trigal bosque camino nogal lucero'
const ejemplar = { animalId: idAnimal, ganaderiaId: ambito.ganaderiaId, sexo: 'HEMBRA', version: 1, estado: 'ACTIVO' } as Animal
const alta = { animalId: idAnimal, operationId: idOperacion, tipo: 'CREAR_ANIMAL', schemaVersion: 2,
  baseVersion: 0, sexo: 'HEMBRA', observaciones: 'Privado animal sintético' } as const
const evento = { eventId: idEvento, operationId: operacionSanitaria, schemaVersion: 1, tipo: 'DESPARASITACION',
  fecha: '2026-12-10', descripcion: 'Privado evento sintético' } as const

async function escenario() {
  const fabrica = new FabricaIndexedDbFalsa()
  const contextos = new AlmacenContextosOfflineIndexedDb({ indexedDB: fabrica.factory, ahora })
  const contexto = await contextos.guardarValidacion({ ...ambito, rol: 'EDITOR', estado: 'ACTIVA', validadoEn: instante })
  const opciones = { indexedDB: fabrica.factory, ahora }
  const antiguos = new AlmacenOperacionesPendientesIndexedDb({ ...opciones, formatoHistorico: true })
  const sanidadAnterior = new AlmacenEventosSanitariosPendientesIndexedDb({ ...opciones, formatoHistorico: true })
  const protegidos = new AlmacenOperacionesPendientesIndexedDb(opciones)
  const sanidadProtegida = new AlmacenEventosSanitariosPendientesIndexedDb(opciones)
  const boveda = new BovedaFichasOffline(fabrica.factory, undefined, ahora)
  const custodia = new CustodiaColaOffline(fabrica.factory, undefined, () => ahora().getTime())
  async function crudo(almacen: string, operationId: string) {
    const db = await abrirBaseOffline(fabrica.factory)
    try {
      return await new Promise<Record<string, unknown>>((resolve, reject) => {
        const r = db.transaction(almacen).objectStore(almacen).get(ambito.usuarioId + ':' + ambito.ganaderiaId + ':' + operationId)
        r.onsuccess = () => resolve(r.result)
        r.onerror = () => reject(r.error)
      })
    } finally { db.close() }
  }
  const preparar = () => boveda.preparar(contexto, 'Finca de prueba', instante, [ejemplar], frase)
  return { fabrica, contexto, contextos, antiguos, sanidadAnterior, protegidos, sanidadProtegida, boveda, custodia, crudo, preparar }
}

it('migra el alta en vuelo y el evento en conflicto conservando sus identificadores y su contenido', { timeout: 30_000 }, async () => {
  const e = await escenario()
  await e.antiguos.guardarPendiente(ambito, alta)
  await e.antiguos.reclamarParaSincronizar(ambito, idOperacion, lease)
  await e.sanidadAnterior.guardarPendiente(ambito, idAnimal, evento)
  await e.sanidadAnterior.actualizarEstado(ambito, operacionSanitaria, 'CONFLICTO', 'CONFLICTO')
  await expect(e.protegidos.guardarPendiente(ambito, alta)).rejects.toThrow()
  const copia = await e.preparar()
  const [animal, sanitario] = await Promise.all([
    e.crudo(ALMACEN_OPERACIONES, idOperacion), e.crudo(ALMACEN_EVENTOS_SANITARIOS, operacionSanitaria),
  ])
  expect(animal).toMatchObject({ operationId: idOperacion, formatoProtegido: 1, estado: 'SINCRONIZANDO', leaseId: lease })
  expect(sanitario).toMatchObject({ operationId: operacionSanitaria, formatoProtegido: 1, estado: 'CONFLICTO' })
  expect(animal).not.toHaveProperty('payload')
  expect(sanitario).not.toHaveProperty('payload')
  expect(JSON.stringify([animal,sanitario])).not.toContain('Privado')
  expect((await e.protegidos.obtener(ambito, idOperacion))?.payload).toEqual(alta)
  expect((await e.sanidadProtegida.obtener(ambito, operacionSanitaria))?.payload).toEqual(evento)
  e.custodia.bloquear(ambito)
  expect(await e.protegidos.listarPendientes(ambito)).toEqual([])
  await e.boveda.desbloquear(copia.perfil.clave, frase)
  expect((await e.protegidos.listarPendientes(ambito))[0].leaseId).toBe(lease)
  expect(await e.protegidos.obtener({ ...ambito, ganaderiaId: uid(9) }, idOperacion)).toBeNull()
})

it('aborta migración con cuota insuficiente y puede reintentarse con los originales', { timeout: 30_000 }, async () => {
  const e = await escenario()
  await e.antiguos.guardarPendiente(ambito, alta)
  await e.sanidadAnterior.guardarPendiente(ambito, idAnimal, evento)
  const original = await e.crudo(ALMACEN_OPERACIONES, idOperacion)
  e.fabrica.fallarProximaEscritura()
  await expect(e.preparar()).rejects.toThrow()
  expect(await e.crudo(ALMACEN_OPERACIONES, idOperacion)).toEqual(original)
  expect(await e.crudo(ALMACEN_EVENTOS_SANITARIOS, operacionSanitaria)).toHaveProperty('payload')
  expect(await e.boveda.perfiles()).toEqual([])
  await e.preparar()
  expect(await e.crudo(ALMACEN_OPERACIONES, idOperacion)).not.toHaveProperty('payload')
})

it('rota la frase sin cambiar sobres, conserva el recibo protegido y rechaza la frase anterior', { timeout: 30_000 }, async () => {
  const e = await escenario()
  const copia = await e.preparar()
  await e.protegidos.guardarPendiente(ambito, alta)
  await e.protegidos.reclamarParaSincronizar(ambito, idOperacion, lease)
  const recibo = { operationId: idOperacion, animalId: idAnimal, resultado: 'APLICADO',
    versionCreada: 1, confirmadoEn: instante, advertencias: [] } as const
  await e.protegidos.finalizarSincronizacion(ambito, idOperacion, lease, { ...recibo, advertencias: [] })
  const antes = await e.crudo(ALMACEN_OPERACIONES, idOperacion)
  expect(antes).not.toHaveProperty('confirmacion')
  expect(antes).toHaveProperty('reciboProtegido')
  e.fabrica.fallarProximaEscritura()
  await expect(e.boveda.cambiarFrase(copia.perfil.clave, frase, nueva)).rejects.toThrow()
  e.custodia.bloquear(ambito)
  await e.boveda.desbloquear(copia.perfil.clave, frase)
  await e.boveda.cambiarFrase(copia.perfil.clave, frase, nueva)
  e.custodia.bloquear(ambito)
  expect(await e.crudo(ALMACEN_OPERACIONES, idOperacion)).toEqual(antes)
  await expect(e.boveda.desbloquear(copia.perfil.clave, frase)).rejects.toThrow()
  await e.boveda.desbloquear(copia.perfil.clave, nueva)
  expect((await e.protegidos.obtener(ambito, idOperacion))?.confirmacion).toEqual(recibo)
})

it('rechaza mover el sobre entre filas, ámbitos y tipos', async () => {
  const clave = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  const fila = { ...ambito, operationId: idOperacion, animalId: idAnimal, creadoEnLocal: instante,
    clave: 'original', contextoClave: 'actual', payload: alta, confirmacion: null }
  const sobre = await protegerRegistro(ALMACEN_OPERACIONES, fila, clave)
  await expect(abrirRegistro(ALMACEN_OPERACIONES, { ...sobre, operationId: uid(40) }, clave)).rejects.toThrow()
  await expect(abrirRegistro(ALMACEN_OPERACIONES, { ...sobre, ganaderiaId: uid(41) }, clave)).rejects.toThrow()
  await expect(abrirRegistro(ALMACEN_EVENTOS_SANITARIOS, sobre, clave)).rejects.toThrow()
  expect((await abrirRegistro(ALMACEN_OPERACIONES, sobre, clave)).payload).toEqual(alta)
})
