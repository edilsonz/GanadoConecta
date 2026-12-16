import {
  cifrarBytes, cifrarJson, derivarClaveOffline, descifrarBytes, descifrarJson,
  type CifradoOffline,
} from './cifradoOffline'
import type { ContextoOffline } from './contextosOfflineDb'
import {
  abrirBaseOffline, ALMACEN_CONTEXTOS, ALMACEN_EVENTOS_SANITARIOS, ALMACEN_LLAVES_COLA, ALMACEN_OPERACIONES,
  INDICE_EVENTOS_SANITARIOS_CONTEXTO, INDICE_OPERACIONES_CONTEXTO, NOMBRE_BASE_OFFLINE,
} from './indexedDbOffline'

export type AmbitoCola = { usuarioId: string; ganaderiaId: string }
type OperacionTecnica = AmbitoCola & {
  operationId: string
  animalId: string
  eventId?: string
  clase?: string
  creadoEnLocal: string
}
type OperacionCruda = OperacionTecnica & {
  clave: string
  contextoClave: string
  payload?: unknown
  confirmacion?: unknown
  contenidoProtegido?: CifradoOffline
  reciboProtegido?: CifradoOffline | null
  formatoProtegido?: 1
}
type Perfil = AmbitoCola & CifradoOffline & {
  clave: string
  revision: string
  version: 1
  sal: Uint8Array<ArrayBuffer>
  creadoEn: string
  venceEn: string
}
export type MaterialCola = { perfil: Perfil; clave: CryptoKey; proteccion: CryptoKey }
type Material = MaterialCola
export type AlmacenCola = typeof ALMACEN_OPERACIONES | typeof ALMACEN_EVENTOS_SANITARIOS
export const ALMACENES_COLA = [ALMACEN_OPERACIONES, ALMACEN_EVENTOS_SANITARIOS] as const
type Migracion = { almacen: AlmacenCola; previas: OperacionCruda[]; protegidas: OperacionCruda[] }
export type CambioCustodia = { material: Material; revisionAnterior?: string; migraciones: Migracion[] }

export class ErrorCustodiaCola extends Error {
  constructor(readonly codigo: 'BLOQUEADA' | 'INTEGRA' | 'CAMBIO' | 'FRASE') {
    super(codigo)
  }
}

const cambiosCustodia = new EventTarget()
const materialesActivos = new WeakSet<MaterialCola>()
export function observarCustodia(cambio: () => void) {
  cambiosCustodia.addEventListener('cambio', cambio)
  return () => cambiosCustodia.removeEventListener('cambio', cambio)
}
export function observarBloqueoCustodia(bloqueo: (ambito?: AmbitoCola, usuarioId?: string) => void) {
  cambiosCustodia.addEventListener('bloqueo', evento => {
    const { ambito, usuarioId } = (evento as CustomEvent<{ ambito?: AmbitoCola; usuarioId?: string }>).detail
    bloqueo(ambito, usuarioId)
  })
}

const memorias = new WeakMap<IDBFactory, Map<string, Map<string, Material>>>()
const indices = { [ALMACEN_OPERACIONES]: INDICE_OPERACIONES_CONTEXTO,
  [ALMACEN_EVENTOS_SANITARIOS]: INDICE_EVENTOS_SANITARIOS_CONTEXTO }
const claveAmbito = (ambito: AmbitoCola) => ambito.usuarioId + ':' + ambito.ganaderiaId

function asociadosPerfil(s: Pick<Perfil, 'usuarioId' | 'ganaderiaId' | 'version' | 'revision' | 'creadoEn' | 'venceEn'>) {
  return ['ganadoconecta:llave-cola', s.version, s.usuarioId, s.ganaderiaId, s.revision, s.creadoEn, s.venceEn]
}

function asociadosOperacion(almacen: AlmacenCola, r: OperacionTecnica, campo: 'payload' | 'recibo') {
  return ['ganadoconecta:operacion', 1, almacen, campo, r.usuarioId, r.ganaderiaId, r.operationId,
    r.animalId, r.eventId ?? null, r.clase ?? null, r.creadoEnLocal]
}

function contextoHabilita(permiso: ContextoOffline | undefined, ambito: AmbitoCola, ahora: number): boolean {
  return Boolean(permiso && permiso.estado === 'VIGENTE'
    && (permiso.rol === 'PROPIETARIO' || permiso.rol === 'EDITOR')
    && claveAmbito(permiso) === claveAmbito(ambito)
    && ahora >= Date.parse(permiso.ultimoComprobadoEnCliente) && ahora < Date.parse(permiso.autorizadoHastaCliente))
}

