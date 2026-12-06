import { useEffect, useRef, useState, type FormEvent } from 'react'
import { consultarAnimal, type Animal } from '../ganado/animalesApi'
import { FormularioPlegable } from '../../shared/ui/FormularioPlegable'
import { Icono } from '../../shared/ui/Icono'
import { completarActividad, listarAgenda, programarActividad, tiposActividad,
  type ActividadSanitaria, type ConfirmacionCampana, type SolicitudActividad, type TipoActividad } from './agendaSanitariaApi'
import { ErrorSanidad } from '../sanidad/vacunacionesApi'
import { useProteccionActualizacionPwa } from '../../pwa/pwaActividad'

type Props = {
  ganaderiaId: string; animales: Animal[]; accessToken: string; puedeEscribir: boolean
  animalInicialId?: string; onSesionInvalida: () => void; onAtencionesConfirmadas?: () => void
  actividadObjetivo?: string
}
const hoyLima = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date())
const estados = { VENCIDA: 'Vencida', PENDIENTE: 'Para hoy', PROXIMA: 'Próxima', COMPLETADA: 'Realizada' }
const ordenEstados = Object.keys(estados)
const esCampana = (tipo: string) => tipo.startsWith('CAMPANA_')
const opcionesTipo = Object.entries(tiposActividad)
const marcarSeleccion = (ids: string[], id: string, agregar: boolean) =>
  agregar ? [...ids, id] : ids.filter(actual => actual !== id)

