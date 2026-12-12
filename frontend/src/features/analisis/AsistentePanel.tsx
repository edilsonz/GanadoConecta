import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ErrorSolicitudPrivada } from '../../shared/api/solicitudPrivada'
import type { FiltrosReporte } from '../reportes/reportesApi'
import { preguntarAsistente, type RespuestaAsistente, type SeguimientoAsistente, type TemaAsistente } from './analisisApi'

const temas = {
  PESO: ['Peso', '¿Cuál fue el último pesaje?', '¿Cuánto cambió el peso entre los últimos pesajes?'],
  SANIDAD: ['Sanidad', '¿Qué eventos sanitarios tiene registrados?'],
  REPRODUCCION: ['Reproducción', '¿Qué eventos reproductivos constan?'],
  AGENDA: ['Calendario', '¿Qué actividades pendientes tengo?'],
  INVENTARIO: ['Inventario', '¿Cuántos animales están registrados?', '¿Cómo se distribuye el ganado?'],
} as const

type Props = { ganaderiaId: string; ganaderiaNombre?: string; token: string; filtros: FiltrosReporte; animal: string; onSesionInvalida: () => void }
type Turno = { id: number; pregunta: string; respuesta?: RespuestaAsistente; error?: string; contexto?: SeguimientoAsistente | null }
const fecha = (iso: string) => iso.split('-').reverse().join('/')
const kilos = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 3 })
const kilosConSigno = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 3, signDisplay: 'exceptZero' })

