import { useEffect, useRef, useState, type FormEvent } from 'react'
import { bovedaFichas, ErrorBovedaFichas, tituloFichaPreparada, type AccesoFichas, type PerfilFichas } from '../../offline/bovedaFichasOffline'
import { custodiaCola, ErrorCustodiaCola } from '../../offline/custodiaColaOffline'
import { PesoOfflinePreparado } from './PesoOfflinePreparado'
import type { EstadoOperacionLocal } from '../../offline/operacionesPendientesDb'
import { listarPendientesAutorizados } from '../../offline/registroAnimalesOffline'
import { listarEventosSanitariosPendientesAutorizados } from '../../offline/registroSanidadOffline'
import { VacunacionesPanel } from '../sanidad/VacunacionesPanel'
import { HistorialSanitarioPanel } from '../sanidad/HistorialSanitarioPanel'
import { AltaOfflinePreparada } from './AltaOfflinePreparada'
import { useProteccionActualizacionPwa } from '../../pwa/pwaActividad'
import { bloqueoTrasSalidaOffline, MARCA_CIERRE_PENDIENTE } from '../cuenta/AccesoCuenta'
import '../../estilos/historiales.css'
import './espacioAnimales.css'

export const fechaCopiaOffline = new Intl.DateTimeFormat('es-PE', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Lima',
})

export function errorCopiaOffline(error: unknown): string {
  if (error instanceof ErrorBovedaFichas) {
    switch (error.codigo) {
      case 'ESPERA': return 'Espera 30 segundos antes de volver a intentarlo.'
      case 'AUTORIZACION': return 'La autorización local venció, cambió o el reloj es inconsistente. Conéctate para verificar el acceso.'
      case 'FRASE_O_COPIA': return 'El código o la frase no coincide, o la copia ya no se puede leer.'
      case 'FRASE_DEBIL': return 'Usa entre 24 y 256 caracteres y al menos cinco palabras elegidas al azar.'
      case 'CAMBIO_CONCURRENTE': return 'La copia cambió en otra pestaña. Vuelve a abrirla.'
      case 'NO_DISPONIBLE': return 'La copia privada ya no está disponible.'
      case 'BLOQUEADA': return 'La copia está bloqueada. Introduce tu código o frase local.'
    }
  }
  if (error instanceof ErrorCustodiaCola && error.codigo === 'FRASE') return 'El código o la frase original no coincide. Las operaciones cifradas se conservaron.'
  if (error instanceof ErrorCustodiaCola && error.codigo === 'BLOQUEADA') return 'La cola privada está bloqueada. Verifica el permiso de escritura con conexión.'
  if (error instanceof ErrorCustodiaCola && error.codigo === 'CAMBIO') return 'La cola cambió en otra pestaña. Vuelve a intentarlo.'
  return 'No se pudo acceder al almacenamiento local. Comprueba el espacio y los permisos del navegador.'
}

