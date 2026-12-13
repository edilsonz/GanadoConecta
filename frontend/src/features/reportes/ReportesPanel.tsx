import { useEffect, useRef, useState } from 'react'
import { ErrorAnimal, listarAnimales, type Animal } from '../ganado/animalesApi'
import { fechaVisible } from '../../shared/fechaVisible'
import { GraficoPeso } from '../produccion/GraficoPeso'
import { ErrorSolicitudPrivada } from '../../shared/api/solicitudPrivada'
import { consultarReporte, descargarReporte, type FiltrosReporte, type ReporteGanadero } from './reportesApi'
import './reportes.css'

const fechaLima = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
})
const etiqueta = (valor: string) => tipos[valor] ?? ({
  SIN_CATEGORIA: 'Sin categoría', PROGRAMADA: 'Programadas', VENCIDA: 'Vencidas', PENDIENTE: 'Para hoy',
  COMPLETADA: 'Realizadas', CANCELADA: 'Canceladas',
} as Record<string, string>)[valor] ?? valor.charAt(0) + valor.slice(1).toLowerCase()
const numero = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 3 })
const tipos: Record<string, string> = {
  VACUNACION: 'Vacunaciones', DESPARASITACION: 'Desparasitaciones', TRATAMIENTO_SANITARIO: 'Tratamientos sanitarios',
  BANO_ANTIPARASITARIO: 'Baños antiparasitarios', REVISION_VETERINARIA: 'Revisiones veterinarias',
}
const indicadoresReproduccion = {
  montas: 'Montas', inseminaciones: 'Inseminaciones', evaluaciones: 'Evaluaciones de gestación',
  confirmadas: 'Evaluaciones confirmadas', noConfirmadas: 'Evaluaciones no confirmadas',
  indeterminadas: 'Evaluaciones indeterminadas', partos: 'Partos registrados', crias: 'Crías vinculadas a partos',
} as const

type Props = { ganaderiaId: string; token: string; onSesionInvalida: () => void }

function Indicadores({ filas }: { filas: [string, number][] }) {
  return <dl className="reporte-indicadores">{filas.map(([nombre, total]) =>
    <div key={nombre}><dt>{nombre}</dt><dd>{numero.format(total)}</dd></div>)}</dl>
}

type Conteo = { tipo: string; total: number }

function TablaConteos({ datos, columna }: { datos: Conteo[]; columna: string }) {
  return <table className="workspace-table">
    <thead><tr><th scope="col">{columna}</th><th scope="col">Cantidad</th></tr></thead>
    <tbody>{datos.map(item => <tr key={item.tipo}><th scope="row">{etiqueta(item.tipo)}</th><td>{numero.format(item.total)}</td></tr>)}</tbody>
  </table>
}

function Barras({ titulo, datos, color }: { titulo: string; datos: Conteo[]; color: string }) {
  if (!datos.length) return null
  const maximo = Math.max(1, ...datos.map(item => item.total))
  return <section className={'reporte-barras ' + color} aria-label={titulo}>
    <h4>{titulo}</h4>
    <ul>{datos.map(item => <li key={item.tipo}>
      <span>{etiqueta(item.tipo)}</span><strong>{numero.format(item.total)}</strong>
      <span className="reporte-barra" aria-hidden="true"><i style={{ width: (item.total / maximo * 100) + '%' }} /></span>
    </li>)}</ul>
    <details className="reporte-tabla"><summary>Ver tabla de {titulo.toLowerCase()}</summary>
      <TablaConteos datos={datos} columna="Tipo" />
    </details>
  </section>
}

