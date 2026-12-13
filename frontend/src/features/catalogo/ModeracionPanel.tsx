import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CampoContrasena } from '../../shared/ui/CampoContrasena'
import { mensajeReautenticacion } from '../../shared/api/mensajeReautenticacion'
import { ErrorSolicitudPrivada, solicitudPrivada } from '../../shared/api/solicitudPrivada'
import './catalogo.css'

type Reporte = { revisadoPor?: string; revisadoEn?: string; id: string; titulo: string; motivo: string; estado: string; estadoAnuncio: string }
const ruta = '/api/v1/moderacion/reportes'
const estados = { BORRADOR: 'Borradores', PUBLICADO: 'Publicados', PAUSADO: 'Pausados',
  RETIRADO: 'Retirados', CERRADO_VENTA: 'Cerrados por venta' }
type Inventario = { anuncios: { id: string; titulo: string; estado: keyof typeof estados }[];
  siguienteCursor: string | null; reportesHabilitados: boolean }

export function ModeracionPanel({ token, onSesionInvalida, onAcceso }: {
  token: string; onSesionInvalida: () => void; onAcceso?: (permitido: boolean) => void
}) {
  const [bandeja, setBandeja] = useState<{ token: string; lista: Reporte[] }>()
  const [abierto, setAbierto] = useState(false)
  const [estado, setEstado] = useState('')
  const [cursor, setCursor] = useState<string>()
  const [inventario, setInventario] = useState<Inventario>()
  const [errorInventario, setErrorInventario] = useState(false)
  const [revision, setRevision] = useState(0)
  const [mensaje, setMensaje] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const enCurso = useRef(false)
  const [retiro, setRetiro] = useState<Reporte>()
  const dialogo = useRef<HTMLDialogElement>(null)
  const botonRetiro = useRef<HTMLButtonElement>(null)

  useEffect(() => { if (retiro) dialogo.current?.showModal() }, [retiro])

  function cerrarRetiro() {
    dialogo.current?.close()
    setRetiro(undefined)
    botonRetiro.current?.focus()
  }

  function confirmarRetiro(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!retiro || enCurso.current) return
    const contrasena = new FormData(e.currentTarget).get('contrasena')
    if (typeof contrasena !== 'string' || !contrasena) return
    e.currentTarget.reset()
    void ejecutar(retiro.id, 'RETIRADO', contrasena)
  }
  const tokenActual = useRef(token)
  tokenActual.current = token

  useEffect(() => {
    let vigente = true
    void solicitudPrivada<Reporte[]>(ruta, token).then(lista => {
      if (vigente && Array.isArray(lista)) setBandeja({ token, lista })
    }).catch(error => {
      if (vigente && error instanceof ErrorSolicitudPrivada && error.estado === 401) onSesionInvalida()
    })
    return () => { vigente = false }
  }, [token, onSesionInvalida])

  useEffect(() => {
    setInventario(undefined)
    setErrorInventario(false)
    if (!abierto) return
    let vigente = true
    const query = new URLSearchParams()
    if (estado) query.set('estado', estado)
    if (cursor) query.set('cursor', cursor)
    void solicitudPrivada<Inventario>('/api/v1/moderacion/anuncios?' + query, token).then(datos => {
      if (vigente) setInventario(datos)
    }).catch(error => {
      if (!vigente) return
      if (error instanceof ErrorSolicitudPrivada && error.estado === 401) onSesionInvalida()
      if (error instanceof ErrorSolicitudPrivada && error.estado === 403) setBandeja(undefined)
      else setErrorInventario(true)
    })
    return () => { vigente = false }
  }, [abierto, estado, cursor, token, revision, onSesionInvalida])

  useEffect(() => { onAcceso?.(bandeja?.token === token) }, [bandeja, token, onAcceso])

  async function ejecutar(id?: string, decision?: 'RETIRADO'|'DESESTIMADO', contrasenaActual?: string) {
    if (enCurso.current) return
    enCurso.current = true
    setOcupado(true); setMensaje('')
    try {
      if (id) {
        const recurso = `${ruta}/${encodeURIComponent(id)}/revision`
        if (decision === 'RETIRADO') {
          const { autorizacion } = await solicitudPrivada<{ autorizacion: string }>(
            recurso + '/reautenticacion', token, 'POST', { contrasenaActual },
          )
          await solicitudPrivada(recurso, token, 'POST', { decision, autorizacion })
          cerrarRetiro()
        } else {
          await solicitudPrivada(recurso, token, 'POST', { decision })
        }
      }
      const lista = await solicitudPrivada<Reporte[]>(ruta, token)
      setRevision(n => n + 1)
      if (tokenActual.current === token && Array.isArray(lista)) setBandeja({ token, lista })
    } catch (error) {
      if (tokenActual.current !== token) return
      const detalle = mensajeReautenticacion(error)
      if (detalle) { setMensaje(detalle); return }
      const codigo = error instanceof ErrorSolicitudPrivada ? error.estado : 0
      if (codigo === 401 || codigo === 403) setBandeja(undefined)
      if (codigo === 401) onSesionInvalida()
      setMensaje(codigo === 409 ? 'El reporte ya fue revisado. Actualiza la bandeja.' : 'No se pudo consultar o actualizar la bandeja.')
    } finally { enCurso.current = false; setOcupado(false) }
  }
  if (bandeja?.token !== token) return null
  const { lista } = bandeja
  const revisados = lista.filter(r => r.estado !== 'PENDIENTE')
  const visibles = inventario?.reportesHabilitados ? lista : revisados
  return <details className="account-panel" onToggle={e => setAbierto(e.currentTarget.open)}>
    <summary>Moderación del catálogo</summary>
    {abierto && <section aria-label="Anuncios por estado">
      <label className="form-field">Estado del anuncio<select value={estado} onChange={e => {
        setEstado(e.target.value); setCursor(undefined)
      }}><option value="">Todos los estados</option>
        {Object.entries(estados).map(([clave, etiqueta]) => <option key={clave} value={clave}>{etiqueta}</option>)}
      </select></label>
      {inventario ? <>
        {inventario.anuncios.length ? <ul>{inventario.anuncios.map(a => <li className="moderacion-anuncio" key={a.id}>
          <strong>{a.titulo}</strong> <span className="access-badge" data-estado={a.estado}>{estados[a.estado]}</span></li>)}</ul> : <p>No hay anuncios con este estado.</p>}
        {cursor && <button className="button button-outline" type="button" onClick={() => setCursor(undefined)}>Volver al inicio</button>}
        {inventario.siguienteCursor && <button className="button button-outline" type="button"
          onClick={() => setCursor(inventario.siguienteCursor ?? undefined)}>Más anuncios</button>}
      </> : errorInventario ? <p role="alert">No se pudieron cargar los anuncios.</p> : <p role="status">Consultando anuncios…</p>}
    </section>}
    <button className="button button-outline" disabled={ocupado} type="button" onClick={() => void ejecutar()}>
      Actualizar reportes
    </button>
    {!retiro && mensaje && <p role="status">{mensaje}</p>}
    {visibles.length === 0 && <p>No hay reportes.</p>}
    <div className="catalog-grid">{visibles.map(reporte => <article className="reader-note" key={reporte.id}>
      <h3>{reporte.titulo}</h3><p>{reporte.motivo}</p><small>{reporte.estado} · {reporte.estadoAnuncio}</small>
      {reporte.revisadoPor && reporte.revisadoEn && <p>Decisión de {reporte.revisadoPor} · {
        new Date(reporte.revisadoEn).toLocaleString('es-PE', { timeZone: 'America/Lima' })}</p>}
      {reporte.estado === 'PENDIENTE' && <div className="catalog-actions">
        <button className="button button-outline" disabled={ocupado} type="button"
          onClick={() => void ejecutar(reporte.id,'DESESTIMADO')}>Desestimar</button>
        <button className="button button-primary" disabled={ocupado} type="button" onClick={e => {
          botonRetiro.current = e.currentTarget
          setMensaje('')
          setRetiro(reporte)
        }}>Retirar publicación</button>
      </div>}
    </article>)}</div>
    <dialog className="admin-confirmacion" ref={dialogo} aria-label="Confirmar retiro de publicación"
      onCancel={e => { e.preventDefault(); if (!enCurso.current) cerrarRetiro() }}>
      {retiro && <form className="animal-form" onSubmit={confirmarRetiro}>
        <h3>Retirar publicación</h3>
        <p><strong>{retiro.titulo}</strong> dejará de aparecer en el catálogo público.</p>
        <p><strong>Motivo del reporte</strong> {retiro.motivo}</p>
        <div className="form-field"><CampoContrasena id="clave-moderacion" etiqueta="Contraseña actual"
          name="contrasena" autoComplete="current-password" required maxLength={256} disabled={ocupado}/></div>
        {mensaje && <p role="alert">{mensaje}</p>}
        <div className="catalog-actions">
          <button className="button button-outline" type="button" autoFocus disabled={ocupado} onClick={cerrarRetiro}>Volver</button>
          <button className="button button-primary" disabled={ocupado}>Confirmar retiro</button>
        </div>
      </form>}
    </dialog>
  </details>
}
