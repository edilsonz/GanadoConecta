// @vitest-environment node
import { expect, it } from 'vitest'
import type { Animal } from '../features/ganado/animalesApi'
import { FabricaIndexedDbFalsa } from '../test/indexedDbFalso'
import { BovedaFichasOffline, generarCodigoOffline } from './bovedaFichasOffline'
import { CustodiaColaOffline } from './custodiaColaOffline'
import { AlmacenContextosOfflineIndexedDb } from './contextosOfflineDb'
import { abrirBaseOffline, ALMACEN_FICHAS_PREPARADAS, ALMACEN_OPERACIONES } from './indexedDbOffline'

const usuarioId = '00000000-0000-4000-8000-000000000001'
const ganaderiaId = '00000000-0000-4000-8000-000000000002'
const animalId = '00000000-0000-4000-8000-000000000003'
const clave = usuarioId + ':' + ganaderiaId
const frase = 'arado ichu regadío sierra amanecer'
const otraFrase = 'arroyo quinua ladera cactus retama'
const inicio = '2026-12-12T12:00:00Z'
const animal = { animalId, ganaderiaId, nombre: 'FICHA PRIVADA', sexo: 'HEMBRA', estado: 'ACTIVO',
  version: 1, observaciones: 'NOTA EXCLUIDA', fotoPrincipalId: 'FOTO EXCLUIDA' } as Animal

async function entorno(secreto = frase, rol: 'LECTOR' | 'PROPIETARIO' = 'LECTOR') {
  const fabrica = new FabricaIndexedDbFalsa()
  let hora = new Date(inicio)
  const ahora = () => hora
  const contextos = new AlmacenContextosOfflineIndexedDb({ indexedDB: fabrica.factory, ahora })
  const contexto = await contextos.guardarValidacion({ usuarioId, ganaderiaId, rol, estado: 'ACTIVA', validadoEn: inicio })
  const reabrir = () => new BovedaFichasOffline(fabrica.factory, undefined, ahora)
  const boveda = reabrir()
  await boveda.preparar(contexto, 'Finca privada', inicio, [animal], secreto)
  async function leer(almacen: string, key: string): Promise<Record<string, unknown>> {
    const db = await abrirBaseOffline(fabrica.factory)
    try {
      return await new Promise((resolve, reject) => {
        const consulta = db.transaction(almacen).objectStore(almacen).get(key)
        consulta.onsuccess = () => resolve(consulta.result)
        consulta.onerror = () => reject(consulta.error)
      })
    } finally { db.close() }
  }
  async function escribir(almacen: string, datos: unknown) {
    const db = await abrirBaseOffline(fabrica.factory)
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(almacen, 'readwrite')
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
        tx.objectStore(almacen).put(datos)
      })
    } finally { db.close() }
  }
  return { contextos, contexto, reabrir, boveda, escribir, leer, fabrica,
    reloj: (iso: string) => { hora = new Date(iso) } }
}

it('prepara con un código generado y reutiliza el desbloqueo del ámbito hasta bloquearlo', async () => {
  const codigo = generarCodigoOffline()
  expect(codigo).toMatch(/^[a-f0-9]{8}(?:-[a-f0-9]{8}){4}$/)
  const { boveda, contexto, fabrica, reabrir, leer } = await entorno(codigo, 'PROPIETARIO')
  await expect(boveda.cambiarFrase(clave, codigo, '00000000-00000000-00000000-00000000-00000000'))
    .rejects.toMatchObject({ codigo: 'FRASE_DEBIL' })
  await expect(boveda.abrirEnEstaPestana(clave)).resolves.toMatchObject({ puedeEscribir: true })
  await boveda.preparar(contexto, 'Finca privada', inicio, [{ ...animal, nombre: 'Actualizada' }])
  expect(JSON.stringify(await leer(ALMACEN_FICHAS_PREPARADAS, clave))).not.toContain(codigo)
  new CustodiaColaOffline(fabrica.factory).bloquear({ usuarioId, ganaderiaId })
  await expect(boveda.abrirEnEstaPestana(clave)).resolves.toBeUndefined()
  await expect(reabrir().desbloquear(clave, codigo)).resolves.toMatchObject({
    puedeEscribir: true, copia: { fichas: [expect.objectContaining({ nombre: 'Actualizada' })] },
  })
})

