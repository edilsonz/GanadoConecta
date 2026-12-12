import { useEffect, useState } from 'react'
import { listarAgenda, tiposActividad, type ActividadSanitaria } from '../../features/calendario/agendaSanitariaApi'
import { fechaHoyLima } from '../../features/ganado/formularioAnimal'
import { consultarAnimal, listarAnimales, ErrorAnimal, type PaginaAnimales } from '../../features/ganado/animalesApi'
import { consultarReporte, consultarResumen, type AnimalDeResumen, type ReporteGanadero, type ResumenGanadero } from '../../features/reportes/reportesApi'
import { consultarPesos, type HistorialPeso } from '../../features/produccion/pesosApi'
import { GraficoPeso } from '../../features/produccion/GraficoPeso'
import { ErrorSanidad } from '../../features/sanidad/vacunacionesApi'
import { ErrorSolicitudPrivada } from '../../shared/api/solicitudPrivada'
import { EstadoVisual } from '../../shared/ui/EstadoVisual'
import { Icono, type NombreIcono } from '../../shared/ui/Icono'
import campoAndino from '../../assets/marca/ganado-andino-640.webp'
import type { DestinoGanaderia, VistaGanaderia } from './EspacioGanaderia'

type Consulta<T> = { valor: T } | { error: true }
type Datos = {
  resumen?: Consulta<ResumenGanadero>
  reporte?: Consulta<ReporteGanadero>
  agenda?: Consulta<ActividadSanitaria[]>
  permisoDenegado?: boolean
}

type Props = {
  nombre?: string
  ganaderiaId: string
  token: string
  conectado: boolean
  accesoVigente: boolean
  accesoComprobado?: boolean
  puedeEscribir?: boolean
  navegar: (destino: VistaGanaderia, objetivo?: DestinoGanaderia) => void
  onSesionInvalida: () => void
}