function perfilVigente(perfil: Perfil, ahora: number): boolean {
  const creado = Date.parse(perfil.creadoEn)
  const vence = Date.parse(perfil.venceEn)
  return ahora >= creado && ahora < vence && vence - creado <= 168 * 3_600_000
}

function solicitud<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export class CustodiaColaOffline {
  constructor(private readonly factory = globalThis.indexedDB, private readonly nombre = NOMBRE_BASE_OFFLINE,
    private readonly reloj = () => Date.now()) {}

  private memoria() {
    let porBase = memorias.get(this.factory)
    if (!porBase) { porBase = new Map(); memorias.set(this.factory, porBase) }
    let porAmbito = porBase.get(this.nombre)
    if (!porAmbito) { porAmbito = new Map(); porBase.set(this.nombre, porAmbito) }
    return porAmbito
  }

  activar(cambio: CambioCustodia) {
    this.guardarEnMemoria(cambio.material)
  }

  bloquear(ambito?: AmbitoCola, usuarioId?: string) {
    if (!this.factory) return
    const memoria = this.memoria()
    const antes = memoria.size
    for (const [id, valor] of memoria) {
      if (ambito ? id === claveAmbito(ambito) : !usuarioId || valor.perfil.usuarioId === usuarioId) {
        materialesActivos.delete(valor)
        memoria.delete(id)
      }
    }
    cambiosCustodia.dispatchEvent(new CustomEvent('bloqueo', { detail: { ambito, usuarioId } }))
    if (memoria.size !== antes) cambiosCustodia.dispatchEvent(new Event('cambio'))
  }

  async material(ambito: AmbitoCola): Promise<Material | null> {
    if (!this.factory) return null
    const clave = claveAmbito(ambito)
    const material = this.memoria().get(clave)
    if (!material) return null
    const db = await abrirBaseOffline(this.factory, this.nombre)
    try {
      const tx = db.transaction([ALMACEN_CONTEXTOS, ALMACEN_LLAVES_COLA])
      const [contexto, perfil] = await Promise.all([
        solicitud<ContextoOffline | undefined>(tx.objectStore(ALMACEN_CONTEXTOS).get(clave)),
        solicitud<Perfil | undefined>(tx.objectStore(ALMACEN_LLAVES_COLA).get(clave)),
      ])
      const ahora = this.reloj()
      if (this.memoria().get(clave) === material && perfil?.revision === material.perfil.revision
        && contextoHabilita(contexto, ambito, ahora) && perfilVigente(material.perfil, ahora)) return material
      if (this.memoria().get(clave) === material) this.bloquear(ambito)
      return null
    } finally { db.close() }
  }

  async preparar(contexto: ContextoOffline, frase?: string, nuevaFrase?: string): Promise<CambioCustodia | undefined> {
    if (contexto.rol === 'LECTOR') {
      if (await this.hayLlave(contexto)) throw new ErrorCustodiaCola('BLOQUEADA')
      return undefined
    }
    const clave = claveAmbito(contexto)
    const db = await abrirBaseOffline(this.factory, this.nombre)
    let anterior: Perfil | undefined
    let pendientes: OperacionCruda[][]
    try {
      const tx = db.transaction([ALMACEN_LLAVES_COLA, ...ALMACENES_COLA])
      const [guardado, ...leidos] = await Promise.all([
        solicitud<Perfil | undefined>(tx.objectStore(ALMACEN_LLAVES_COLA).get(clave)),
        ...ALMACENES_COLA.map(almacen => solicitud<OperacionCruda[]>(
          tx.objectStore(almacen).index(indices[almacen]).getAll(clave))),
      ])
      anterior = guardado
      pendientes = leidos
    } finally { db.close() }
    const guardada = this.memoria().get(clave)
    const proteccionAnterior = anterior && (frase !== undefined
      ? await derivarClaveOffline(frase, anterior.sal)
      : guardada?.perfil.revision === anterior.revision ? guardada.proteccion : undefined)
    if ((anterior && !proteccionAnterior) || (!anterior && frase === undefined)) {
      throw new ErrorCustodiaCola('BLOQUEADA')
    }
    const materialCrudo = anterior && proteccionAnterior
      ? await this.abrirLlave(anterior, proteccionAnterior) : crypto.getRandomValues(new Uint8Array(32)).buffer
    try {
      const material = await crypto.subtle.importKey('raw', materialCrudo, 'AES-GCM', false, ['encrypt', 'decrypt'])
      const nuevo = {
        clave, usuarioId: contexto.usuarioId, ganaderiaId: contexto.ganaderiaId, version: 1 as const,
        revision: crypto.randomUUID(), creadoEn: contexto.observadoEnCliente, venceEn: contexto.autorizadoHastaCliente,
        sal: anterior && nuevaFrase === undefined ? anterior.sal : crypto.getRandomValues(new Uint8Array(16)),
      }
      if (anterior && (anterior.usuarioId !== nuevo.usuarioId || anterior.ganaderiaId !== nuevo.ganaderiaId)) {
        throw new ErrorCustodiaCola('INTEGRA')
      }
      const derivada = nuevaFrase === undefined && proteccionAnterior
        ? proteccionAnterior : await derivarClaveOffline(nuevaFrase ?? frase!, nuevo.sal)
      const sobre = await cifrarBytes(derivada, materialCrudo, asociadosPerfil(nuevo))
      const migraciones = await Promise.all(ALMACENES_COLA.map(async (almacen, i) => {
        const previas = pendientes[i].filter(registro => registro.formatoProtegido !== 1
          || Object.hasOwn(registro, 'payload') || Object.hasOwn(registro, 'confirmacion'))
        const protegidas = await Promise.all(previas.map(async registro => {
          if (!Object.hasOwn(registro, 'payload') || registro.formatoProtegido
            || registro.contextoClave !== clave || claveAmbito(registro) !== clave) {
            throw new ErrorCustodiaCola('INTEGRA')
          }
          const cifrado = await protegerRegistro(almacen, registro, material)
          const abierto = await abrirRegistro(almacen, cifrado, material)
          if (JSON.stringify(abierto.payload) !== JSON.stringify(registro.payload)
            || JSON.stringify(abierto.confirmacion ?? null) !== JSON.stringify(registro.confirmacion ?? null)) {
            throw new ErrorCustodiaCola('INTEGRA')
          }
          return cifrado
        }))
        return { almacen, previas, protegidas }
      }))
      return { material: { perfil: { ...nuevo, ...sobre }, clave: material, proteccion: derivada },
        revisionAnterior: anterior?.revision, migraciones }
    } finally { new Uint8Array(materialCrudo).fill(0) }
  }

  async desbloquear(ambito: AmbitoCola, frase: string): Promise<boolean> {
    const db = await abrirBaseOffline(this.factory, this.nombre)
    const clave = claveAmbito(ambito)
    let perfil: Perfil | undefined
    try {
      perfil = await solicitud(db.transaction(ALMACEN_LLAVES_COLA).objectStore(ALMACEN_LLAVES_COLA).get(clave))
    } finally { db.close() }
    if (!perfil) return false
    if (claveAmbito(perfil) !== clave || !perfilVigente(perfil, this.reloj())) throw new ErrorCustodiaCola('BLOQUEADA')
    const proteccion = await derivarClaveOffline(frase, perfil.sal)
    const bytes = await this.abrirLlave(perfil, proteccion)
    try {
      const material = await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt'])
      this.guardarEnMemoria({ perfil, clave: material, proteccion })
      if (!await this.material(ambito)) throw new ErrorCustodiaCola('BLOQUEADA')
      return true
    } finally { new Uint8Array(bytes).fill(0) }
  }

  private guardarEnMemoria(material: MaterialCola) {
    const memoria = this.memoria()
    const anterior = memoria.get(material.perfil.clave)
    if (anterior) materialesActivos.delete(anterior)
    materialesActivos.add(material)
    memoria.set(material.perfil.clave, material)
    cambiosCustodia.dispatchEvent(new Event('cambio'))
  }

  async hayLlave(ambito: AmbitoCola): Promise<boolean> {
    if (!this.factory) return false
    const db = await abrirBaseOffline(this.factory, this.nombre)
    try {
      return Boolean(await solicitud(db.transaction(ALMACEN_LLAVES_COLA).objectStore(ALMACEN_LLAVES_COLA).get(claveAmbito(ambito))))
    } finally { db.close() }
  }

  async estado(ambito: AmbitoCola): Promise<{ pendientes: number; antiguos: number }> {
    if (!this.factory) return { pendientes: 0, antiguos: 0 }
    const db = await abrirBaseOffline(this.factory, this.nombre)
    try {
      const tx = db.transaction([...ALMACENES_COLA])
      const registros = (await Promise.all(ALMACENES_COLA.map(almacen => solicitud(
        tx.objectStore(almacen).index(indices[almacen]).getAll(claveAmbito(ambito)))))).flat()
      return {
        pendientes: registros.filter(r => r.estado !== 'SINCRONIZADO' && !r.archivadaEnLocal).length,
        antiguos: registros.filter(r => r.formatoProtegido !== 1 || 'payload' in r || 'confirmacion' in r).length,
      }
    } finally { db.close() }
  }

  private async abrirLlave(perfil: Perfil, proteccion: CryptoKey): Promise<ArrayBuffer> {
    try {
      if (perfil.version !== 1 || perfil.sal.length !== 16 || perfil.iv.length !== 12) throw Error()
      const bytes = await descifrarBytes(proteccion, perfil, asociadosPerfil(perfil))
      if (bytes.byteLength !== 32) throw Error()
      return bytes
    } catch {
      throw new ErrorCustodiaCola('FRASE')
    }
  }

  // La comprobación y los put se ejecutan en la misma transacción que la actualización de fichas.
  aplicar(tx: IDBTransaction, cambio: CambioCustodia, completar: () => void, fallar: (error: Error) => void) {
    const perfil = cambio.material.perfil
    const llaves = tx.objectStore(ALMACEN_LLAVES_COLA)
    const anterior = llaves.get(perfil.clave)
    anterior.onsuccess = () => {
      if (anterior.result?.revision !== cambio.revisionAnterior) return fallar(new ErrorCustodiaCola('CAMBIO'))
      let restantes = cambio.migraciones.length
      for (const m of cambio.migraciones) {
        const cola = tx.objectStore(m.almacen)
        const lectura = cola.index(indices[m.almacen]).getAll(perfil.clave)
        lectura.onsuccess = () => {
          const actuales = (lectura.result as OperacionCruda[]).filter(r => r.formatoProtegido !== 1
            || Object.hasOwn(r, 'payload') || Object.hasOwn(r, 'confirmacion'))
          if (JSON.stringify(actuales) !== JSON.stringify(m.previas)) return fallar(new ErrorCustodiaCola('CAMBIO'))
          for (const registro of m.protegidas) cola.put(registro)
          restantes -= 1
          if (restantes === 0) {
            llaves.put(perfil)
            completar()
          }
        }
      }
    }
  }
}

