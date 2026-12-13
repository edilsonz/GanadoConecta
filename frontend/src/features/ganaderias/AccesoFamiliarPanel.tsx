import { useEffect, useRef, useState } from 'react'
import { ErrorSolicitudPrivada, solicitudPrivada } from '../../shared/api/solicitudPrivada'

type SesionProps = { token: string; onSesionInvalida: () => void }
type Rol = 'EDITOR' | 'LECTOR'
const etiquetaRol = { PROPIETARIO: 'Propietario', EDITOR: 'Editor', LECTOR: 'Lector' }
const etiquetaInvitacion: Record<string, string> = {
  PENDIENTE: 'Pendiente', ACEPTADA: 'Aceptada', EXPIRADA: 'Vencida', CANCELADA: 'Cancelada',
}

type Resumen = {
  integrantes: { usuarioId: string; correo: string; rol: Rol | 'PROPIETARIO'; estado: string; incorporadoEn?: string }[]
  historial?: { id: number; usuarioId: string; actorId: string; fecha: string; rolAnterior: string | null;
    rolNuevo: string; estadoAnterior: string | null; estadoNuevo: string }[]
  invitaciones: { id: string; correo: string; rol: Rol; estado: string; venceEn: string }[]
}

function mensajeError(error: unknown, expiro: () => void) {
  if (error instanceof ErrorSolicitudPrivada) {
    if (error.estado === 401) { expiro(); return 'Tu sesión terminó.' }
    if (error.estado === 403) return 'No tienes autorización para esta acción.'
    if (error.estado === 409) return 'La invitación o membresía ya no está disponible.'
    if (error.estado === 400 || error.estado === 422) return 'Revisa los datos ingresados.'
  }
  return 'No se pudo confirmar la operación. Actualiza antes de intentarlo nuevamente.'
}

export function AceptarInvitacion({ token, onSesionInvalida, actualizar }: SesionProps & { actualizar: () => void }) {
  const [codigo, setCodigo] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [ocupado, setOcupado] = useState(false)
  return <details>
    <summary>Aceptar invitación familiar</summary>
    <form className="animal-form" onSubmit={async evento => {
      evento.preventDefault()
      if (ocupado) return
      setOcupado(true)
      setMensaje('')
      try {
        await solicitudPrivada('/api/v1/invitaciones/aceptar', token, 'POST', { codigo: codigo.trim() })
        setCodigo('')
        setMensaje('Invitación aceptada.')
        actualizar()
      } catch (error) { setMensaje(mensajeError(error, onSesionInvalida)) }
      finally { setOcupado(false) }
    }}>
      <label className="form-field">Código de invitación
        <input required maxLength={43} autoComplete="off" value={codigo}
          onChange={e => setCodigo(e.target.value)} />
      </label>
      <button className="button button-outline" disabled={ocupado}>Aceptar invitación</button>
      {mensaje && <p role="status">{mensaje}</p>}
    </form>
  </details>
}