export function AgendaSanitariaPanel(p: Props) {
  const [items, setItems] = useState<ActividadSanitaria[]>([])
  const [estado, setEstado] = useState<'carga'|'listo'|'error'>('carga')
  const [filtroManual, setFiltroManual] = useState<{ origen?: string; valor: string }>()
  const filtro = filtroManual?.origen === p.animalInicialId
    ? (filtroManual?.valor ?? '') : (p.animalInicialId ?? '')
  const [revision, setRevision] = useState(0)
  const [form, setForm] = useState({ animalId: p.animalInicialId ?? '', tipo: 'VACUNACION' as TipoActividad,
    fechaPrevista: '', descripcion: '', observaciones: '' })
  const [colectiva, setColectiva] = useState(false)
  const [participantes, setParticipantes] = useState<string[]>([])
  const [pendiente, setPendiente] = useState<SolicitudActividad>()
  const [campana, setCampana] = useState<string>()
  const [confirmacion, setConfirmacion] = useState<ConfirmacionCampana>({ atendidos: [], fechaAtencion: '' })
  const [enviando, setEnviando] = useState(false)
  const [mensaje, setMensaje] = useState('')
  const [resueltos, setResueltos] = useState<Record<string, Animal>>({})
  const ocupado = useRef(false)
  const grupo = colectiva || esCampana(form.tipo)
  const conocidos = new Set(p.animales.map(a => a.animalId))
  const faltantes = [...new Set(items.flatMap(a => a.animalId ? [a.animalId]
    : a.fechaAtencion || a.actividadId === campana ? (a.participantes ?? []) : []))]
    .filter(id => !conocidos.has(id)).sort().join(',')

  useEffect(() => {
    if (!faltantes) return
    let vigente = true
    async function resolverNombres() {
      const ids = faltantes.split(',')
      for (let i = 0; vigente && i < ids.length; i += 8) {
        const lote = await Promise.allSettled(ids.slice(i, i + 8).map(id => consultarAnimal(p.ganaderiaId, id, p.accessToken)))
        if (vigente) setResueltos(actual => ({ ...actual, ...Object.fromEntries(lote.flatMap(r =>
          r.status === 'fulfilled' ? [[r.value.animalId, r.value]] : [])) }))
      }
    }
    void resolverNombres()
    return () => { vigente = false }
  }, [faltantes, p.ganaderiaId, p.accessToken])

  useEffect(() => {
    const inicial = p.animalInicialId
    if (inicial) setForm(f => f.animalId === inicial ? f : { ...f, animalId: inicial })
  }, [p.animalInicialId])
  useEffect(() => {
    if (p.actividadObjetivo) setFiltroManual({ origen: p.animalInicialId, valor: '' })
  }, [p.actividadObjetivo, p.animalInicialId])
  useEffect(() => {
    if (!p.actividadObjetivo || estado !== 'listo') return
    const actividad = document.getElementById('actividad-' + p.actividadObjetivo)
    if (!actividad || actividad.closest('[hidden]')) return
    actividad.scrollIntoView({ block: 'center' })
    actividad.focus({ preventScroll: true })
  }, [estado, items, p.actividadObjetivo])
  useEffect(() => {
    let vigente = true
    setEstado('carga')
    void listarAgenda(p.ganaderiaId, p.accessToken, filtro ? { animalId: filtro } : {}).then(datos => {
      if (vigente) { setItems(datos); setEstado('listo') }
    }).catch(error => {
      if (!vigente) return
      setEstado('error')
      if (error instanceof ErrorSanidad && error.tipo === 'sesion') p.onSesionInvalida()
    })
    return () => { vigente = false }
  }, [p.ganaderiaId, p.accessToken, filtro, revision, p.onSesionInvalida])
  useProteccionActualizacionPwa(`agenda-${p.ganaderiaId}`, 'FORMULARIO',
    enviando || Boolean(pendiente || campana || form.fechaPrevista || form.descripcion || form.observaciones || participantes.length))

  function registrarError(error: unknown) {
    const tipo = error instanceof ErrorSanidad ? error.tipo : 'temporal'
    if (tipo === 'sesion') p.onSesionInvalida()
    setMensaje({
      sesion: 'Tu sesión terminó.', permiso: 'No tienes permiso para modificar el calendario.',
      validacion: 'Revisa los animales, las fechas y los datos de la actividad.',
      conflicto: 'La actividad ya cambió. Consulta el calendario antes de volver a intentar.',
      seguridad: 'No se pudo validar la solicitud.', conexion: 'No se confirmó la operación. Puedes reintentar.',
      temporal: 'No se confirmó la operación. Puedes reintentar.',
    }[tipo])
    return tipo
  }

  async function guardar(evento: FormEvent) {
    evento.preventDefault()
    if (ocupado.current) return
    if (!(grupo ? participantes.length : form.animalId) || !form.fechaPrevista || !form.descripcion.trim()) {
      setMensaje('Selecciona animales y completa la fecha y descripción.')
      return
    }
    const { animalId, ...datos } = form
    const solicitud = pendiente ?? { ...datos, actividadId: crypto.randomUUID(),
      ...(grupo ? { participantes } : { animalId }) }
    ocupado.current = true
    setEnviando(true)
    setPendiente(solicitud)
    try {
      await programarActividad(p.ganaderiaId, p.accessToken, solicitud)
      setPendiente(undefined)
      setParticipantes([])
      setForm(f => ({ ...f, fechaPrevista: '', descripcion: '', observaciones: '' }))
      setMensaje('Actividad programada.')
      setRevision(r => r + 1)
    } catch (error) {
      if (registrarError(error) === 'validacion') setPendiente(undefined)
    } finally { ocupado.current = false; setEnviando(false) }
  }

  async function completar(id: string, datos?: ConfirmacionCampana) {
    if (!p.puedeEscribir || ocupado.current) return
    ocupado.current = true
    setEnviando(true)
    try {
      await completarActividad(p.ganaderiaId, id, p.accessToken, datos)
      if (datos) p.onAtencionesConfirmadas?.()
      setCampana(undefined)
      setMensaje(datos ? 'Campaña realizada. Se registraron las atenciones confirmadas.'
        : 'Actividad marcada como completada. No se creó un evento clínico.')
      setRevision(r => r + 1)
    } catch (error) {
      if (registrarError(error) === 'conflicto') {
        setCampana(undefined)
        setRevision(r => r + 1)
      }
    } finally { ocupado.current = false; setEnviando(false) }
  }

  const nombre = (id: string) => {
    const animal = p.animales.find(a => a.animalId === id) ?? resueltos[id]
    return animal?.nombre || animal?.areteFrente || (animal ? 'Animal sin nombre' : 'Animal no disponible')
  }
  const avisos = items.filter(a => a.estadoVisible === 'PENDIENTE' || a.estadoVisible === 'VENCIDA')
  const actividades = [...items].sort((a, b) => ordenEstados.indexOf(a.estadoVisible) - ordenEstados.indexOf(b.estadoVisible)
    || (a.estadoVisible === 'COMPLETADA' ? b.fechaPrevista.localeCompare(a.fechaPrevista) : a.fechaPrevista.localeCompare(b.fechaPrevista)))
  return <section className="health-agenda" id="agenda-sanitaria" aria-labelledby="agenda-title">
    <div className="animals-list-heading"><div><h3 id="agenda-title">Calendario y campañas</h3>
      <p>Actividades sanitarias, reproductivas y productivas.</p></div>
      <label className="form-field">Filtrar por animal<select value={filtro}
        onChange={e => setFiltroManual({ origen: p.animalInicialId, valor: e.target.value })}>
        <option value="">Todos</option>{p.animales.map(a => <option key={a.animalId} value={a.animalId}>{nombre(a.animalId)}</option>)}
      </select></label>
    </div>
    <div className="agenda-layout">
    {p.puedeEscribir && <FormularioPlegable titulo="Nueva actividad o campaña"><form id="formulario-agenda" className="animal-form" onSubmit={guardar}>
      <h4>Programar actividad</h4>
      <fieldset disabled={enviando || Boolean(pendiente)}>
        <div className="animal-fields-grid">
          <label className="form-field">Tipo *<select value={form.tipo} aria-describedby="agenda-tipo-ayuda"
            onChange={e => setForm({ ...form, tipo: e.target.value as TipoActividad })}>
            <optgroup label="Actividades de agenda">
              {opcionesTipo.filter(([tipo]) => !esCampana(tipo))
                .map(([tipo, etiqueta]) => <option key={tipo} value={tipo}>{etiqueta}</option>)}
            </optgroup>
            <optgroup label="Campañas con confirmación por animal">
              {opcionesTipo.filter(([tipo]) => esCampana(tipo))
                .map(([tipo, etiqueta]) => <option key={tipo} value={tipo}>{etiqueta}</option>)}
            </optgroup>
          </select></label>
          <label className="form-field">Fecha prevista *<input type="date" min={hoyLima()} value={form.fechaPrevista}
            onChange={e => setForm({ ...form, fechaPrevista: e.target.value })} /></label>
        </div>
        <p id="agenda-tipo-ayuda">{esCampana(form.tipo)
          ? 'Al cerrar la campaña podrás confirmar cuáles animales recibieron atención.'
          : 'Marcar una actividad de agenda como realizada no registra atenciones. Para confirmarlas, elige una campaña.'}</p>
        {!esCampana(form.tipo) && <label className="checkbox-field"><input type="checkbox" checked={colectiva}
          onChange={e => setColectiva(e.target.checked)} />Actividad colectiva</label>}
        {colectiva && form.tipo === 'VACUNACION' && <button className="button button-outline" type="button"
          onClick={() => setForm(f => ({ ...f, tipo: 'CAMPANA_VACUNACION' }))}>
          Usar campaña de vacunación
        </button>}
        {grupo ? <fieldset><legend>Animales participantes</legend>{p.animales.map(a => <label className="checkbox-field" key={a.animalId}>
          <input type="checkbox" checked={participantes.includes(a.animalId)} disabled={participantes.length >= 100 && !participantes.includes(a.animalId)}
            onChange={e => setParticipantes(marcarSeleccion(participantes, a.animalId, e.target.checked))} />{nombre(a.animalId)}</label>)}</fieldset>
          : <label className="form-field">Animal *<select value={form.animalId} onChange={e => setForm({ ...form, animalId: e.target.value })}>
            <option value="">Selecciona</option>{p.animales.map(a => <option key={a.animalId} value={a.animalId}>{nombre(a.animalId)}</option>)}
          </select></label>}
        <label className="form-field">Descripción *<textarea maxLength={1000} value={form.descripcion}
          onChange={e => setForm({ ...form, descripcion: e.target.value })} /></label>
        <label className="form-field">Observaciones<textarea maxLength={2000} value={form.observaciones}
          onChange={e => setForm({ ...form, observaciones: e.target.value })} /></label>
      </fieldset>
      <button className="button button-primary" disabled={enviando}>{pendiente ? 'Reintentar misma actividad' : 'Programar actividad'}</button>
    </form></FormularioPlegable>}
    <div className="agenda-activities">
    {estado === 'carga' && <p className="workspace-state" role="status">Consultando calendario…</p>}
    {estado === 'error' && <p className="workspace-state" role="alert">No se pudo cargar el calendario.</p>}
    {estado === 'listo' && !items.length && <p className="workspace-state">No hay actividades con este filtro.</p>}
    {estado === 'listo' && avisos.length > 0 && <aside className="agenda-reminders" aria-label="Recordatorios internos">
      <strong>Recordatorios internos</strong>
      <ul>{avisos.map(a => <li key={a.actividadId}>{estados[a.estadoVisible]} · {a.fechaPrevista} · {a.descripcion}</li>)}</ul>
    </aside>}
    {estado === 'listo' && <div className="agenda-list">{actividades.map(a => <article key={a.actividadId} id={'actividad-' + a.actividadId} tabIndex={-1}
      className={`agenda-item state-${a.estadoVisible.toLowerCase()}`}><div>
      <div className="agenda-item-meta"><Icono nombre="calendario"/><span className="access-badge">{estados[a.estadoVisible]}</span>
        <time dateTime={a.fechaPrevista}>{a.fechaPrevista}</time></div>
      <h4>{a.descripcion}</h4>
      <p>{tiposActividad[a.tipo]} · {a.animalId ? nombre(a.animalId) : `${a.participantes?.length ?? 0} participantes`}</p>
      {!a.animalId && !esCampana(a.tipo) && <p>Actividad colectiva de agenda. Su cierre no registra atenciones.</p>}
      {a.observaciones && <p>{a.observaciones}</p>}
      {a.fechaAtencion && <p>Fecha de atención {a.fechaAtencion}. Atendidos: {a.atendidos?.map(nombre).join(', ')}.</p>}
      {a.fechaAtencion && a.participantes?.some(id => !a.atendidos?.includes(id)) &&
        <p>Sin atención confirmada: {a.participantes.filter(id => !a.atendidos?.includes(id)).map(nombre).join(', ')}.</p>}
      {p.puedeEscribir && campana === a.actividadId &&
        <form onSubmit={e => { e.preventDefault(); void completar(a.actividadId, confirmacion) }}>
        <fieldset disabled={enviando}><legend>Atenciones realmente realizadas</legend>
          <p>Marca únicamente a los animales que recibieron atención.</p>
          {a.participantes?.map(id => <label className="checkbox-field" key={id}><input type="checkbox"
            checked={confirmacion.atendidos.includes(id)} onChange={e => {
              const seleccionado = e.target.checked
              setConfirmacion(c => ({ ...c, atendidos: marcarSeleccion(c.atendidos, id, seleccionado) }))
            }} />{nombre(id)}</label>)}
          <label className="form-field">Fecha de atención<input required type="date" max={hoyLima()} value={confirmacion.fechaAtencion}
            onChange={e => setConfirmacion({ ...confirmacion, fechaAtencion: e.target.value })} /></label>
          {a.tipo === 'CAMPANA_VACUNACION' && <label className="form-field">Nombre de la vacuna<input required maxLength={150}
            value={confirmacion.nombreVacuna ?? ''} onChange={e => setConfirmacion({ ...confirmacion, nombreVacuna: e.target.value })} /></label>}
          <button className="button button-primary" disabled={!confirmacion.atendidos.length}>Confirmar atenciones</button>
          <button className="button button-outline" type="button" onClick={() => setCampana(undefined)}>Cancelar confirmación</button>
        </fieldset>
      </form>}
      </div>{p.puedeEscribir && a.estado === 'PENDIENTE' && campana !== a.actividadId &&
        <button className="button button-outline" type="button" disabled={enviando} onClick={() => {
          if (esCampana(a.tipo)) {
            setConfirmacion({ atendidos: [], fechaAtencion: hoyLima() })
            setCampana(a.actividadId)
          } else void completar(a.actividadId)
        }}>{esCampana(a.tipo) ? 'Seleccionar atendidos' : 'Marcar realizada'}</button>}
    </article>)}</div>}
    {mensaje && <p role="status">{mensaje}</p>}
    </div>
    </div>
  </section>
}
