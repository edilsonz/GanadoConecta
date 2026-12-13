import { fechaVisible } from '../../shared/fechaVisible'
import { FormularioPlegable } from '../../shared/ui/FormularioPlegable'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { GraficoPeso } from './GraficoPeso'
import { ErrorSolicitudPrivada, solicitudPrivada } from '../../shared/api/solicitudPrivada'
import { rutaPesos, type MedicionPeso as Medicion, type HistorialPeso as Historial } from './pesosApi'
type Props = { ganaderiaId: string; animalId: string; token: string; puedeEscribir: boolean; onSesionInvalida: () => void }
const formato = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 3 })

export function PesosPanel({ ganaderiaId, animalId, token, puedeEscribir, onSesionInvalida }: Props) {
  const ruta = rutaPesos(ganaderiaId, animalId)
  const [historial, setHistorial] = useState<Historial>()
  const [estado, setEstado] = useState<'carga' | 'listo' | 'error'>('carga')
  const [revision, setRevision] = useState(0)
  const [kilos, setKilos] = useState('')
  const [fecha, setFecha] = useState('')
  const [notas, setNotas] = useState('')
  const [pendiente, setPendiente] = useState<Medicion>()
  const [mensaje, setMensaje] = useState('')
  const [enviando, setEnviando] = useState(false)
  const ocupado = useRef(false)

  useEffect(() => {
    let vigente = true
    void solicitudPrivada<Historial>(ruta, token).then(resultado => {
      if (vigente) { setHistorial(resultado); setEstado('listo') }
    }).catch(error => {
      if (!vigente) return
      setEstado('error')
      if (error instanceof ErrorSolicitudPrivada && [401,403].includes(error.estado)) {
        setHistorial(undefined)
        if (error.estado === 401) onSesionInvalida()
      }
    })
    return () => { vigente = false }
  }, [ruta, token, revision, onSesionInvalida])

  function actualizar() { setEstado('carga'); setRevision(n => n + 1) }

  async function guardar(e: FormEvent) {
    e.preventDefault()
    if (ocupado.current || !puedeEscribir) return
    const valor = Number(kilos)
    if (!pendiente && (!(valor > 0 && valor < 1e9) || !fecha)) {
      setMensaje('Ingresa un peso mayor que cero y la fecha de medición.')
      return
    }
    const dato = pendiente ?? { id: crypto.randomUUID(), kilos: valor, fecha, observaciones: notas || null }
    ocupado.current = true
    setEnviando(true)
    setPendiente(dato)
    setMensaje('')
    try {
      const recibo = await solicitudPrivada<{ id: string; resultado: string }>(ruta, token, 'POST', dato)
      if (recibo.id !== dato.id || !['APLICADO', 'REPROCESADO'].includes(recibo.resultado)) throw new Error()
      setPendiente(undefined); setKilos(''); setFecha(''); setNotas('')
      setMensaje('Medición registrada.')
      actualizar()
    } catch (error) {
      const codigo = error instanceof ErrorSolicitudPrivada ? error.estado : 0
      if ([400, 422, 409].includes(codigo)) setPendiente(undefined)
      if (codigo === 401) onSesionInvalida()
      setMensaje(codigo === 403 ? 'El servidor no autorizó el registro.'
        : codigo === 409 ? 'La medición entra en conflicto. Actualiza y revisa el historial.'
        : [400,422].includes(codigo) ? 'Revisa el peso, la fecha y las observaciones.'
          : 'No se recibió confirmación. Puedes reenviar la misma medición.')
    } finally { ocupado.current = false; setEnviando(false) }
  }

  return <section className="health-history" aria-label="Peso">
    <div className="animals-list-heading"><h4>Peso</h4>
      <button type="button" className="button button-outline" onClick={actualizar}>Actualizar pesos</button>
    </div>
    <div className="peso-layout">
    <div className="peso-historial">
    {estado === 'carga' && <p className="workspace-state" role="status">Consultando pesos…</p>}
    {estado === 'error' && <p role="alert">No se pudo cargar el historial de peso.</p>}
    {estado === 'listo' && historial?.mediciones.length === 0 && <p>Aún no hay mediciones de peso.</p>}
    {historial?.ultimo && <>
      <p><strong>Último peso</strong> {formato.format(historial.ultimo.kilos)} kg · {fechaVisible(historial.ultimo.fecha)}</p>
      <GraficoPeso mediciones={historial.mediciones} />
      <ol className="gc-cronologia" data-modulo="produccion">{historial.mediciones.map((m, i) => <li key={m.id}>
        <strong>{formato.format(m.kilos)} kg</strong> · <time dateTime={m.fecha}>{fechaVisible(m.fecha)}</time>
        {i > 0 && <p>Variación frente al {fechaVisible(historial.mediciones[i-1].fecha)}: {
          formato.format(Math.round((m.kilos - historial.mediciones[i-1].kilos) * 1000) / 1000)} kg</p>}
        {m.observaciones && <p>{m.observaciones}</p>}
      </li>).reverse()}</ol>
    </>}
    </div>
    {puedeEscribir && <FormularioPlegable titulo="Agregar pesaje"><form id="formulario-peso" className="animal-form" onSubmit={guardar}>
      <fieldset disabled={enviando || Boolean(pendiente)} style={{ minWidth: 0 }}>
        <div className="animal-fields-grid">
          <label className="form-field">Peso en kilogramos
            <input type="number" required min="0.001" max="999999999.999" step="0.001" value={kilos} onChange={e => setKilos(e.target.value)} />
          </label>
          <label className="form-field">Fecha de medición
            <input type="date" required value={fecha} onChange={e => setFecha(e.target.value)} />
          </label>
        </div>
        <label className="form-field">Observaciones del peso
          <textarea value={notas} maxLength={2000} onChange={e => setNotas(e.target.value)} />
        </label>
      </fieldset>
      <button className="button button-primary" disabled={enviando}>{pendiente ? 'Reintentar medición' : 'Guardar peso'}</button>
    </form></FormularioPlegable>}
    </div>
    {mensaje && <p role="status">{mensaje}</p>}
  </section>
}
