import { useRef, useState, type FormEvent } from 'react'
import { guardarRegistroPendienteAutorizado, listarPendientesAutorizados } from '../../offline/registroAnimalesOffline'
import type { AmbitoCola } from '../../offline/custodiaColaOffline'
import { useProteccionActualizacionPwa } from '../../pwa/pwaActividad'
import { crearSolicitud, formularioInicial, validarFormulario } from './formularioAnimal'
import type { SolicitudRegistroAnimal } from './animalesApi'

export function AltaOfflinePreparada({ ambito, onGuardado }: { ambito: AmbitoCola; onGuardado: () => void }) {
  const [formulario, setFormulario] = useState(formularioInicial)
  const [mensaje, setMensaje] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [cantidad, setCantidad] = useState<number>()
  const enCurso = useRef(false)
  const operacion = useRef<SolicitudRegistroAnimal | undefined>(undefined)
  useProteccionActualizacionPwa('alta-local-reabierta:' + ambito.ganaderiaId, 'FORMULARIO',
    Boolean(enviando || formulario.nombre || formulario.sexo || formulario.observaciones))

  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (enCurso.current) return
    const errores = validarFormulario(formulario)
    if (Object.keys(errores).length) { setError(Object.values(errores)[0]); return }
    setError('')
    setMensaje('')
    enCurso.current = true
    setEnviando(true)
    operacion.current ??= crearSolicitud(formulario, crypto.randomUUID())
    try {
      const resultado = await guardarRegistroPendienteAutorizado(ambito, operacion.current)
      if (!resultado.operacion) {
        setError('La autorización local ya no permite registrar.')
        return
      }
      operacion.current = undefined
      setFormulario(formularioInicial)
      setMensaje('Bovino guardado en este dispositivo. Pendiente de sincronización.')
      onGuardado()
      try { setCantidad((await listarPendientesAutorizados(ambito)).operaciones.length) } catch { /* Se guardó la operación. */ }
    } catch {
      setError('No se confirmó el guardado local. Puedes reintentar con los mismos identificadores.')
    } finally {
      enCurso.current = false
      setEnviando(false)
    }
  }

  return <details className="gc-alta-local-reabierta">
    <summary>Registrar bovino sin conexión</summary>
    <form onSubmit={guardar} noValidate aria-label="Alta provisional tras desbloqueo">
      <label className="form-field">Sexo (obligatorio)
        <select value={formulario.sexo} disabled={enviando || Boolean(operacion.current)}
          onChange={e => setFormulario({ ...formulario, sexo: e.target.value as typeof formulario.sexo })}>
          <option value="">Selecciona el sexo</option><option value="HEMBRA">Hembra</option><option value="MACHO">Macho</option>
        </select>
      </label>
      <label className="form-field">Nombre
        <input maxLength={100} value={formulario.nombre} disabled={enviando || Boolean(operacion.current)}
          onChange={e => setFormulario({ ...formulario, nombre: e.target.value })}/>
      </label>
      <label className="form-field">Observaciones
        <textarea maxLength={2000} value={formulario.observaciones} disabled={enviando || Boolean(operacion.current)}
          onChange={e => setFormulario({ ...formulario, observaciones: e.target.value })}/>
      </label>
      {mensaje && <p role="status">{mensaje}{cantidad != null && ` Altas pendientes: ${cantidad}.`}</p>}
      {error && <p role="alert">{error}</p>}
      <button className="button button-primary" disabled={enviando}>Guardar alta provisional</button>
    </form>
  </details>
}
