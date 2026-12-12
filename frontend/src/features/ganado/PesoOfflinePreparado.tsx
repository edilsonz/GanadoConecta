import { useRef, useState, type FormEvent } from 'react'
import type { AccesoFichas } from '../../offline/bovedaFichasOffline'
import { tituloFichaPreparada } from '../../offline/bovedaFichasOffline'
import type { SolicitudPesoLocal } from '../../offline/eventosSanitariosPendientesDb'
import { guardarEventoSanitarioPendienteAutorizado } from '../../offline/registroSanidadOffline'
import { useProteccionActualizacionPwa } from '../../pwa/pwaActividad'
import { fechaHoyLima } from './formularioAnimal'

export function PesoOfflinePreparado({ acceso, onGuardado }: { acceso: AccesoFichas; onGuardado: () => void }) {
  const [animalId, setAnimalId] = useState('')
  const [kilos, setKilos] = useState('')
  const [fecha, setFecha] = useState('')
  const [observaciones, setObservaciones] = useState('')
  const [error, setError] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const enCurso = useRef(false)
  const pendiente = useRef<SolicitudPesoLocal | undefined>(undefined)
  useProteccionActualizacionPwa('peso-local:' + acceso.perfil.ganaderiaId, 'FORMULARIO',
    Boolean(ocupado || animalId || kilos || fecha || observaciones))

  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (enCurso.current || !acceso.puedeEscribir) return
    if (!acceso.copia.fichas.some(f => f.animalId === animalId && f.estado === 'ACTIVO')
      || !/^\d{1,9}(?:\.\d{1,3})?$/.test(kilos) || Number(kilos) <= 0
      || !fecha || fecha > fechaHoyLima()) {
      setError('Selecciona un animal confirmado y un peso válido de hasta tres decimales. La fecha no puede ser futura.')
      return
    }
    setMensaje('')
    setError('')
    enCurso.current = true
    setOcupado(true)
    if (!pendiente.current) {
      const id = crypto.randomUUID()
      pendiente.current = { tipo: 'REGISTRAR_PESO', operationId: id, eventId: id, schemaVersion: 1,
        kilos: Number(kilos), fecha, observaciones: observaciones.trim() || null }
    }
    try {
      const respuesta = await guardarEventoSanitarioPendienteAutorizado(acceso.perfil, animalId, pendiente.current)
      if (!respuesta.operacion) throw new Error()
      pendiente.current = undefined
      setAnimalId('')
      setKilos('')
      setFecha('')
      setObservaciones('')
      setMensaje('Pesaje local pendiente de sincronización. Todavía no aparece en los reportes.')
      onGuardado()
    } catch {
      setError('No se confirmó el guardado del pesaje. Puedes reintentar sin cambiar su identificador.')
    } finally {
      enCurso.current = false
      setOcupado(false)
    }
  }

  return <details className="gc-alta-local-reabierta">
    <summary>Registrar pesaje sin conexión</summary>
    <form onSubmit={guardar} aria-label="Pesaje provisional">
      <p>Elige una ficha confirmada. Las altas provisionales estarán disponibles cuando el servidor las confirme.</p>
      <fieldset disabled={ocupado || Boolean(pendiente.current)}>
        <label className="form-field">Animal preparado<select required value={animalId} onChange={e => setAnimalId(e.target.value)}>
          <option value="">Selecciona un animal confirmado</option>
          {acceso.copia.fichas.filter(f => f.estado === 'ACTIVO').map(f =>
            <option key={f.animalId} value={f.animalId}>{tituloFichaPreparada(f)}</option>)}
        </select></label>
        <label className="form-field">Peso en kilogramos<input type="number" min="0.001" step="0.001"
          max="999999999.999" required value={kilos} onChange={e => setKilos(e.target.value)}/></label>
        <label className="form-field">Fecha de medición<input type="date" max={fechaHoyLima()} required
          value={fecha} onChange={e => setFecha(e.target.value)}/></label>
        <label className="form-field">Observaciones del peso<textarea maxLength={2000} value={observaciones}
          onChange={e => setObservaciones(e.target.value)}/></label>
      </fieldset>
      {mensaje && <p role="status">{mensaje}</p>}
      {error && <p role="alert">{error}</p>}
      <button className="button button-primary" disabled={ocupado}>Guardar pesaje provisional</button>
    </form>
  </details>
}
