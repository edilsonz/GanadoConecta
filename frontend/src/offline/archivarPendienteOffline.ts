import type { ContextoOffline } from './contextosOfflineDb'
import { abrirBaseOffline, ALMACEN_CONTEXTOS, ALMACEN_EVENTOS_SANITARIOS, ALMACEN_OPERACIONES } from './indexedDbOffline'
import type { AmbitoOperacionLocal, EstadoOperacionLocal } from './operacionesPendientesDb'

type RegistroCancelable = AmbitoOperacionLocal & {
  estado: EstadoOperacionLocal
  operationId: string
  leaseId: string | null
  confirmacion: unknown
  archivadaEnLocal?: string
  ultimoError: string | null
}

// Preserva el sobre, el recibo y el estado bloqueado que entienden versiones anteriores de la PWA.
export async function archivarPendienteOffline(ambito: AmbitoOperacionLocal, operationId: string,
  tipo: 'animal' | 'sanidad', factory = globalThis.indexedDB, ahora = () => new Date()): Promise<boolean> {
  const db = await abrirBaseOffline(factory)
  const almacen = tipo === 'animal' ? ALMACEN_OPERACIONES : ALMACEN_EVENTOS_SANITARIOS
  const clave = ambito.usuarioId + ':' + ambito.ganaderiaId
  try {
    return await new Promise<boolean>((resolve, reject) => {
      let archivado = false
      const tx = db.transaction([ALMACEN_CONTEXTOS, almacen], 'readwrite')
      tx.oncomplete = () => resolve(archivado)
      tx.onabort = () => reject(tx.error)
      const permiso = tx.objectStore(ALMACEN_CONTEXTOS).get(clave)
      permiso.onsuccess = () => {
        const contexto = permiso.result as ContextoOffline | undefined
        const instante = ahora()
        const tiempo = instante.getTime()
        if (!contexto || contexto.usuarioId !== ambito.usuarioId || contexto.ganaderiaId !== ambito.ganaderiaId
          || contexto.estado !== 'VIGENTE' || (contexto.rol !== 'PROPIETARIO' && contexto.rol !== 'EDITOR')
          || !(tiempo >= Date.parse(contexto.ultimoComprobadoEnCliente) && tiempo < Date.parse(contexto.autorizadoHastaCliente))) return
        const cola = tx.objectStore(almacen)
        const consulta = cola.get(clave + ':' + operationId)
        consulta.onsuccess = () => {
          const actual = consulta.result as RegistroCancelable | undefined
          if (!actual || actual.usuarioId !== ambito.usuarioId || actual.ganaderiaId !== ambito.ganaderiaId
            || actual.operationId !== operationId || actual.leaseId || actual.confirmacion || actual.archivadaEnLocal
            || (actual.estado !== 'CONFLICTO'
              && !(actual.estado === 'RECHAZADO' && actual.ultimoError === 'VALIDACION'))) return
          cola.put({ ...actual, archivadaEnLocal: instante.toISOString() }).onsuccess = () => { archivado = true }
        }
      }
    })
  } finally {
    db.close()
  }
}