function Contenido({ datos, filtros }: { datos: ReporteGanadero; filtros: FiltrosReporte }) {
  const { sanidad, reproduccion, peso } = datos
  return (
    <>

      <div className="reporte-resumen-grid">
      {datos.inventario && <section className="reporte-tarjeta" aria-label="Inventario actual">
        <h3>Inventario actual</h3>
        {datos.inventario.total === 0 ? <p>No hay animales en este inventario.</p> : <Indicadores filas={[
          ['Bovinos', datos.inventario.total], ['Activos', datos.inventario.activos], ['Vendidos', datos.inventario.vendidos],
        ]} />}
        <p className="reporte-nota">Estado actual de {filtros.animalId ? 'la ficha seleccionada' : 'las fichas de la ganadería'}.</p>
        <Barras titulo="Distribución por categoría" datos={datos.inventario.categorias} color="inventario" />
      </section>}
      {datos.actividades && <section className="reporte-tarjeta" aria-label="Actividades y campañas del período">
        <h3>Actividades y campañas</h3>
        {datos.actividades.total === 0 ? <p>No hay actividades en este período.</p> : <Indicadores filas={[
          ['Actividades', datos.actividades.total], ['Campañas', datos.actividades.campanas],
        ]} />}
        <Barras titulo="Actividades por estado" datos={datos.actividades.estados} color="agenda" />
        {!!datos.actividades.estadosCampanas.length && <details className="reporte-tabla">
          <summary>Campañas por estado</summary>
          <TablaConteos datos={datos.actividades.estadosCampanas} columna="Estado" />
        </details>}
      </section>}
      <section className="reporte-tarjeta" data-modulo="sanidad" aria-labelledby="reporte-sanidad">
        <h3 id="reporte-sanidad">Reporte sanitario</h3>
        {sanidad.total === 0 ? <p>No hay eventos sanitarios confirmados para este filtro.</p> :
          <>
            <Indicadores filas={[[ 'Eventos confirmados', sanidad.total ]]} />
            <Barras titulo="Eventos sanitarios por tipo" datos={sanidad.porTipo} color="sanidad" />
          </>}
      </section>
      <section className="reporte-tarjeta" data-modulo="reproduccion" aria-labelledby="reporte-reproduccion">
        <h3 id="reporte-reproduccion">Reporte reproductivo</h3>
        {reproduccion.montas || reproduccion.inseminaciones || reproduccion.evaluaciones || reproduccion.partos
          ? <Indicadores filas={Object.keys(indicadoresReproduccion).map(clave => {
            const k = clave as keyof typeof indicadoresReproduccion
            return [indicadoresReproduccion[k], reproduccion[k]]
          })} /> : <p>No hay registros reproductivos para este filtro.</p>}
        {filtros.animalId && <p>En partos y crías, el filtro corresponde a la madre.</p>}
      </section>
      </div>
      <section className="reporte-tarjeta" data-modulo="produccion" aria-labelledby="reporte-productivo">
        <h3 id="reporte-productivo">Reporte productivo</h3>
        {!filtros.animalId ? <p>Elige un animal para consultar su evolución de peso.</p> :
          !peso.ultimo ? <p>No hay mediciones de peso para este filtro.</p> :
            <>
              <Indicadores filas={[[ 'Mediciones en el período', peso.total ], [ 'Último peso (kg)', peso.ultimo.kilos ]]} />
              <p>Último pesaje del período: {fechaVisible(peso.ultimo.fecha)}.</p>
              {peso.total > peso.mediciones.length && <p>Se muestran las {peso.mediciones.length} mediciones más recientes. Acota el período para consultar las anteriores.</p>}
              <div className="reporte-peso-grid">
              <div className="reporte-grafico"><GraficoPeso mediciones={peso.mediciones} /></div>
              <table className="reporte-pesos workspace-table">
                <caption>Mediciones y variaciones dentro del período</caption>
                <thead><tr><th scope="col">Fecha</th><th scope="col">Peso (kg)</th><th scope="col">Variación (kg)</th></tr></thead>
                <tbody>{peso.mediciones.map(m => <tr key={m.id}>
                  <td><time dateTime={m.fecha}>{fechaVisible(m.fecha)}</time></td><td>{numero.format(m.kilos)}</td>
                  <td>{m.variacion === null ? 'Sin anterior' : (m.variacion > 0 ? '+' : '') + numero.format(m.variacion)}</td>
                </tr>)}</tbody>
              </table>
              </div>
            </>}
      </section>
    </>
  )
}

