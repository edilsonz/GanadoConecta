import { useEffect, useState } from 'react'
import { AccionesCuenta, HistorialAdministrativo } from './GestionCuentas'
import { ModeracionPanel } from '../catalogo/ModeracionPanel'
import { ErrorSolicitudPrivada } from '../../shared/api/solicitudPrivada'
import { consultarEstadisticasPlataforma, listarUsuarios,
  type EstadisticasPlataforma, type FiltrosUsuarios, type PaginaUsuarios } from './administracionApi'
import './administracion.css'

const secciones = { resumen: 'Resumen', usuarios: 'Usuarios', moderacion: 'Moderación', auditoria: 'Auditoría' } as const
type Seccion = keyof typeof secciones
const inicial: FiltrosUsuarios = { buscar: '', estado: '' }
const fechaAlta = new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeZone: 'America/Lima' })

export function AdministracionPanel({ token, onSesionInvalida, onPermisoPerdido }: {
  token: string; onSesionInvalida: () => void; onPermisoPerdido: () => void
}) {
  const [seccion, setSeccion] = useState<Seccion>('resumen')
  const [puedeModerar, setPuedeModerar] = useState(false)
  const [filtro, setFiltro] = useState(inicial)
  const [consulta, setConsulta] = useState(inicial)
  const [pagina, setPagina] = useState<PaginaUsuarios>()
  const [estadisticas, setEstadisticas] = useState<EstadisticasPlataforma>()
  const [retorno, setRetorno] = useState<(string | undefined)[]>([])
  const [mensajeAccion, setMensajeAccion] = useState('')
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    if (seccion !== 'usuarios') return
    let vigente = true
    setPagina(undefined)
    setError('')
    listarUsuarios(token, consulta).then(datos => {
      if (vigente) setPagina(datos)
    }).catch(fallo => {
      if (!vigente) return
      if (fallo instanceof ErrorSolicitudPrivada && fallo.estado === 401) onSesionInvalida()
      else if (fallo instanceof ErrorSolicitudPrivada && fallo.estado === 403) onPermisoPerdido()
      else setError(fallo instanceof ErrorSolicitudPrivada && fallo.estado === 400
        ? 'Busca por UUID o correo completo.' : 'No se pudo consultar la lista de cuentas.')
    })
    return () => { vigente = false }
  }, [consulta, token, revision, onSesionInvalida, onPermisoPerdido, seccion])

  const [errorEstadisticas, setErrorEstadisticas] = useState(false)
  useEffect(() => {
    let vigente = true
    setEstadisticas(undefined)
    setErrorEstadisticas(false)
    consultarEstadisticasPlataforma(token).then(datos => {
      if (vigente) setEstadisticas(datos)
    }).catch(fallo => {
      if (!vigente) return
      if (fallo instanceof ErrorSolicitudPrivada && fallo.estado === 401) onSesionInvalida()
      else if (fallo instanceof ErrorSolicitudPrivada && fallo.estado === 403) onPermisoPerdido()
      else setErrorEstadisticas(true)
    })
    return () => { vigente = false }
  }, [token, revision, onSesionInvalida, onPermisoPerdido])

  return (
    <section className="project-section administracion" id="administracion" aria-labelledby="titulo-administracion">
      <header className="admin-encabezado">
        <div><p>Plataforma</p><h1 id="titulo-administracion">Administración</h1></div>
        <a href="#mis-ganaderias" className="button button-outline">Volver a mi espacio</a>
      </header>
      <nav className="admin-nav" aria-label="Secciones de administración">
        {(Object.keys(secciones) as Seccion[]).filter(s => s !== 'moderacion' || puedeModerar)
          .map(s => <button className="button button-outline" key={s} type="button" aria-current={s === seccion ? 'page' : undefined}
            onClick={() => setSeccion(s)}>{secciones[s]}</button>)}
      </nav>
      {mensajeAccion && <p role="status">{mensajeAccion}</p>}
      {seccion === 'resumen' && <section className="admin-stats" aria-label="Estadísticas de plataforma">
        {estadisticas ? <dl className="administracion-indicadores workspace-metrics">
          <div><dt>Cuentas totales</dt><dd>{estadisticas.cuentas}</dd></div>
          <div><dt>Cuentas activas</dt><dd>{estadisticas.cuentasActivas}</dd></div>
          <div><dt>Cuentas inactivas</dt><dd>{estadisticas.cuentas - estadisticas.cuentasActivas}</dd></div>
          <div><dt>Ganaderías totales</dt><dd>{estadisticas.ganaderias}</dd></div>
          <div><dt>Ganaderías activas</dt><dd>{estadisticas.ganaderiasActivas}</dd></div>
        </dl> : errorEstadisticas ? <p role="alert">No se pudieron cargar las estadísticas.</p>
          : <p role="status">Cargando estadísticas…</p>}
      </section>}

      {seccion === 'usuarios' && <section className="workspace-card admin-directory" aria-labelledby="admin-directory-title">
      <h2 id="admin-directory-title">Cuentas de usuario</h2>
      <form className="administracion-filtros" onSubmit={e => {
        e.preventDefault()
        setRetorno([])
        setConsulta({ ...filtro, buscar: filtro.buscar.trim() })
      }}>
        <label className="form-field">UUID o correo completo
          <input value={filtro.buscar} maxLength={254} onChange={e => setFiltro({ ...filtro, buscar: e.target.value })} />
        </label>
        <label className="form-field">Estado de cuenta
          <select value={filtro.estado} onChange={e => setFiltro({ ...filtro, estado: e.target.value as FiltrosUsuarios['estado'] })}>
            <option value="">Todos</option><option value="ACTIVO">Activa</option><option value="INACTIVO">Inactiva</option>
          </select>
        </label>
        <button className="button button-primary">Buscar cuentas</button>
      </form>

      {error && <p role="alert">{error}</p>}
      {(error || errorEstadisticas) && <button className="button button-outline" type="button"
        onClick={() => setRevision(n => n + 1)}>Reintentar consultas</button>}
      {pagina ? (pagina.items.length ? <ul className="administracion-lista" aria-label="Cuentas">
        {pagina.items.map(u => <li key={u.id}>
          <div><strong>{u.correo}</strong><small>{u.id}</small></div>
          <span className="access-badge">{u.estado === 'ACTIVO' ? 'Activa' : 'Inactiva'}</span>
          <div><span>Alta: {fechaAlta.format(new Date(u.creadoEn))}</span>
            <small>{u.administrador ? 'Administración de plataforma' : 'Cuenta de usuario'}</small></div>
          <AccionesCuenta usuario={u} token={token} onSesionInvalida={onSesionInvalida} onPermisoPerdido={onPermisoPerdido}
            actualizar={() => { setMensajeAccion('Acción aplicada y registrada.'); setRevision(n => n + 1) }} />
        </li>)}
      </ul> : <p>No se encontraron cuentas.</p>) : !error && <p role="status">Consultando cuentas…</p>}
      <div className="catalog-actions">
        {retorno.length > 0 && <button className="button button-outline" type="button" disabled={!pagina}
          onClick={() => { setConsulta({ ...consulta, cursor: retorno.at(-1) }); setRetorno(retorno.slice(0, -1)) }}>Anterior</button>}
        {pagina?.siguienteCursor && <button className="button button-outline" type="button"
          onClick={() => { setRetorno([...retorno, consulta.cursor]); setConsulta({ ...consulta, cursor: pagina.siguienteCursor! }) }}>
          Siguiente
        </button>}
      </div>
      </section>}
      {seccion === 'auditoria' && <HistorialAdministrativo token={token} revision={revision}
        onSesionInvalida={onSesionInvalida} onPermisoPerdido={onPermisoPerdido} />}
      <div hidden={seccion !== 'moderacion'}>
        <ModeracionPanel token={token} onSesionInvalida={onSesionInvalida} onAcceso={setPuedeModerar} />
      </div>
      {seccion === 'moderacion' && !puedeModerar && <p role="status">El permiso de moderación no está vigente.</p>}
    </section>
  )
}