export async function protegerRegistro<R extends OperacionCruda>(almacen: AlmacenCola, registro: R,
  clave: CryptoKey): Promise<R> {
  const { payload, confirmacion, ...metadata } = registro
  const [contenidoProtegido, reciboProtegido] = await Promise.all([
    cifrarJson(clave, payload, asociadosOperacion(almacen, registro, 'payload')),
    confirmacion == null ? null : cifrarJson(clave, confirmacion, asociadosOperacion(almacen, registro, 'recibo')),
  ])
  return { ...metadata, formatoProtegido: 1, contenidoProtegido, reciboProtegido } as R
}

export async function abrirRegistro<R extends OperacionCruda>(almacen: AlmacenCola, registro: R,
  clave: CryptoKey): Promise<R> {
  if (registro.formatoProtegido !== 1 || !registro.contenidoProtegido) throw new ErrorCustodiaCola('INTEGRA')
  const { contenidoProtegido, reciboProtegido, formatoProtegido: _formato, ...metadata } = registro
  const [payload, confirmacion] = await Promise.all([
    descifrarJson(clave, contenidoProtegido, asociadosOperacion(almacen, registro, 'payload')),
    reciboProtegido ? descifrarJson(clave, reciboProtegido, asociadosOperacion(almacen, registro, 'recibo')) : null,
  ])
  return { ...metadata, payload, confirmacion } as R
}

