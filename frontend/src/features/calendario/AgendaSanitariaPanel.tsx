import { useEffect, useRef, useState, type FormEvent } from 'react'
import { consultarAnimal, type Animal } from '../ganado/animalesApi'
import { fechaVisible } from '../../shared/fechaVisible'
import { CalendarioPeriodo, claseActividad, estadosAgenda, moverDias, rangoAgenda, type VistaAgenda } from './CalendarioPeriodo'
import { ErrorSolicitudPrivada } from '../../shared/api/solicitudPrivada'
import { FormularioPlegable } from '../../shared/ui/FormularioPlegable'
import { cambiarActividad, completarActividad, consultarRecordatorio, guardarRecordatorio, listarAgenda, programarActividad, tiposActividad,
  type ActividadSanitaria, type ConfirmacionCampana, type SolicitudActividad, type TipoActividad } from './agendaSanitariaApi'
import { ErrorSanidad } from '../sanidad/vacunacionesApi'
import { useProteccionActualizacionPwa } from '../../pwa/pwaActividad'

type Props = {
  ganaderiaId: string; animales: Animal[]; accessToken: string; puedeEscribir: boolean
  animalInicialId?: string; onSesionInvalida: () => void; onAtencionesConfirmadas?: () => void
  actividadObjetivo?: string; onAbrirAnimal?: (id: string) => void
  cargarMasAnimales?: () => void; cargandoAnimales?: boolean
}
const hoyLima = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date())
const estados = estadosAgenda
const ordenEstados = Object.keys(estados)
const vistaInicial = () => window.matchMedia('(max-width: 600px)').matches ? 'semana' as const : 'agenda' as const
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
  const [vista, setVista] = useState<VistaAgenda>(vistaInicial)
  const [dia, setDia] = useState(hoyLima)
  const [diaElegido, setDiaElegido] = useState(() => vistaInicial() === 'semana' ? hoyLima() : '')
  const [tipoFiltro, setTipoFiltro] = useState<TipoActividad | ''>('')
  const [edicion, setEdicion] = useState<ActividadSanitaria>()
  const [detalle, setDetalle] = useState('')
  const [destinoAviso, setDestinoAviso] = useState('')
  const [avisosGanaderia, setAvisosGanaderia] = useState<ActividadSanitaria[]>()
  const [falloAvisos, setFalloAvisos] = useState(false)
  const [anticipacion, setAnticipacion] = useState<number>()
  const [diasAviso, setDiasAviso] = useState('0')
  const [estadoAvisos, setEstadoAvisos] = useState('')
  const periodo = vista === 'agenda' ? undefined : rangoAgenda(dia, vista)
  const desde = periodo?.desde
  const hasta = periodo?.hasta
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
    : a.fechaAtencion || a.actividadId === campana || a.actividadId === detalle ? (a.participantes ?? []) : []))]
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
    if (p.actividadObjetivo) {
      setFiltroManual({ origen: p.animalInicialId, valor: '' })
      setVista('agenda')
      setTipoFiltro('')
      setDiaElegido('')
      setDetalle(p.actividadObjetivo)
    }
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
    void listarAgenda(p.ganaderiaId, p.accessToken, {
      ...(filtro ? { animalId: filtro } : {}), ...(tipoFiltro ? { tipo: tipoFiltro } : {}),
      ...(desde && hasta ? { desde, hasta } : {}),
    }).then(datos => {
      if (vigente) { setItems(datos); setEstado('listo') }
    }).catch(error => {
      if (!vigente) return
      setEstado('error')
      if (error instanceof ErrorSanidad && error.tipo === 'sesion') p.onSesionInvalida()
    })
    return () => { vigente = false }
  }, [p.ganaderiaId, p.accessToken, filtro, tipoFiltro, desde, hasta, revision, p.onSesionInvalida])
  useEffect(() => {
    setAnticipacion(undefined)
    if (!p.accessToken) return
    let vigente = true
    void consultarRecordatorio(p.ganaderiaId, p.accessToken).then(({ dias }) => {
      if (vigente) { setAnticipacion(dias); setDiasAviso(String(dias)) }
    }).catch(error => {
      if (!vigente) return
      if (error instanceof ErrorSolicitudPrivada && error.estado === 401) p.onSesionInvalida()
      else setEstadoAvisos('No se pudo consultar tu preferencia de avisos. Se necesita conexión.')
    })
    return () => { vigente = false }
  }, [p.ganaderiaId, p.accessToken, p.onSesionInvalida])
  const consultaAcotada = Boolean(filtro || tipoFiltro || desde)
  useEffect(() => {
    if (!consultaAcotada) return
    let vigente = true
    setAvisosGanaderia(undefined)
    setFalloAvisos(false)
    void listarAgenda(p.ganaderiaId, p.accessToken, { estado: 'PENDIENTE' }).then(datos => {
      if (vigente) setAvisosGanaderia(datos)
    }).catch(error => {
      if (!vigente) return
      setFalloAvisos(true)
      if (error instanceof ErrorSanidad && error.tipo === 'sesion') p.onSesionInvalida()
    })
    return () => { vigente = false }
  }, [consultaAcotada, p.ganaderiaId, p.accessToken, p.onSesionInvalida, revision])

  useEffect(() => {
    if (!destinoAviso || estado !== 'listo') return
    const destino = document.getElementById('actividad-' + destinoAviso)
    if (!destino) return
    destino.focus()
    setDestinoAviso('')
  }, [destinoAviso, estado, items])

  useProteccionActualizacionPwa(`agenda-${p.ganaderiaId}`, 'FORMULARIO',
    enviando || Boolean(pendiente || campana || edicion || form.fechaPrevista || form.descripcion || form.observaciones || participantes.length))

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

  async function guardarAvisos(e: FormEvent) {
    e.preventDefault()
    const dias = Number(diasAviso)
    if (!Number.isInteger(dias) || dias < 0 || dias > 30 || ocupado.current) return
    ocupado.current = true
    setEnviando(true)
    try {
      const datos = await guardarRecordatorio(p.ganaderiaId, p.accessToken, dias)
      setAnticipacion(datos.dias)
      setEstadoAvisos('Preferencia guardada para tu cuenta.')
    } catch (error) {
      if (error instanceof ErrorSolicitudPrivada && error.estado === 401) p.onSesionInvalida()
      else setEstadoAvisos('No se pudo guardar la preferencia. Verifica tu conexión y acceso.')
    } finally { ocupado.current = false; setEnviando(false) }
  }

  async function cambiar(cancelar = false) {
    if (!edicion || !p.puedeEscribir || ocupado.current) return
    ocupado.current = true
    setEnviando(true)
    try {
      await cambiarActividad(p.ganaderiaId, edicion.actividadId, p.accessToken, cancelar
        ? { version: edicion.version, cancelar: true }
        : { version: edicion.version, fechaPrevista: edicion.fechaPrevista,
          descripcion: edicion.descripcion, observaciones: edicion.observaciones ?? '' })
      setEdicion(undefined)
      setMensaje(cancelar ? 'Actividad cancelada.' : 'Cambios guardados.')
      setRevision(r => r + 1)
    } catch (error) {
      if (registrarError(error) === 'conflicto') setRevision(r => r + 1)
    } finally { ocupado.current = false; setEnviando(false) }
  }

  const nombre = (id: string) => {
    const animal = p.animales.find(a => a.animalId === id) ?? resueltos[id]
    return animal?.nombre || animal?.areteFrente || (animal ? 'Animal sin nombre' : 'Animal no disponible')
  }
  const hoy = hoyLima()
  const limiteAviso = moverDias(hoy, anticipacion ?? 0)
  const fuenteAvisos = consultaAcotada ? avisosGanaderia ?? [] : estado === 'listo' ? items : []
  const avisos = fuenteAvisos.filter(a => a.estado === 'PENDIENTE' && a.fechaPrevista <= limiteAviso)
  const gruposAvisos = [
    { titulo: 'Vencidas', items: avisos.filter(a => a.fechaPrevista < hoy) },
    { titulo: 'Para hoy', items: avisos.filter(a => a.fechaPrevista === hoy) },
    { titulo: 'Próximas', items: avisos.filter(a => a.fechaPrevista > hoy) },
  ]
  function abrirAviso(a: ActividadSanitaria) {
    setVista('agenda')
    setDiaElegido('')
    setFiltroManual({ origen: p.animalInicialId, valor: '' })
    setTipoFiltro('')
    setDetalle(a.actividadId)
    setDestinoAviso(a.actividadId)
  }
  const actividades = items.filter(a => !diaElegido || a.fechaPrevista === diaElegido).sort((a, b) => ordenEstados.indexOf(a.estadoVisible) - ordenEstados.indexOf(b.estadoVisible)
    || (a.estadoVisible === 'COMPLETADA' ? b.fechaPrevista.localeCompare(a.fechaPrevista) : a.fechaPrevista.localeCompare(b.fechaPrevista)))
  return <section className="health-agenda" id="agenda-sanitaria" aria-labelledby="agenda-title">
    <div className="animals-list-heading"><div><h3 id="agenda-title">Calendario y campañas</h3>
      </div></div>
    <div className="agenda-herramientas">
    <div className="agenda-periodo-nav agenda-vistas" aria-label="Vista del calendario">
      {(['agenda', 'semana', 'mes'] as const).map(opcion => <button type="button" key={opcion}
        className="button button-outline" aria-pressed={vista === opcion} onClick={() => {
          setVista(opcion)
          setDiaElegido(opcion === 'agenda' ? '' : dia)
        }}>{{ agenda: 'Agenda', semana: 'Semana', mes: 'Mes' }[opcion]}</button>)}
    </div>
    <div className="agenda-filtros">
      <label className="form-field">Filtrar por animal<select value={filtro}
        onChange={e => setFiltroManual({ origen: p.animalInicialId, valor: e.target.value })}>
        <option value="">Todos</option>{p.animales.map(a => <option key={a.animalId} value={a.animalId}>{nombre(a.animalId)}</option>)}
      </select></label>
      {p.cargarMasAnimales && <button className="button button-outline" type="button"
        disabled={p.cargandoAnimales} onClick={p.cargarMasAnimales}>Más animales para seleccionar</button>}
      <label className="form-field">Filtrar por actividad<select value={tipoFiltro}
        onChange={e => setTipoFiltro(e.target.value as TipoActividad | '')}>
        <option value="">Todos los tipos</option>
        {opcionesTipo.map(([tipo, etiqueta]) => <option key={tipo} value={tipo}>{etiqueta}</option>)}
      </select></label>
    </div></div>
    {vista !== 'agenda' && <CalendarioPeriodo vista={vista} dia={dia} hoy={hoy} items={estado === 'listo' ? items : []}
      seleccionado={diaElegido} cambiar={valor => { setDia(valor); setDiaElegido(valor) }} elegir={setDiaElegido} />}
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
    <div className="agenda-activities" aria-labelledby={diaElegido ? 'agenda-dia-detalle' : undefined}>
    {estado === 'carga' && <p className="workspace-state" role="status">Consultando calendario…</p>}
    {estado === 'error' && <div className="workspace-state">
      <p role="alert">No se pudo cargar el calendario.</p>
      <button className="button button-outline" type="button" onClick={() => setRevision(r => r + 1)}>Actualizar calendario</button>
    </div>}
    <details className="agenda-reminders"><summary>Configurar recordatorios</summary>
      <p>Los avisos son internos y se ajustan solo para tu cuenta en esta ganadería.</p>
      {anticipacion !== undefined && <form className="agenda-periodo-nav" onSubmit={guardarAvisos}>
        <label className="form-field">Días de anticipación<input type="number" min="0" max="30" required
          value={diasAviso} inputMode="numeric" onChange={e => setDiasAviso(e.target.value)} /></label>
        <button type="submit" className="button button-outline" disabled={enviando}>Guardar aviso</button>
      </form>}
      {estadoAvisos && <p role="status">{estadoAvisos}</p>}
    </details>
    {diaElegido && <h4 id="agenda-dia-detalle" aria-live="polite">Agenda del {fechaVisible(diaElegido)}</h4>}
    {estado === 'listo' && !actividades.length && <p className="workspace-state">No hay actividades con este filtro.</p>}
    {consultaAcotada && falloAvisos && <p role="status">No se pudieron consultar los avisos de la ganadería.</p>}
    {avisos.length > 0 && <aside className="agenda-reminders" aria-label="Recordatorios internos">
      {gruposAvisos.filter(grupo => grupo.items.length).map(grupo => <details key={grupo.titulo}
        open={grupo.titulo === 'Para hoy' || undefined}>
        <summary>{grupo.titulo} <span className="access-badge">{grupo.items.length}</span></summary>
        <ul>{grupo.items.map(a => <li key={a.actividadId}><button type="button" onClick={() => abrirAviso(a)}>
          <time dateTime={a.fechaPrevista}>{fechaVisible(a.fechaPrevista)}</time><span>{a.descripcion}</span>
        </button></li>)}</ul>
      </details>)}
    </aside>}
    {estado === 'listo' && <div className="agenda-list">{actividades.map(a => <article key={a.actividadId} id={'actividad-' + a.actividadId} tabIndex={-1}
      className={`agenda-item state-${a.estadoVisible.toLowerCase()}`}><div>
      <div className="agenda-item-meta"><span className={'agenda-etiqueta ' + claseActividad(a.tipo)}>{tiposActividad[a.tipo]}</span><span className="access-badge">{estados[a.estadoVisible]}</span>
        <time dateTime={a.fechaPrevista}>{fechaVisible(a.fechaPrevista)}</time></div>
      <h4>{a.descripcion}</h4>
      <p>{a.animalId ? nombre(a.animalId) : `${a.participantes?.length ?? 0} participantes`}</p>
      {!a.animalId && !esCampana(a.tipo) && <p>Actividad colectiva de agenda. Su cierre no registra atenciones.</p>}
      <div className="agenda-periodo-nav">
        <button className="button button-outline" type="button" aria-expanded={detalle === a.actividadId}
          onClick={() => setDetalle(detalle === a.actividadId ? '' : a.actividadId)}>Detalle</button>
        {a.animalId && p.onAbrirAnimal && <button className="button button-outline" type="button"
          onClick={() => p.onAbrirAnimal?.(a.animalId!)}>Ver ficha</button>}
        {p.puedeEscribir && a.estado === 'PENDIENTE' && <button className="button button-outline" type="button"
          onClick={() => setEdicion(a)}>Editar actividad</button>}
      </div>
      {detalle === a.actividadId && <div>
        {a.observaciones && <p>{a.observaciones}</p>}
        {!!a.participantes?.length && <p>Participantes: {a.participantes.map(nombre).join(', ')}.</p>}
        {esCampana(a.tipo) && <dl className="agenda-ejecucion">
          <div><dt>Fecha efectiva</dt><dd>{a.fechaAtencion ? fechaVisible(a.fechaAtencion) : 'Por confirmar'}</dd></div>
          <div><dt>Atendidos</dt><dd>{a.atendidos?.length ?? 0} de {a.participantes?.length ?? 0}</dd></div>
          <div><dt>Sin atención confirmada</dt><dd>{(a.participantes?.length ?? 0) - (a.atendidos?.length ?? 0)}</dd></div>
        </dl>}
      </div>}
      {edicion?.actividadId === a.actividadId && <form onSubmit={e => { e.preventDefault(); void cambiar() }}>
        <fieldset disabled={enviando}>
          <legend>Editar actividad</legend>
          <label className="form-field">Nueva fecha<input type="date" min={hoy} required value={edicion.fechaPrevista}
            onChange={e => setEdicion({ ...edicion, fechaPrevista: e.target.value })} /></label>
          <label className="form-field">Descripción de la actividad<textarea required maxLength={1000}
            value={edicion.descripcion} onChange={e => setEdicion({ ...edicion, descripcion: e.target.value })} /></label>
          <label className="form-field">Observaciones de la actividad<textarea maxLength={2000}
            value={edicion.observaciones ?? ''} onChange={e => setEdicion({ ...edicion, observaciones: e.target.value })} /></label>
          <div className="agenda-periodo-nav">
            <button className="button button-primary">Guardar cambios</button>
            <button className="button button-outline" type="button" onClick={() => setEdicion(undefined)}>Cerrar edición</button>
          </div>
          <details><summary>Cancelar actividad</summary><p>Se conservará en el historial.</p>
            <button className="button button-outline" type="button" onClick={() => void cambiar(true)}>Confirmar cancelación</button>
          </details>
        </fieldset>
      </form>}
      {a.fechaAtencion && <p>Fecha de atención {fechaVisible(a.fechaAtencion)}. Atendidos: {a.atendidos?.map(nombre).join(', ')}.</p>}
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