it('reabre la copia cifrada sin exponer nombres, frases ni claves en IndexedDB', async () => {
  const { leer, reabrir } = await entorno()
  const almacenado = await leer(ALMACEN_FICHAS_PREPARADAS, clave)
  expect(Object.keys(almacenado).sort()).toEqual(
    ['cifrado', 'clave', 'creadaEn', 'ganaderiaId', 'iv', 'revision', 'sal', 'usuarioId', 'venceEn', 'version'].sort())
  expect(almacenado.cifrado).toBeInstanceOf(ArrayBuffer)
  const boveda = reabrir()
  await expect(boveda.desbloquear(clave, otraFrase)).rejects.toMatchObject({ codigo: 'FRASE_O_COPIA' })
  const abierto = await boveda.desbloquear(clave, frase)
  expect(abierto.copia.fichas).toEqual([expect.objectContaining({ nombre: 'FICHA PRIVADA', animalId })])
  expect(JSON.stringify(abierto)).not.toContain('EXCLUIDA')
})

it('autentica el ámbito y los metadatos junto con el contenido', async () => {
  const { leer, escribir, reabrir, contextos } = await entorno()
  const otra = '00000000-0000-4000-8000-000000000009'
  await contextos.guardarValidacion({ usuarioId: otra, ganaderiaId, rol: 'LECTOR', estado: 'ACTIVA', validadoEn: inicio })
  const cambiado = otra + ':' + ganaderiaId
  await escribir(ALMACEN_FICHAS_PREPARADAS, { ...await leer(ALMACEN_FICHAS_PREPARADAS, clave),
    clave: cambiado, usuarioId: otra })
  await expect(reabrir().desbloquear(cambiado, frase)).rejects.toMatchObject({ codigo: 'FRASE_O_COPIA' })
})

it('conserva el original ante fallos al cambiar la frase y rota el sobre con una escritura válida', { timeout: 30_000 }, async () => {
  const { leer, boveda, fabrica } = await entorno()
  const original = await leer(ALMACEN_FICHAS_PREPARADAS, clave)
  fabrica.fallarProximaEscritura()
  await expect(boveda.cambiarFrase(clave, frase, otraFrase)).rejects.toThrow()
  expect(await leer(ALMACEN_FICHAS_PREPARADAS, clave)).toEqual(original)
  await boveda.cambiarFrase(clave, frase, otraFrase)
  const actual = await leer(ALMACEN_FICHAS_PREPARADAS, clave)
  expect(actual.sal).not.toEqual(original.sal)
  expect(actual.iv).not.toEqual(original.iv)
  await expect(boveda.desbloquear(clave, frase)).rejects.toMatchObject({ codigo: 'FRASE_O_COPIA' })
  expect((await boveda.desbloquear(clave, otraFrase)).copia.fichas[0].animalId).toBe(animalId)
})

it('bloquea al vencer, al observar un retroceso y al revocar sin alterar un pendiente anterior', async () => {
  const { contextos, reloj, boveda, leer, escribir } = await entorno()
  const pendiente = { clave: 'anterior', operationId: 'anterior', payload: { animalId } }
  await escribir(ALMACEN_OPERACIONES, pendiente)
  reloj('2026-12-12T11:59:59Z')
  await expect(boveda.desbloquear(clave, frase)).rejects.toMatchObject({ codigo: 'AUTORIZACION' })
  expect(await leer(ALMACEN_FICHAS_PREPARADAS, clave)).toBeDefined()
  reloj('2026-12-19T12:00:00Z')
  await expect(boveda.desbloquear(clave, frase)).rejects.toMatchObject({ codigo: 'AUTORIZACION' })
  await contextos.bloquearAcceso(usuarioId, ganaderiaId)
  expect(await leer(ALMACEN_FICHAS_PREPARADAS, clave)).toBeUndefined()
  expect(await leer(ALMACEN_OPERACIONES, 'anterior')).toEqual(pendiente)
})