function periodoInicial(): FiltrosReporte {
  const hoy = Date.now()
  return { desde: fechaLima.format(hoy - 29 * 86_400_000), hasta: fechaLima.format(hoy), animalId: '' }
}

export function ReportesPanel({ ganaderiaId, token, onSesionInvalida }: Props) {
  const [filtro, setFiltro] = useState(periodoInicial)
  const [consulta, setConsulta] = useState(filtro)
  const [respuesta, setRespuesta] = useState<{ datos: ReporteGanadero; filtros: FiltrosReporte; ganaderia: string; token: string }>()
  const [exportando, setExportando] = useState(false)
  const [errorExportar, setErrorExportar] = useState('')
  const [errorReporte, setErrorReporte] = useState('')
  const [errorFiltro, setErrorFiltro] = useState('')
  const [animales, setAnimales] = useState<Animal[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [errorAnimales, setErrorAnimales] = useState(false)
  const [cargandoAnimales, setCargandoAnimales] = useState(true)
  const [solicitudAnimales, setSolicitudAnimales] = useState<{ cursor?: string }>({})
  const [revision, setRevision] = useState(0)
  const consultaAnterior = useRef<string | undefined>(undefined)

  useEffect(() => {
    let vigente = true
    setRespuesta(undefined)
    setErrorReporte('')
    consultarReporte(ganaderiaId, token, consulta).then(datos => {
      if (vigente) setRespuesta({ datos, filtros: consulta, ganaderia: ganaderiaId, token })
    }).catch(fallo => {
      if (!vigente) return
      if (fallo instanceof ErrorSolicitudPrivada && fallo.estado === 401) onSesionInvalida()
      else if (fallo instanceof ErrorSolicitudPrivada && fallo.estado === 403) setErrorReporte('No tienes acceso a este reporte.')
      else setErrorReporte('No se pudo cargar el reporte.')
    })
    return () => { vigente = false }
  }, [ganaderiaId, token, consulta, revision, onSesionInvalida])

  useEffect(() => {
    let vigente = true
    setCargandoAnimales(true)
    setErrorAnimales(false)
    const ambito = ganaderiaId + ':' + token
    const continuar = consultaAnterior.current === ambito ? solicitudAnimales.cursor : undefined
    listarAnimales(ganaderiaId, token, continuar).then(pagina => {
      if (!vigente) return
      consultaAnterior.current = ambito
      setAnimales(actual => continuar
        ? [...actual, ...pagina.items.filter(a => !actual.some(previo => previo.animalId === a.animalId))]
        : pagina.items)
      setCursor(pagina.siguienteCursor)
    }).catch(fallo => {
      if (!vigente) return
      if (fallo instanceof ErrorAnimal && fallo.tipo === 'sesion') onSesionInvalida()
      else setErrorAnimales(true)
    }).finally(() => { if (vigente) setCargandoAnimales(false) })
    return () => { vigente = false }
  }, [ganaderiaId, token, solicitudAnimales, onSesionInvalida])

  const resultado = respuesta?.filtros === consulta && respuesta.ganaderia === ganaderiaId && respuesta.token === token
    ? respuesta.datos : undefined
  const filtrosEditados = filtro.desde !== consulta.desde || filtro.hasta !== consulta.hasta || filtro.animalId !== consulta.animalId
  const animalConsultado = animales.find(a => a.animalId === consulta.animalId)
  const exportacionEnCurso = useRef(false)

  async function exportar(formato: 'pdf' | 'xlsx') {
    if (!resultado || filtrosEditados || exportacionEnCurso.current) return
    exportacionEnCurso.current = true
    setExportando(true)
    setErrorExportar('')
    try { await descargarReporte(ganaderiaId, token, consulta, formato) }
    catch (error) {
      if (error instanceof ErrorSolicitudPrivada && error.estado === 401) onSesionInvalida()
      else setErrorExportar(error instanceof ErrorSolicitudPrivada && error.estado === 403
        ? 'Tu acceso al reporte ya no está vigente.' : 'No se pudo descargar el reporte. Verifica tu conexión.')
    } finally { exportacionEnCurso.current = false; setExportando(false) }
  }

  return (
    <section className="reportes-panel" aria-labelledby="titulo-reportes">
      <h2 id="titulo-reportes">Reportes</h2>
      <p>Consulta registros confirmados de esta ganadería. Las fechas corresponden a Lima.</p>
      <form className="reporte-filtros" onSubmit={e => {
        e.preventDefault()
        if (!filtro.desde || !filtro.hasta || filtro.desde > filtro.hasta) {
          setErrorFiltro('Elige un rango válido. «Desde» debe ser anterior o igual a «Hasta».')
          return
        }
        setErrorFiltro('')
        setErrorExportar('')
        setErrorReporte('')
        setConsulta({ ...filtro })
      }}>
        <label className="form-field">Desde<input type="date" value={filtro.desde} required
          onChange={e => setFiltro({ ...filtro, desde: e.target.value })} /></label>
        <label className="form-field">Hasta<input type="date" value={filtro.hasta} required
          onChange={e => setFiltro({ ...filtro, hasta: e.target.value })} /></label>
        <label className="form-field">Animal<select value={filtro.animalId}
          onChange={e => setFiltro({ ...filtro, animalId: e.target.value })}>
          <option value="">Todos los animales</option>
          {animales.map(a => <option key={a.animalId} value={a.animalId}>{a.nombre || a.areteFrente || a.animalId}</option>)}
        </select></label>
        <button className="button button-primary">Consultar reporte</button>
      </form>
      {errorFiltro && <p role="alert">{errorFiltro}</p>}
      {cargandoAnimales && <p role="status">Cargando animales para el filtro…</p>}
      {errorAnimales && <p role="alert">No se pudo consultar la lista de animales.</p>}
      {errorAnimales && <button type="button" className="button button-outline"
        onClick={() => setSolicitudAnimales({ ...solicitudAnimales })}>Reintentar lista de animales</button>}
      {cursor && !errorAnimales && <button type="button" className="button button-outline"
        disabled={cargandoAnimales} onClick={() => setSolicitudAnimales({ cursor })}>Cargar más animales</button>}
      {errorReporte ? <>
        <p role="alert">{errorReporte}</p>
        <button type="button" className="button button-outline" onClick={() => setRevision(n => n + 1)}>Reintentar reporte</button>
      </> : resultado ? <>
        <div className="reporte-alcance" aria-label="Filtros del resultado actual">
          <strong>{consulta.animalId ? animalConsultado?.nombre || animalConsultado?.areteFrente || 'Animal seleccionado' : 'Todos los animales'}</strong>
          <span>{fechaVisible(consulta.desde)} – {fechaVisible(consulta.hasta)} · fechas inclusivas</span>
          {filtrosEditados && <p role="status">Aplica los cambios con «Consultar reporte» para descargar el resultado.</p>}
        </div>
        <div className="catalog-actions" aria-label="Exportar reporte completo">
          <button className="button button-outline" type="button" disabled={exportando || filtrosEditados} onClick={() => void exportar('pdf')}>Descargar PDF</button>
          <button className="button button-outline" type="button" disabled={exportando || filtrosEditados} onClick={() => void exportar('xlsx')}>Descargar Excel</button>
        </div>
        {errorExportar && <p role="alert">{errorExportar}</p>}
        {exportando && <p role="status">Preparando descarga…</p>}
        <Contenido datos={resultado} filtros={consulta} />
      </>
        : <p role="status">Cargando reporte…</p>}
    </section>
  )
}