export function AsistentePanel({ ganaderiaId, ganaderiaNombre, token, filtros, animal, onSesionInvalida }: Props) {
  const [tema, setTema] = useState<TemaAsistente>('PESO')
  const [pregunta, setPregunta] = useState('')
  const [turnos, setTurnos] = useState<Turno[]>([])
  const [validacion, setValidacion] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [estado, setEstado] = useState('')
  const siguiente = useRef(0)
  const peticion = useRef<AbortController | null>(null)
  const seguimiento = useRef<SeguimientoAsistente>(undefined)
  const campo = useRef<HTMLTextAreaElement>(null)
  const conversacion = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (conversacion.current) conversacion.current.scrollTop = conversacion.current.scrollHeight
  }, [turnos])

  useEffect(() => () => { peticion.current?.abort() }, [])

  function cancelar() {
    peticion.current?.abort()
    peticion.current = null
    setOcupado(false)
    setTurnos(anteriores => anteriores.filter(t => t.respuesta || t.error))
    setEstado('Consulta cancelada.')
    campo.current?.focus()
  }

  function reiniciar() {
    cancelar()
    seguimiento.current = undefined
    setTurnos([])
    setPregunta('')
    setValidacion('')
    setEstado('')
  }

  async function consultar(texto: string, id = ++siguiente.current, contexto = seguimiento.current ?? null) {
    if (!texto || peticion.current) return
    if (tema !== 'AGENDA' && tema !== 'INVENTARIO' && !filtros.animalId) {
      setValidacion('Elige un animal y pulsa «Aplicar contexto».')
      return
    }
    setValidacion('')
    const control = new AbortController()
    peticion.current = control
    setOcupado(true)
    setPregunta('')
    setEstado('Consultando registros autorizados…')
    setTurnos(previos => [...previos.filter(t => t.id !== id).slice(-7), { id, pregunta: texto, contexto }])
    const registrar = (resultado: Partial<Turno>) => {
      if (peticion.current === control) setTurnos(previos => previos.map(t => t.id === id ? { ...t, ...resultado } : t))
    }
    try {
      const respuesta = await preguntarAsistente(ganaderiaId, token, texto, tema, filtros, {
        signal: control.signal, seguimiento: contexto ?? undefined,
      })
      if (peticion.current !== control) return
      seguimiento.current = respuesta.seguimiento ?? undefined
      registrar({ respuesta })
      setEstado(respuesta.origen === 'REGISTROS' ? 'Resumen de registros confirmados.' : 'Consulta completada.')
    } catch (fallo) {
      if (peticion.current !== control || control.signal.aborted) return
      const codigo = fallo instanceof ErrorSolicitudPrivada ? fallo.estado : undefined
      if (codigo === 401) onSesionInvalida()
      if (codigo === 401 || codigo === 403) {
        seguimiento.current = undefined
        setTurnos([{ id, pregunta: '', error: 'No tienes acceso al ámbito de esta consulta.' }])
      } else {
        registrar({ error: codigo === 429 ? 'El asistente está ocupado. Inténtalo de nuevo en unos segundos.'
          : 'El asistente no está disponible en este momento. Los análisis y las alertas siguen disponibles.' })
      }
      setEstado('La consulta no se completó.')
    } finally {
      if (peticion.current === control) {
        peticion.current = null
        setOcupado(false)
      }
    }
  }

  function enviar(evento: FormEvent) {
    evento.preventDefault()
    void consultar(pregunta.trim())
  }

  async function copiar(texto: string) {
    try {
      await navigator.clipboard.writeText(texto)
      setEstado('Respuesta copiada.')
    } catch {
      setEstado('No pudimos copiar la respuesta.')
    }
  }

  return <section className="analisis-tarjeta asistente-panel" aria-labelledby="analisis-asistente">
    <header className="asistente-encabezado">
      <div><h3 id="analisis-asistente">Asistente ganadero</h3><p>Consulta hechos confirmados de tu ganadería. El asistente no reemplaza la valoración veterinaria.</p></div>
      <button type="button" className="button button-outline" onClick={reiniciar}>Nueva conversación</button>
    </header>
    <p className="asistente-ambito">
      {ganaderiaNombre && <strong>{ganaderiaNombre} · </strong>}
      {tema === 'INVENTARIO' ? 'Inventario actual de la ganadería' : `${animal || 'Todos los animales'} · ${fecha(filtros.desde)} a ${fecha(filtros.hasta)}`}
    </p>
    <div role="log" aria-label="Conversación de esta vista" className="asistente-conversacion" tabIndex={0} ref={conversacion}>
      {turnos.map(turno => <article key={turno.id}>
        {turno.pregunta && <p className="asistente-pregunta"><strong>Tú</strong> {turno.pregunta}</p>}
        {turno.error ? <div className="visual-state" data-tipo="error">
          <p role="alert">{turno.error}</p>
          {turno.pregunta && <button type="button" className="button button-outline" disabled={ocupado}
            onClick={() => void consultar(turno.pregunta, turno.id, turno.contexto ?? null)}>Reintentar consulta</button>}
        </div> : turno.respuesta && <>
          <div className="asistente-respuesta">
            <p><strong>{turno.respuesta.estado !== 'RESPUESTA' ? 'Consulta sin respuesta' : turno.respuesta.origen === 'REGISTROS' ? 'Resumen de registros' : 'Qwen local'}</strong> <span>{turno.respuesta.texto}</span></p>
            {turno.respuesta.pesaje && <dl className="asistente-hechos">
              {turno.respuesta.pesaje.anterior && <div><dt>Peso anterior</dt>
                <dd>{kilos.format(turno.respuesta.pesaje.anterior.kilos)} kg</dd>
                <dd><time dateTime={turno.respuesta.pesaje.anterior.fecha}>{fecha(turno.respuesta.pesaje.anterior.fecha)}</time></dd>
              </div>}
              <div><dt>Último peso</dt><dd>{kilos.format(turno.respuesta.pesaje.ultimo.kilos)} kg</dd>
                <dd><time dateTime={turno.respuesta.pesaje.ultimo.fecha}>{fecha(turno.respuesta.pesaje.ultimo.fecha)}</time></dd></div>
              {turno.respuesta.pesaje.variacionKilos != null && <div><dt>Variación</dt>
                <dd>{kilosConSigno.format(turno.respuesta.pesaje.variacionKilos)} kg</dd></div>}
            </dl>}
            {turno.respuesta.fuentes.length > 0 && <ul aria-label="Registros de origen">
              {turno.respuesta.fuentes.map(f => <li key={f.registroId}>{f.tipo} · <time dateTime={f.fecha}>{fecha(f.fecha)}</time></li>)}
            </ul>}
            {turno.respuesta.estado === 'RESPUESTA' && <button type="button" className="button button-outline"
              onClick={() => void copiar(turno.respuesta!.texto)}>Copiar respuesta</button>}
          </div>
        </>}
      </article>)}
    </div>
    {estado && <p role="status">{estado}</p>}
    <form className="asistente-formulario" onSubmit={enviar}>
      <label className="form-field">Tema<select value={tema}
        onChange={e => { reiniciar(); setTema(e.target.value as TemaAsistente) }}>
        {Object.entries(temas).map(([id, [nombre]]) => <option key={id} value={id}>{nombre}</option>)}
      </select></label>
      <div className="asistente-sugerencias">
        {temas[tema].slice(1).map(sugerencia => <button type="button" key={sugerencia} className="button button-outline"
          disabled={ocupado} onClick={() => { setPregunta(sugerencia); campo.current?.focus() }}>{sugerencia}</button>)}
      </div>
      <label className="form-field">Pregunta<textarea ref={campo} rows={2} required maxLength={400} value={pregunta}
        onChange={e => setPregunta(e.target.value)} disabled={ocupado}/></label>
      <div className="asistente-sugerencias">
        <button type="submit" className="button button-primary" disabled={ocupado}>Preguntar</button>
        {ocupado && <button type="button" className="button button-outline" onClick={cancelar}>Detener consulta</button>}
      </div>
    </form>
    {validacion && <p role="alert">{validacion}</p>}
  </section>
}