const numero = new Intl.NumberFormat('es-PE')
const porcentaje = new Intl.NumberFormat('es-PE', { style: 'percent', maximumFractionDigits: 1 })
const fechaLarga = new Intl.DateTimeFormat('es-PE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
const fechaCorta = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const mostrarFecha = (fecha: string, formato = fechaCorta) => formato.format(new Date(fecha + 'T00:00:00Z'))
const nombreAnimal = (a: AnimalDeResumen) => a.nombre || a.areteFrente || 'Animal sin nombre'
const categorias: Record<string, string> = {
  VACA: 'Vacas', VAQUILLA: 'Vaquillas', TERNERA: 'Terneras', TERNERO: 'Terneros', TORO: 'Toros', TORETE: 'Toretes', SIN_CATEGORIA: 'Sin categoría',
}
const colores = ['#1b805a', '#5f9c73', '#7d57ba', '#3573ba', '#bb832e', '#d37579', '#667689']
const fallo = <T,>(dato: Consulta<T> | undefined) => Boolean(dato && 'error' in dato)
const valor = <T,>(dato: Consulta<T> | undefined) => dato && 'valor' in dato ? dato.valor : undefined

function codigoError(error: unknown) {
  if (error instanceof ErrorSolicitudPrivada) return error.estado
  if (error instanceof ErrorSanidad || error instanceof ErrorAnimal) {
    if (error.tipo === 'sesion') return 401
    if (error.tipo === 'permiso') return 403
  }
}

function TituloPanel({ icono, titulo, descripcion }: { icono: NombreIcono; titulo: string; descripcion: string }) {
  return <div className="hf-panel-titulo"><span className="hf-icono"><Icono nombre={icono}/></span><div><h3>{titulo}</h3><p>{descripcion}</p></div></div>
}

function Indicador({ icono, titulo, valor, detalle, abrir }: {
  icono: NombreIcono; titulo: string; valor: number | undefined; detalle: React.ReactNode; abrir: () => void
}) {
  return <button type="button" className="hf-indicador" data-modulo={icono} onClick={abrir}>
    <span className="hf-indicador-superior"><span className="hf-icono"><Icono nombre={icono}/></span><Icono nombre="flecha"/></span>
    <span className="hf-indicador-etiqueta">{titulo}</span>
    <strong>{valor === undefined ? '—' : numero.format(valor)}</strong>
    <span className="hf-indicador-nota">{detalle}</span>
  </button>
}

function Atajo({ icono, titulo, descripcion, abrir }: { icono: NombreIcono; titulo: string; descripcion: string; abrir: () => void }) {
  return <button type="button" data-modulo={icono} aria-label={titulo} onClick={abrir}>
    <span className="hf-icono"><Icono nombre={icono}/></span>
    <span><strong>{titulo}</strong><small>{descripcion}</small></span>
    <Icono nombre="flecha"/>
  </button>
}

function Composicion({ resumen }: { resumen: ResumenGanadero }) {
  if (!resumen.totalBovinos) return <EstadoVisual tipo="vacio">La distribución aparecerá cuando registres el primer bovino.</EstadoVisual>
  let avance = 0
  const anillos = resumen.categorias.map((item, i) => {
    const desde = avance
    avance += item.total * 100 / resumen.totalBovinos
    return colores[i % colores.length] + ' ' + desde + '% ' + avance + '%'
  })
  return <div className="hf-composicion-datos">
    <div className="hf-anillo" aria-hidden="true" style={{ background: 'conic-gradient(' + anillos.join(',') + ')' }}>
      <div><strong>{numero.format(resumen.totalBovinos)}</strong><span>bovinos</span></div>
    </div>
    <ul className="hf-leyenda" aria-label="Composición por categoría">
      {resumen.categorias.map((item, i) => <li key={item.tipo}>
        <i aria-hidden="true" style={{background: colores[i % colores.length]}}/><span>{categorias[item.tipo] ?? item.tipo}</span>
        <strong>{numero.format(item.total)}</strong><small>{porcentaje.format(item.total / resumen.totalBovinos)}</small>
      </li>)}
    </ul>
  </div>
}

function PanelPeso({ ganado, cargarMas, animalId, elegir, pesos, consultarDeNuevo, puedeEscribir, navegar, esperando, falloLista }: {
  ganado: AnimalDeResumen[]; cargarMas: (() => void) | null; animalId: string; elegir: (id: string) => void
  pesos: Consulta<HistorialPeso> | undefined; consultarDeNuevo: () => void; puedeEscribir?: boolean; navegar: Props['navegar']
  esperando: boolean; falloLista: boolean
}) {
  return <section className="hf-panel hf-pesos" data-modulo="produccion">
    <TituloPanel icono="produccion" titulo="Evolución de pesajes" descripcion="Historial de un bovino, en kilogramos"/>
    {ganado.length > 0 && <div className="hf-selector-grafico">
      <label className="form-field">Animal
        <select value={animalId} onChange={event => elegir(event.target.value)}>
          <option value="">Selecciona un animal</option>
          {ganado.map(a => <option key={a.animalId} value={a.animalId}>{nombreAnimal(a)}</option>)}
        </select>
      </label>
      {cargarMas && <button type="button" className="button button-outline" onClick={cargarMas}>Cargar más animales</button>}
    </div>}
    {!animalId && <EstadoVisual tipo={falloLista ? 'error' : esperando ? 'carga' : 'vacio'}>
      {falloLista ? 'No se pudo cargar el selector de animales.' : esperando ? 'Consultando los animales…'
        : ganado.length ? 'Elige un bovino para consultar sus mediciones.' : 'Registra un bovino para empezar su historial de peso.'}
    </EstadoVisual>}
    {animalId && !pesos && <EstadoVisual tipo="carga">Consultando pesajes…</EstadoVisual>}
    {fallo(pesos) && <EstadoVisual tipo="error">No se pudieron consultar los pesajes.
      <button type="button" className="button button-outline" onClick={consultarDeNuevo}>Reintentar pesajes</button></EstadoVisual>}
    {valor(pesos) && (valor(pesos)!.mediciones.length >= 2 ? <GraficoPeso mediciones={valor(pesos)!.mediciones}/>
      : <EstadoVisual tipo="vacio">
        {valor(pesos)!.ultimo ? 'Último peso: ' + numero.format(valor(pesos)!.ultimo!.kilos) + ' kg. Agrega otra medición para ver su evolución.'
          : 'Este animal todavía no tiene pesajes registrados.'}
        {puedeEscribir && <button type="button" className="button button-outline"
          onClick={() => navegar('produccion', { formulario: 'formulario-peso', animalId })}>Registrar peso</button>}
      </EstadoVisual>)}
  </section>
}

function Actividades({ agenda, ganado, navegar }: { agenda: Consulta<ActividadSanitaria[]> | undefined; ganado: AnimalDeResumen[]; navegar: Props['navegar'] }) {
  const actividades = (valor(agenda) ?? []).filter(a => a.estado === 'PENDIENTE')
    .sort((a,b) => a.fechaPrevista.localeCompare(b.fechaPrevista)).slice(0, 5)
  return <section className="hf-panel hf-actividades" data-modulo="calendario">
    <div className="hf-panel-heading">
      <TituloPanel icono="calendario" titulo="Operación diaria" descripcion="Alertas y próximas actividades"/>
      <button className="button button-outline" type="button" onClick={() => navegar('calendario')}>Abrir agenda</button>
    </div>
    {!agenda && <EstadoVisual tipo="carga">Consultando agenda…</EstadoVisual>}
    {fallo(agenda) && <EstadoVisual tipo="error">No se pudo consultar la agenda.</EstadoVisual>}
    {!!valor(agenda) && !actividades.length && <EstadoVisual tipo="vacio">No hay actividades abiertas. Usa el calendario para programar una.</EstadoVisual>}
    {actividades.length > 0 && <ul className="hf-lista-actividades">
      {actividades.map(a => {
        const animal = ganado.find(g => g.animalId === a.animalId)
        const grupo = !a.animalId ? (a.participantes?.length ?? 0) + ' participantes' : animal ? nombreAnimal(animal) : 'Actividad individual'
        const etiqueta = a.estadoVisible === 'VENCIDA' ? 'Vencida' : a.estadoVisible === 'PENDIENTE' ? 'Para hoy' : 'Próxima'
        return <li key={a.actividadId}><button type="button" onClick={() => navegar('calendario', { actividadId: a.actividadId })}>
          <time dateTime={a.fechaPrevista}>{mostrarFecha(a.fechaPrevista)}</time>
          <span><strong>{a.descripcion}</strong><small>{tiposActividad[a.tipo]} · {grupo}</small></span>
          <span className="hf-estado-actividad" data-estado={a.estadoVisible}>{etiqueta}</span>
          <Icono nombre="flecha"/>
        </button></li>
      })}
    </ul>}
  </section>
}

function ListaInicial({ resumen, agenda, navegar, puedeEscribir }: {
  resumen: ResumenGanadero; agenda?: ActividadSanitaria[]; navegar: Props['navegar']; puedeEscribir?: boolean
}) {
  const pasos = [
    ['Crear la ganadería', true], ['Registrar el primer bovino', resumen.totalBovinos > 0],
    ['Registrar un evento sanitario', resumen.tieneSanidad], ['Registrar un pesaje', Boolean(resumen.animalConPeso)],
    ['Programar una actividad', agenda ? agenda.length > 0 : undefined],
  ] as const
  return <section className="hf-panel hf-primeros-pasos">
    <TituloPanel icono="listo" titulo="Primeros pasos" descripcion={pasos.filter(p => p[1]).length + ' de 5 pasos confirmados'}/>
    <ol>{pasos.map(([etiqueta, completo], i) => <li key={etiqueta}>
      <span aria-hidden="true">{completo ? <Icono nombre="listo"/> : i + 1}</span>{etiqueta}
      <small>{completo ? 'Completado' : completo === false ? 'Pendiente' : 'Por consultar'}</small>
    </li>)}</ol>
    {puedeEscribir && resumen.totalBovinos === 0 &&
      <button className="button button-primary" type="button" onClick={() => navegar('ganado', { formulario: 'registro-animal' })}>Registrar primer bovino</button>}
  </section>
}

function InicioEnLinea({ ganaderiaId, token, navegar, onSesionInvalida, puedeEscribir }: Props) {
  const [datos, setDatos] = useState<Datos>({})
  const [revision, reintentar] = useState(0)
  const [seleccion, elegir] = useState<string>()
  const [pagina, setPagina] = useState<PaginaAnimales>()
  const [ganadoError, setGanadoError] = useState(false)
  const [animalesAgenda, setAnimalesAgenda] = useState<AnimalDeResumen[]>([])
  const [masEnCurso, setMasEnCurso] = useState(false)
  const [pesos, setPesos] = useState<{ animalId: string; consulta: Consulta<HistorialPeso> }>()
  const [revisionPesos, reintentarPesos] = useState(0)
  const [hoy] = useState(fechaHoyLima)
  const resumen = valor(datos.resumen)
  const reporte = valor(datos.reporte)
  const agenda = valor(datos.agenda)
  const animalId = seleccion ?? resumen?.animalConPeso?.animalId ?? ''
  const ganado = [...(pagina?.items ?? [])] as AnimalDeResumen[]
  if (resumen?.animalConPeso && !ganado.some(a => a.animalId === resumen.animalConPeso!.animalId)) ganado.push(resumen.animalConPeso)
  const idsFaltantesAgenda = agenda?.filter(a => a.estado === 'PENDIENTE').sort((a,b) => a.fechaPrevista.localeCompare(b.fechaPrevista))
    .slice(0,5).flatMap(a => a.animalId && !ganado.some(b => b.animalId === a.animalId) ? [a.animalId] : []).join(',') ?? ''

  useEffect(() => {
    let vigente = true
    if (!idsFaltantesAgenda || datos.permisoDenegado) return
    void Promise.allSettled([...new Set(idsFaltantesAgenda.split(','))].map(id => consultarAnimal(ganaderiaId, id, token)))
      .then(resultados => {
        if (vigente) setAnimalesAgenda(resultados.flatMap(r => r.status === 'fulfilled' ? [r.value] : []))
      })
    return () => { vigente = false }
  }, [idsFaltantesAgenda, datos.permisoDenegado, ganaderiaId, token])

  useEffect(() => {
    let vigente = true
    const desde = new Date(hoy + 'T00:00:00Z')
    desde.setUTCDate(desde.getUTCDate() - 29)
    setDatos({})
    setPagina(undefined)
    setGanadoError(false)
    function resolver<K extends keyof Datos, T>(clave: K, promesa: Promise<T>) {
      void promesa.then(resultado => {
        if (vigente) setDatos(actual => ({ ...actual, [clave]: { valor: resultado } }))
      }).catch(error => {
        if (!vigente) return
        const codigo = codigoError(error)
        if (codigo === 401) onSesionInvalida()
        setDatos(actual => ({ ...actual, [clave]: { error: true }, permisoDenegado: actual.permisoDenegado || codigo === 403 }))
      })
    }
    resolver('resumen', consultarResumen(ganaderiaId, token))
    resolver('reporte', consultarReporte(ganaderiaId, token, { desde: desde.toISOString().slice(0, 10), hasta: hoy, animalId: '' }))
    resolver('agenda', listarAgenda(ganaderiaId, token, { estado: 'PENDIENTE', limite: 8 }))
    void listarAnimales(ganaderiaId, token).then(p => { if (vigente) setPagina(p) })
      .catch(error => {
        if (!vigente) return
        if (codigoError(error) === 401) onSesionInvalida()
        if (codigoError(error) === 403) setDatos(actual => ({...actual, permisoDenegado: true}))
        setGanadoError(true)
      })
    return () => { vigente = false }
  }, [ganaderiaId, token, hoy, revision, onSesionInvalida])

  useEffect(() => {
    if (!animalId || datos.permisoDenegado) return
    let vigente = true
    setPesos(undefined)
    void consultarPesos(ganaderiaId, animalId, token).then(historial => {
      if (vigente) setPesos({ animalId, consulta: { valor: historial } })
    }).catch(error => {
      if (!vigente) return
      if (codigoError(error) === 401) onSesionInvalida()
      if (codigoError(error) === 403) setDatos(actual => ({...actual, permisoDenegado: true}))
      setPesos({ animalId, consulta: { error: true } })
    })
    return () => { vigente = false }
  }, [animalId, datos.permisoDenegado, ganaderiaId, token, revisionPesos, onSesionInvalida])

  async function cargarMas() {
    if (!pagina?.siguienteCursor || masEnCurso) return
    setMasEnCurso(true)
    setGanadoError(false)
    try {
      const nueva = await listarAnimales(ganaderiaId, token, pagina.siguienteCursor)
      setPagina(actual => ({ ...nueva, items: [...(actual?.items ?? []), ...nueva.items.filter(a => !actual?.items.some(b => a.animalId === b.animalId))] }))
    } catch (error) {
      if (codigoError(error) === 401) onSesionInvalida()
      if (codigoError(error) === 403) setDatos(actual => ({...actual, permisoDenegado: true}))
      setGanadoError(true)
    } finally { setMasEnCurso(false) }
  }

  if (datos.permisoDenegado) return <EstadoVisual tipo="error">Ya no tienes acceso al resumen de esta ganadería.</EstadoVisual>
  const pendientes = agenda?.filter(a => a.estado === 'PENDIENTE')
  const prioridad = resumen?.actividadesPrioritarias ?? pendientes?.filter(a => a.estadoVisible !== 'PROXIMA').length
  const campanasAbiertas = resumen?.campanasAbiertas ?? pendientes?.filter(a => a.tipo.startsWith('CAMPANA_')).length
  const nuevo = resumen?.totalBovinos === 0
  const muestraPasos = resumen && (!resumen.tieneSanidad || !resumen.animalConPeso || !agenda?.length)
  return <>
    {(fallo(datos.resumen) || fallo(datos.reporte) || fallo(datos.agenda) || ganadoError) && <div className="hf-error-resumen">
      <EstadoVisual tipo="error">Hay datos del resumen que no se pudieron cargar.</EstadoVisual>
      <button className="button button-outline" type="button" onClick={() => reintentar(n => n + 1)}>Actualizar resumen</button>
    </div>}
    {nuevo && <ListaInicial resumen={resumen} agenda={agenda} navegar={navegar} puedeEscribir={puedeEscribir}/>}
    <div className="hf-indicadores" aria-label="Indicadores principales" aria-busy={!datos.resumen || !datos.reporte || !datos.agenda}>
      <Indicador icono="ganado" titulo="Total histórico de bovinos" valor={resumen?.totalBovinos}
        detalle={resumen ? <><span>{numero.format(resumen.activos)} activos</span><span>{numero.format(resumen.vendidos)} vendidos</span></>
          : 'Fichas de la ganadería'} abrir={() => navegar('ganado')}/>
      <Indicador icono="sanidad" titulo="Eventos sanitarios" valor={reporte?.sanidad.total}
        detalle="Últimos 30 días" abrir={() => navegar('sanidad')}/>
      <Indicador icono="reproduccion" titulo="Evaluaciones confirmadas" valor={reporte?.reproduccion.confirmadas}
        detalle="Gestación · últimos 30 días" abrir={() => navegar('reproduccion')}/>
      <Indicador icono="calendario" titulo="Actividades pendientes" valor={resumen?.actividadesAbiertas ?? pendientes?.length}
        detalle={prioridad === undefined ? 'Actividades abiertas' : prioridad + ' para hoy o vencidas'} abrir={() => navegar('calendario')}/>
    </div>
    <div className="hf-cuadricula">
      <PanelPeso ganado={ganado} cargarMas={pagina?.siguienteCursor && !masEnCurso ? () => void cargarMas() : null}
        esperando={!pagina && !ganadoError} falloLista={ganadoError}
        animalId={animalId} elegir={elegir} pesos={pesos?.animalId === animalId ? pesos.consulta : undefined}
        consultarDeNuevo={() => reintentarPesos(n => n + 1)} puedeEscribir={puedeEscribir} navegar={navegar}/>
      <section className="hf-panel hf-composicion" data-modulo="ganado">
        <TituloPanel icono="ganado" titulo="Composición del ganado" descripcion="Una categoría por bovino registrado"/>
        {resumen ? <Composicion resumen={resumen}/> : <EstadoVisual tipo={fallo(datos.resumen) ? 'error' : 'carga'}>
          {fallo(datos.resumen) ? 'No se pudo consultar la composición.' : 'Consultando inventario…'}
        </EstadoVisual>}
      </section>
      <Actividades agenda={datos.agenda} ganado={[...ganado, ...animalesAgenda]} navegar={navegar}/>
      <section className="hf-panel hf-atajos" data-modulo="analisis">
        <TituloPanel icono="mas" titulo="Accesos rápidos" descripcion="En esta misma ganadería"/>
        <div className="hf-atajos-lista">
          {puedeEscribir && <>
            <Atajo icono="ganado" titulo="Registrar animal" descripcion="Abre una ficha nueva" abrir={() => navegar('ganado', { formulario: 'registro-animal' })}/>
            <Atajo icono="produccion" titulo="Registrar pesaje" descripcion="Añade una medición en kg" abrir={() => navegar('produccion', { formulario: 'formulario-peso', animalId: animalId || undefined })}/>
            <Atajo icono="sanidad" titulo="Registrar evento sanitario" descripcion="Añade una atención al historial" abrir={() => navegar('sanidad', { formulario: 'formulario-sanidad', animalId: animalId || undefined })}/>
            <Atajo icono="calendario" titulo="Programar actividad" descripcion="Anota una tarea o campaña" abrir={() => navegar('calendario', { formulario: 'formulario-agenda' })}/>
          </>}
          <Atajo icono="reportes" titulo="Consultar reportes" descripcion="Revisa los registros por período" abrir={() => navegar('reportes')}/>
        </div>
        {campanasAbiertas !== undefined && <p className="hf-atajos-nota">Campañas abiertas: {campanasAbiertas}.</p>}
      </section>
    </div>
    {!nuevo && muestraPasos && <ListaInicial resumen={resumen} agenda={agenda} navegar={navegar} puedeEscribir={puedeEscribir}/>}
  </>
}

export function InicioGanaderia(props: Props) {
  const hora = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'America/Lima' }).format(new Date()))
  const saludo = hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches'
  return <section className="producer-dashboard" aria-labelledby="producer-home-title">
    <div className="hf-bienvenida">
      <div><p>{saludo} <span aria-hidden="true">·</span> {mostrarFecha(fechaHoyLima(), fechaLarga)}</p>
        <h2 id="producer-home-title">{props.nombre ?? 'Resumen de la ganadería'}</h2>
        <p>Consulta tu ganado, organiza sus cuidados y sigue su evolución.</p>
        {props.puedeEscribir && <button className="button button-primary" type="button"
          onClick={() => props.navegar('ganado', { formulario: 'registro-animal' })}><Icono nombre="mas"/> Registrar un bovino</button>}
      </div>
      <figure><img src={campoAndino} alt="" width="640" height="360"/><figcaption>Escena de marca generada con IA</figcaption></figure>
    </div>
    {props.conectado && props.accesoVigente
      ? <InicioEnLinea key={props.ganaderiaId + ':' + props.token} {...props}/>
      : <EstadoVisual tipo={!props.conectado ? 'info' : props.accesoComprobado ? 'error' : 'carga'}>
        {!props.conectado ? 'Sin conexión. Recupera la conexión para consultar el resumen confirmado.'
          : props.accesoComprobado ? 'No se pudo comprobar el acceso a esta ganadería. Vuelve a seleccionarla para intentarlo.'
          : 'Comprobando el acceso a esta ganadería…'}
      </EstadoVisual>}
  </section>
}