export function AccesoFamiliarPanel({ ganaderiaId, token, onSesionInvalida }: SesionProps & { ganaderiaId: string }) {
  const [resumen, setResumen] = useState<Resumen>()
  const [correo, setCorreo] = useState('')
  const [rol, setRol] = useState<Rol>('LECTOR')
  const [codigo, setCodigo] = useState('')
  const [ver, setVer] = useState<'integrantes' | 'invitaciones' | 'historial'>('integrantes')
  const [mensaje, setMensaje] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const enCurso = useRef(false)
  const rutaGanaderia = `/api/v1/ganaderias/${encodeURIComponent(ganaderiaId)}`
  const ruta = `${rutaGanaderia}/familia`
  async function ejecutar(trabajo?: () => Promise<void>) {
    if (enCurso.current) return
    enCurso.current = true
    setOcupado(true)
    setMensaje('')
    setCodigo('')
    try {
      await trabajo?.()
      setResumen(await solicitudPrivada<Resumen>(ruta, token))
    } catch (error) {
      setResumen(undefined)
      setMensaje(mensajeError(error, onSesionInvalida))
    } finally { enCurso.current = false; setOcupado(false) }
  }

  useEffect(() => { void ejecutar() }, [ruta, token])

  function nuevaEmision(destinatario: string, permiso: Rol) {
    setVer('invitaciones')
    void ejecutar(async () => {
      const emitida = await solicitudPrivada<{ codigo: string }>(ruta + '/invitaciones', token, 'POST', {
        correo: destinatario, rol: permiso,
      })
      setCodigo(emitida.codigo)
      setCorreo('')
    })
  }

  function miembro(id: string) {
    return resumen?.integrantes.find(i => i.usuarioId === id)?.correo ?? id
  }

  function fecha(dia: string) {
    return new Date(dia).toLocaleString('es-PE', { timeZone: 'America/Lima' })
  }

  return <section className="farm-family-panel" aria-label="Acceso familiar">
    {resumen && <div className="familia-indicadores">
      <div><strong>{resumen.integrantes.filter(i => i.estado === 'ACTIVA').length}</strong><span>Integrantes activos</span></div>
      <div><strong>{resumen.invitaciones.filter(i => i.estado === 'PENDIENTE').length}</strong><span>Invitaciones pendientes</span></div>
    </div>}
    <nav className="familia-nav" aria-label="Secciones de acceso familiar">
      {(['integrantes', 'invitaciones', 'historial'] as const).map(s => <button className="button button-outline"
        type="button" aria-current={ver === s ? 'page' : undefined} key={s} onClick={() => { setCodigo(''); setVer(s) }}>
        {{ integrantes: 'Integrantes', invitaciones: 'Invitaciones', historial: 'Historial' }[s]}
      </button>)}
    </nav>
    <div className="family-workspace" data-vista={ver}>
    <section className="workspace-card family-directory" aria-labelledby="family-directory-heading">
      <div className="animals-list-heading"><h4 id="family-directory-heading">Personas con acceso</h4>
        <button className="button button-outline" type="button" disabled={ocupado} onClick={() => void ejecutar()}>Actualizar integrantes</button>
      </div>
      {ocupado && !resumen && <p role="status">Consultando integrantes e invitaciones…</p>}
      {mensaje && <p role="status">{mensaje}</p>}
      {resumen && ver === 'integrantes' && <>
        <h5>Integrantes</h5>
        {resumen.integrantes.length === 0 && <p>No hay integrantes registrados.</p>}
        {[...resumen.integrantes].sort((a,b) => Number(b.rol === 'PROPIETARIO') - Number(a.rol === 'PROPIETARIO')).map(i => <div className="form-field family-entry" key={i.usuarioId}>
          <p><strong>{i.correo}</strong> <span className="access-badge" data-rol={i.rol}>{etiquetaRol[i.rol]}</span>
          <span className="access-badge" data-estado={i.estado}>{i.estado === 'ACTIVA' ? 'Activa' : 'Revocada'}</span></p>
          {i.incorporadoEn && <small>Incorporación {fecha(i.incorporadoEn)}</small>}
          {i.rol !== 'PROPIETARIO' && i.estado === 'ACTIVA' && <>
            <label>Permiso de {i.correo}<select disabled={ocupado} value={i.rol} onChange={e => {
              const nuevoRol = e.target.value
              void ejecutar(() => solicitudPrivada(`${ruta}/integrantes/${i.usuarioId}`, token, 'PUT', { rol: nuevoRol }))
            }}><option value="EDITOR">Editor</option><option value="LECTOR">Lector</option></select></label>
            <button className="button button-outline" disabled={ocupado} onClick={() => {
              if (window.confirm(`¿Revocar el acceso de ${i.correo}?`)) {
                void ejecutar(() => solicitudPrivada(`${rutaGanaderia}/membresias/${i.usuarioId}`, token, 'DELETE'))
              }
            }}>Revocar acceso</button>
          </>}
        </div>)}
      </>}
      {resumen && ver === 'invitaciones' && <>
        <h5>Invitaciones</h5>
        {resumen.invitaciones.length === 0 && <p>Aún no hay invitaciones.</p>}
        {resumen.invitaciones.map(i => <div className="form-field family-entry" key={i.id}>
          <p><strong>{i.correo}</strong> <span className="access-badge" data-rol={i.rol}>{etiquetaRol[i.rol]}</span>
            <span className="access-badge" data-estado={i.estado}>{etiquetaInvitacion[i.estado] ?? i.estado}</span></p>
          {i.estado === 'PENDIENTE' && <small>Vence {fecha(i.venceEn)}</small>}
          {(i.estado === 'PENDIENTE' || i.estado === 'EXPIRADA') && <button className="button button-outline"
            disabled={ocupado} type="button" onClick={() => {
              if (i.estado !== 'PENDIENTE' || window.confirm('El código anterior dejará de ser válido. ¿Generar uno nuevo?')) {
                nuevaEmision(i.correo, i.rol)
              }
            }}>Emitir nuevo código</button>}
          {i.estado === 'PENDIENTE' && <button className="button button-outline" disabled={ocupado}
            onClick={() => void ejecutar(() => solicitudPrivada(`${ruta}/invitaciones/${i.id}`, token, 'DELETE'))}>Cancelar invitación</button>}
        </div>)}
      </>}
      {resumen && ver === 'historial' && <div className="familia-historial">
          <h5>Historial reciente de membresías</h5>
          {!resumen.historial?.length ? <p>No hay cambios registrados.</p> : <ol>
            {resumen.historial.map(c => <li key={c.id}>
              <p>{miembro(c.usuarioId)} · {c.rolAnterior ? c.rolAnterior + ' / ' + c.estadoAnterior + ' → ' : ''}
                {c.rolNuevo} / {c.estadoNuevo}</p>
              <small>{fecha(c.fecha)} · Por {miembro(c.actorId)}</small>
            </li>)}
          </ol>}
      </div>}
    </section>
    {ver === 'invitaciones' && <section className="workspace-card family-invite" aria-labelledby="family-invite-heading">
      <h4 id="family-invite-heading">Nueva invitación</h4>
      <form onSubmit={e => {
        e.preventDefault()
        nuevaEmision(correo, rol)
      }}>
        <div className="animal-fields-grid">
          <label className="form-field">Correo del familiar<input required type="email" maxLength={254}
            value={correo} onChange={e => setCorreo(e.target.value)} /></label>
          <label className="form-field">Permiso de la invitación<select value={rol} onChange={e => setRol(e.target.value as Rol)}>
            <option value="LECTOR">Lector</option><option value="EDITOR">Editor</option>
          </select></label>
        </div>
        <button className="button button-primary" disabled={ocupado}>Generar invitación</button>
      </form>
      {codigo && <label className="form-field">Copia este código y compártelo directamente con tu familiar.
        <input readOnly value={codigo} onFocus={e => e.currentTarget.select()} />
      </label>}
    </section>}
    </div>
  </section>
}