export function DesbloqueoOffline({ ambito }: { ambito?: string }) {
  const [perfiles, setPerfiles] = useState<PerfilFichas[]>([])
  const [cargando, setCargando] = useState(true)
  const [clavePerfil, setClavePerfil] = useState('')
  const [frase, setFrase] = useState('')
  const [acceso, setAcceso] = useState<AccesoFichas>()
  const [error, setError] = useState('')
  const [cierra, setCierra] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const [fichaId, setFichaId] = useState('')
  const [nuevaConsulta, setNuevaConsulta] = useState(0)
  const [pendientes, setPendientes] = useState<{ id: string; etiqueta: string; estado: EstadoOperacionLocal }[]>([])
  const titulo = useRef<HTMLHeadingElement>(null)
  const campoFrase = useRef<HTMLInputElement>(null)
  const enCurso = useRef(false)
  const generacion = useRef(0)
  useProteccionActualizacionPwa('desbloquear-fichas:' + (ambito ?? 'inicio'), 'FORMULARIO', Boolean(frase || ocupado))

  function bloquear(mensaje = '') {
    generacion.current += 1
    if (acceso) custodiaCola.bloquear(acceso.perfil)
    setAcceso(undefined)
    setFrase('')
    setBusqueda('')
    setFichaId('')
    setPendientes([])
    setError(mensaje)
    requestAnimationFrame(() => campoFrase.current?.focus())
  }

  useEffect(() => {
    let vigente = true
    function alCambiarSalida(e: StorageEvent) {
      if (e.key !== MARCA_CIERRE_PENDIENTE && e.key !== null) return
      if (bloqueoTrasSalidaOffline()) {
        setCierra(true)
        custodiaCola.bloquear()
        bloquear('Conéctate para completar el cierre de sesión.')
      }
    }
    window.addEventListener('storage', alCambiarSalida)
    setCierra(bloqueoTrasSalidaOffline())
    const actual = generacion.current
    void bovedaFichas.perfiles().then(async datos => {
      if (!vigente || actual !== generacion.current) return
      const visibles = ambito ? datos.filter(item => item.clave === ambito) : datos
      setPerfiles(visibles)
      setClavePerfil(visibles[0]?.clave ?? '')
      if (ambito && !bloqueoTrasSalidaOffline()) {
        const memoria = await bovedaFichas.abrirEnEstaPestana(ambito)
        if (vigente && actual === generacion.current && !bloqueoTrasSalidaOffline()) setAcceso(memoria)
      }
    }).catch(error => { if (vigente) setError(errorCopiaOffline(error)) })
      .finally(() => { if (vigente) setCargando(false) })
    return () => {
      vigente = false
      generacion.current += 1
      window.removeEventListener('storage', alCambiarSalida)
    }
  }, [ambito])

  useEffect(() => {
    if (!acceso) return
    let activo = true
    const comprobar = async () => {
      const vigente = !bloqueoTrasSalidaOffline() && await bovedaFichas.vigente(acceso.perfil)
      if (activo && !vigente) bloquear('La copia se bloqueó. Comprueba el plazo o vuelve a verificar el acceso con conexión.')
    }
    const comprobacion = window.setInterval(() => void comprobar(), 2000)
    document.addEventListener('visibilitychange', comprobar)
    window.addEventListener('pageshow', comprobar)
    titulo.current?.focus()
    return () => {
      activo = false
      window.clearInterval(comprobacion)
      document.removeEventListener('visibilitychange', comprobar)
      window.removeEventListener('pageshow', comprobar)
    }
  }, [acceso])

  useEffect(() => {
    if (!acceso?.puedeEscribir) return
    let activo = true
    Promise.all([listarPendientesAutorizados(acceso.perfil), listarEventosSanitariosPendientesAutorizados(acceso.perfil)])
      .then(([animales, eventos]) => {
        if (!activo) return
        setPendientes([
          ...animales.operaciones.map(r => ({ id: r.operationId, etiqueta: r.payload.nombre || r.payload.areteFrente || 'Alta provisional', estado: r.estado })),
          ...eventos.operaciones.map(r => ({ id: r.operationId, etiqueta: 'tipo' in r.payload && r.payload.tipo === 'REGISTRAR_PESO'
            ? `Pesaje de ${r.payload.kilos} kg` : 'Evento sanitario', estado: r.estado })),
        ])
      }).catch(() => { if (activo) setError('No se pudo consultar la cola protegida. Los originales se conservan.') })
    return () => { activo = false }
  }, [acceso, nuevaConsulta])

  async function desbloquear(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (enCurso.current || !clavePerfil || !frase || bloqueoTrasSalidaOffline()) return
    const actual = generacion.current
    enCurso.current = true
    setOcupado(true)
    setError('')
    setFrase('')
    try {
      const datos = await bovedaFichas.desbloquear(clavePerfil, frase)
      if (actual === generacion.current && !bloqueoTrasSalidaOffline()) setAcceso(datos)
      else custodiaCola.bloquear(datos.perfil)
    } catch (error) {
      if (actual === generacion.current) setError(errorCopiaOffline(error))
    } finally {
      enCurso.current = false
      setOcupado(false)
    }
  }

  const consulta = busqueda.trim().toLocaleLowerCase('es-PE')
  const fichas = acceso?.copia.fichas.filter(item => [tituloFichaPreparada(item), item.raza, item.areteFrente]
    .some(campo => campo?.toLocaleLowerCase('es-PE').includes(consulta)))
  const ficha = fichas?.find(item => item.animalId === fichaId)

  return <section className="offline-preparation gc-copia-offline gc-desbloqueo-offline" aria-label="Consulta privada sin conexión">
    <h4 ref={titulo} tabIndex={-1}>{acceso ? 'Fichas disponibles sin conexión' : 'Desbloquear fichas sin conexión'}</h4>
    {error && <p role="alert">{error}</p>}
    {cargando ? <p role="status">Comprobando copias en este dispositivo…</p> :
      cierra ? <p>Recupera la conexión para completar el cierre de sesión antes de abrir una copia.</p> :
      acceso ? <>
        <p>{acceso.nombreGanaderia} · {acceso.puedeEscribir ? 'Trabajo local' : 'Solo consulta'} · Hasta {fechaCopiaOffline.format(new Date(acceso.perfil.venceEn))}</p>
        <button type="button" className="button button-outline" onClick={() => bloquear()}>Bloquear fichas</button>
        <label className="form-field">Buscar en fichas preparadas
          <input type="search" value={busqueda} onChange={e => setBusqueda(e.target.value)} /></label>
        {fichas?.length ? <ul className="gc-copia-fichas">{fichas.map(item => <li key={item.animalId}>
          <button type="button" className="button button-outline" aria-expanded={fichaId === item.animalId}
            onClick={() => setFichaId(item.animalId)}>{tituloFichaPreparada(item)}</button></li>)}</ul> :
          <p>No hay coincidencias en la copia.</p>}
        {ficha && <div className="gc-ficha-grupo"><h5>{tituloFichaPreparada(ficha)}</h5><dl>
          <dt>Sexo</dt><dd>{ficha.sexo === 'HEMBRA' ? 'Hembra' : 'Macho'}</dd>
          <dt>Raza</dt><dd>{ficha.raza || 'Sin registrar'}</dd>
          <dt>Categoría</dt><dd>{ficha.categoria?.toLocaleLowerCase('es-PE') || 'Sin registrar'}</dd>
          <dt>Arete</dt><dd>{ficha.areteFrente || 'Sin registrar'}</dd>
          <dt>Estado al preparar</dt><dd>{ficha.estado === 'VENDIDO' ? 'Vendido' : 'Activo'}</dd>
        </dl></div>}
          {acceso.puedeEscribir && <>
          {pendientes.length > 0 && <section aria-label="Pendientes locales cifrados">
            <h5>Pendientes en este dispositivo</h5>
            <ul>{pendientes.map(r => <li key={r.id}>{r.etiqueta} · {{
              PENDIENTE: 'Pendiente de sincronización', SINCRONIZANDO: 'Resultado remoto por confirmar',
              ERROR_REINTENTABLE: 'Reintento pendiente', REQUIERE_SESION: 'Requiere sesión',
              RECHAZADO: 'Rechazado', CONFLICTO: 'Conflicto', SINCRONIZADO: 'Confirmado',
            }[r.estado] ?? 'Pendiente de revisión'}</li>)}</ul>
          </section>}
          <AltaOfflinePreparada ambito={acceso.perfil} onGuardado={() => setNuevaConsulta(n => n + 1)} />
          <PesoOfflinePreparado acceso={acceso} onGuardado={() => setNuevaConsulta(n => n + 1)} />
          {ficha?.estado === 'ACTIVO' && <details className="gc-alta-local-reabierta" key={ficha.animalId}>
            <summary>Registrar sanidad para {tituloFichaPreparada(ficha)}</summary>
            <VacunacionesPanel soloLocal puedeEscribir usuarioId={acceso.perfil.usuarioId}
              ganaderiaId={acceso.perfil.ganaderiaId} animalId={ficha.animalId} onPendientesLocalesChange={() => setNuevaConsulta(n => n + 1)} />
            <HistorialSanitarioPanel soloLocal puedeEscribir usuarioId={acceso.perfil.usuarioId}
              ganaderiaId={acceso.perfil.ganaderiaId} animalId={ficha.animalId} onPendientesLocalesChange={() => setNuevaConsulta(n => n + 1)} />
          </details>}
        </>}
      </> : perfiles.length > 0 ? <form onSubmit={desbloquear}>
        <p>Usa el código o la frase que guardaste al preparar este dispositivo. Necesitas conexión para sincronizar.</p>
        {perfiles.length > 1 && <label className="form-field">Copia preparada
          <select value={clavePerfil} onChange={e => { setClavePerfil(e.target.value); setFrase(''); setError('') }}>
            {perfiles.map((item, i) => <option key={item.clave} value={item.clave}>Copia {i + 1}</option>)}
          </select></label>}
        <label className="form-field">Código o frase de acceso local
          <input ref={campoFrase} type="password" autoComplete="off" maxLength={512} value={frase}
            onChange={e => setFrase(e.target.value)} required disabled={ocupado}/></label>
        <button className="button button-primary" disabled={ocupado || !frase}>{ocupado ? 'Desbloqueando…' : 'Desbloquear fichas'}</button>
      </form> : <p>No hay fichas cifradas preparadas en este perfil. Conéctate y selecciona las que necesitas en Mi ganado.</p>}
  </section>
}
