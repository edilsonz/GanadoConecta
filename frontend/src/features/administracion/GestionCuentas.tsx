import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CampoContrasena } from '../../shared/ui/CampoContrasena'
import { mensajeReautenticacion } from '../../shared/api/mensajeReautenticacion'
import { ErrorSolicitudPrivada } from '../../shared/api/solicitudPrivada'
import { cambiarCuenta, consultarAcciones, type AccionCuenta, type AuditoriaCuenta, type UsuarioAdministrado } from './administracionApi'

const acciones = {
  SUSPENDER: 'Suspender cuenta', REACTIVAR: 'Reactivar cuenta',
  CONCEDER_ADMIN: 'Conceder administración', REVOCAR_ADMIN: 'Revocar administración',
}
const consecuencias = {
  SUSPENDER: 'Se cerrarán sus sesiones y la cuenta quedará inactiva. Se conservan sus ganaderías e historiales.',
  REACTIVAR: 'Podrá iniciar una sesión nueva. Las sesiones y membresías que fueron revocadas siguen revocadas.',
  CONCEDER_ADMIN: 'La cuenta podrá consultar y gestionar cuentas de plataforma. Los permisos de ganadería y moderación siguen siendo independientes.',
  REVOCAR_ADMIN: 'La cuenta perderá el acceso a administración en la siguiente solicitud. Conservará sus otros permisos vigentes.',
}
const fecha = new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Lima' })
type Acceso = { token: string; onSesionInvalida: () => void; onPermisoPerdido: () => void }

function manejarAcceso(error: unknown, p: Acceso) {
  if (error instanceof ErrorSolicitudPrivada) {
    if (error.estado === 401) p.onSesionInvalida()
    if (error.estado === 403) p.onPermisoPerdido()
    if (error.estado === 409) return 'La acción ya no está disponible o dejaría la plataforma sin un administrador activo.'
  }
  return 'No se pudo completar la solicitud. Actualiza antes de volver a intentar.'
}

export function AccionesCuenta(p: Acceso & { usuario: UsuarioAdministrado; actualizar: () => void }) {
  const [accion, setAccion] = useState<AccionCuenta | ''>('')
  const [motivo, setMotivo] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const dialogo = useRef<HTMLDialogElement>(null)
  const botonRevision = useRef<HTMLButtonElement>(null)
  const enCurso = useRef(false)
  const opciones: AccionCuenta[] = [p.usuario.estado === 'ACTIVO' ? 'SUSPENDER' : 'REACTIVAR']
  if (p.usuario.administrador) opciones.push('REVOCAR_ADMIN')
  else if (p.usuario.estado === 'ACTIVO') opciones.push('CONCEDER_ADMIN')

  function revisar(e: FormEvent) {
    e.preventDefault()
    if (!accion || !motivo.trim() || enCurso.current) return
    setMensaje('')
    setConfirmando(true)
  }

  useEffect(() => {
    if (confirmando) dialogo.current?.showModal()
  }, [confirmando])

  function cerrar() {
    dialogo.current?.close()
    setConfirmando(false)
    botonRevision.current?.focus()
  }

  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!confirmando || !accion || !motivo.trim() || enCurso.current) return
    const contrasena = new FormData(e.currentTarget).get('contrasena')
    if (typeof contrasena !== 'string' || !contrasena) return
    e.currentTarget.reset()
    enCurso.current = true
    setOcupado(true)
    setMensaje('')
    try {
      await cambiarCuenta(p.token, p.usuario.id, accion, motivo.trim(), contrasena)
      cerrar()
      setAccion('')
      setMotivo('')
      p.actualizar()
    } catch (error) { setMensaje(mensajeReautenticacion(error) ?? manejarAcceso(error, p)) }
    finally { enCurso.current = false; setOcupado(false) }
  }

  return <details className="admin-acciones">
    <summary>Gestionar cuenta</summary>
    <form className="animal-form" onSubmit={revisar}>
      <label className="form-field">Acción<select required disabled={ocupado} value={accion}
        onChange={e => setAccion(e.target.value as AccionCuenta | '')}>
        <option value="">Elige una acción</option>
        {opciones.map(opcion => <option key={opcion} value={opcion}>{acciones[opcion]}</option>)}
      </select></label>
      {accion && <p>{consecuencias[accion]}</p>}
      <label className="form-field">Motivo<textarea required maxLength={240} disabled={ocupado}
        value={motivo} onChange={e => setMotivo(e.target.value)} /></label>
      <button ref={botonRevision} className="button button-outline" disabled={!accion || !motivo.trim() || ocupado}>Revisar acción</button>
    </form>
    <dialog className="admin-confirmacion" ref={dialogo} aria-label="Confirmar cambio de cuenta"
      onCancel={e => { e.preventDefault(); if (!enCurso.current) cerrar() }}>
      {confirmando && accion && <>
        <h3>{acciones[accion]}</h3>
        <p className="admin-persona"><strong>{p.usuario.correo}</strong></p>
        <p>{consecuencias[accion]}</p>
        <p><strong>Motivo</strong> {motivo.trim()}</p>
        <form className="animal-form" onSubmit={guardar}>
          <div className="form-field"><CampoContrasena id={'clave-admin-' + p.usuario.id} etiqueta="Contraseña actual"
            name="contrasena" autoComplete="current-password" required maxLength={256} disabled={ocupado}/></div>
          {mensaje && <p role="alert">{mensaje}</p>}
          <div className="catalog-actions">
            <button className="button button-outline" type="button" autoFocus disabled={ocupado} onClick={cerrar}>Volver</button>
            <button className="button button-primary" disabled={ocupado}>Confirmar acción</button>
          </div>
        </form>
      </>}
    </dialog>
  </details>
}

