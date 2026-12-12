import type { Animal, PaginaAnimales } from '../features/ganado/animalesApi'
import type { ContextoOffline } from './contextosOfflineDb'
import { AlmacenContextosOfflineIndexedDb } from './contextosOfflineDb'
import { abrirBaseOffline, ALMACEN_CONTEXTOS, ALMACEN_FICHAS_PREPARADAS } from './indexedDbOffline'

export type FichaBasica = Pick<Animal, 'animalId' | 'version' | 'nombre' | 'sexo' | 'categoria' |
  'raza' | 'fechaNacimiento' | 'areteFrente' | 'estado'>
export type CopiaPreparada = { fecha: string; fichas: FichaBasica[]; bytes: number }

export class AlmacenFichasPreparadas {
  private readonly contextos: AlmacenContextosOfflineIndexedDb

  constructor(private readonly factory = globalThis.indexedDB, private readonly nombre?: string,
    private readonly ahora = () => new Date()) {
    this.contextos = new AlmacenContextosOfflineIndexedDb({ indexedDB: factory, nombreBase: nombre, ahora })
  }

  async guardar(contexto: ContextoOffline, pagina: PaginaAnimales): Promise<CopiaPreparada> {
    const fichas = pagina.items.filter(a => a.ganaderiaId === contexto.ganaderiaId).slice(0, 30)
      .map(({ animalId, version, nombre, sexo, categoria, raza, fechaNacimiento, areteFrente, estado }) =>
        ({ animalId, version, nombre, sexo, categoria, raza, fechaNacimiento, areteFrente, estado }))
    const datos = { fecha: pagina.consultadoEn, fichas }
    const copia = { ...datos, bytes: new TextEncoder().encode(JSON.stringify(datos)).byteLength }
    await this.operar(contexto.usuarioId, contexto.ganaderiaId, { copia, validada: contexto.validadoEnServidor })
    return copia
  }

  async obtener(usuarioId: string, ganaderiaId: string): Promise<CopiaPreparada | null> {
    const permiso = await this.contextos.evaluarEscritura(usuarioId, ganaderiaId)
    if (permiso.resultado !== 'AUTORIZADA_ESCRITURA' && permiso.resultado !== 'SOLO_LECTURA') return null
    return this.operar(usuarioId, ganaderiaId)
  }

  private async operar(usuarioId: string, ganaderiaId: string,
    escritura?: { copia: CopiaPreparada; validada: string }): Promise<CopiaPreparada | null> {
    const db = await abrirBaseOffline(this.factory, this.nombre)
    const clave = usuarioId + ':' + ganaderiaId
    try {
      return await new Promise<CopiaPreparada | null>((resolve, reject) => {
        let resultado: CopiaPreparada | null = null
        const tx = db.transaction([ALMACEN_CONTEXTOS, ALMACEN_FICHAS_PREPARADAS], escritura ? 'readwrite' : 'readonly')
        tx.oncomplete = () => resolve(resultado)
        tx.onabort = () => reject(tx.error ?? new Error('Copia offline no autorizada'))
        const permiso = tx.objectStore(ALMACEN_CONTEXTOS).get(clave)
        permiso.onsuccess = () => {
          const contexto = permiso.result as ContextoOffline | undefined
          const ahora = this.ahora().getTime()
          if (!contexto || contexto.estado !== 'VIGENTE'
            || !(ahora >= Date.parse(contexto.ultimoComprobadoEnCliente) && ahora < Date.parse(contexto.autorizadoHastaCliente))
            || (escritura && escritura.validada !== contexto.validadoEnServidor)) {
            if (escritura) tx.abort()
            return
          }
          const almacen = tx.objectStore(ALMACEN_FICHAS_PREPARADAS)
          if (escritura) almacen.put({ clave, copia: escritura.copia })
          else {
            const solicitud = almacen.get(clave)
            solicitud.onsuccess = () => { resultado = solicitud.result?.copia ?? null }
          }
        }
      })
    } finally {
      db.close()
    }
  }
}