export const custodiaCola = new CustodiaColaOffline()

export function transaccionEscrituraCola(db: IDBDatabase, almacen: AlmacenCola, material?: MaterialCola | null) {
  return db.transaction(material ? [almacen, ALMACEN_CONTEXTOS, ALMACEN_LLAVES_COLA] : almacen, 'readwrite')
}

export function conContextoDeCola(tx: IDBTransaction, material: MaterialCola | null | undefined,
  ahora: () => Date, autorizado: () => void) {
  if (!material) {
    autorizado()
    return
  }
  const alcance = material.perfil
  const buscarContexto = tx.objectStore(ALMACEN_CONTEXTOS).get(alcance.clave)
  buscarContexto.onsuccess = () => {
    const contexto = buscarContexto.result as ContextoOffline | undefined
    const buscarLlave = tx.objectStore(ALMACEN_LLAVES_COLA).get(alcance.clave)
    buscarLlave.onsuccess = () => {
      const instante = ahora().getTime()
      if (!materialesActivos.has(material) || buscarLlave.result?.revision !== alcance.revision
        || !contextoHabilita(contexto, alcance, instante) || !perfilVigente(alcance, instante)) tx.abort()
      else autorizado()
    }
  }
}

export function cifrarReciboCola(almacen: AlmacenCola, registro: OperacionTecnica,
  recibo: unknown, material: MaterialCola) {
  return cifrarJson(material.clave, recibo, asociadosOperacion(almacen, registro, 'recibo'))
}