export function HistorialAdministrativo({ token, onSesionInvalida, onPermisoPerdido, revision }: Acceso & { revision: number }) {
  const [cursor, setCursor] = useState<number>()
  const [filas, setFilas] = useState<AuditoriaCuenta[]>()
  const [error, setError] = useState('')
  useEffect(() => {
    let vigente = true
    setFilas(undefined)
    setError('')
    consultarAcciones(token, cursor).then(datos => { if (vigente) setFilas(datos) }).catch(fallo => {
      if (vigente) setError(manejarAcceso(fallo, { token, onSesionInvalida, onPermisoPerdido }))
    })
    return () => { vigente = false }
  }, [token, cursor, revision, onSesionInvalida, onPermisoPerdido])

  return <section className="workspace-card admin-acciones" aria-labelledby="admin-historial">
    <h2 id="admin-historial">Historial administrativo</h2>
    {error ? <p role="alert">{error}</p> : filas ? <>
      {filas.length ? <ol className="admin-cronologia">{filas.map(f => <li key={f.id}>
        <time dateTime={f.aplicadoEn}>{fecha.format(new Date(f.aplicadoEn))}</time>
        <strong>{acciones[f.accion]}</strong> <span className="access-badge">Aplicada</span>
        <dl><div><dt>Cuenta</dt><dd>{f.usuarioCorreo || 'Cuenta registrada'}</dd></div>
          <div><dt>Responsable</dt><dd>{f.actorCorreo || 'Administrador registrado'}</dd></div>
          <div><dt>Motivo</dt><dd>{f.motivo}</dd></div></dl>
        <details><summary>Identificadores de auditoría</summary>
          <p>Cuenta {f.usuarioId} · Responsable {f.actorId}</p>
        </details>
      </li>)}</ol> : <p>No hay más acciones registradas.</p>}
      {cursor && <button className="button button-outline" type="button" onClick={() => setCursor(undefined)}>Más recientes</button>}
      {filas.length === 20 && <button className="button button-outline" type="button"
        onClick={() => setCursor(filas.at(-1)?.id)}>Acciones anteriores</button>}
    </> : <p role="status">Consultando historial…</p>}
  </section>
}
