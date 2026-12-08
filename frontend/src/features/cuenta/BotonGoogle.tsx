import { useCallback, useEffect, useRef, useState } from 'react'
import { EstadoVisual } from '../../shared/ui/EstadoVisual'
import { cuentaApi, FalloCuenta, mensajeCuenta } from './cuentasApi'
import type { SesionActiva } from './sesionApi'

type Respuesta = { credential?: string }
type GIS = {
  initialize: (opciones: { client_id: string; nonce: string; callback: (respuesta: Respuesta) => void
    essential_claims?: string; ux_mode: 'popup'; auto_select: false }) => void
  renderButton: (elemento: HTMLElement, opciones: object) => void
}
type Desafio = { intentoId: string; nonce: string; vigenciaSegundos: number }
export type ResultadoGoogle = SesionActiva | { prueba: string } | null
type VentanaGIS = Window & { google?: { accounts?: { id?: GIS } } }
let cargaGIS: Promise<GIS> | undefined

function obtenerGIS(): Promise<GIS> {
  const ventana = window as VentanaGIS
  const api = ventana.google?.accounts?.id
  if (api) return Promise.resolve(api)
  if (!cargaGIS) {
    cargaGIS = new Promise<GIS>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://accounts.google.com/gsi/client?hl=es'
      script.async = true
      script.referrerPolicy = 'strict-origin-when-cross-origin'
      script.onload = () => {
        const google = ventana.google?.accounts?.id
        if (google) resolve(google)
        else { script.remove(); reject(new Error('GIS indisponible')) }
      }
      script.onerror = () => { script.remove(); reject(new Error('GIS indisponible')) }
      document.head.append(script)
    }).catch(error => { cargaGIS = undefined; throw error })
  }
  return cargaGIS
}

type Props = {
  clientId: string; intencion: 'ACCESO' | 'ALTA' | 'VINCULAR' | 'REAUTENTICAR'
  token?: string; contrasenaActual?: string; proposito?: 'CLAVE' | 'CORREO'
  onResultado: (resultado: ResultadoGoogle) => void
}

export function BotonGoogle({ clientId, intencion, token, contrasenaActual, proposito, onResultado }: Props) {
  const cargaAutomatica = intencion !== 'VINCULAR'
  const caja = useRef<HTMLDivElement>(null)
  const tarea = useRef<AbortController | null>(null)
  const accion = useRef(onResultado)
  const [estado, setEstado] = useState<'inicial' | 'cargando' | 'listo' | 'enviando' | 'reintento'>('inicial')
  const [error, setError] = useState('')
  const [vencimiento, setVencimiento] = useState<number>()

  useEffect(() => { accion.current = onResultado }, [onResultado])

  const preparar = useCallback(async () => {
    tarea.current?.abort()
    const intentoActual = new AbortController()
    tarea.current = intentoActual
    const { signal } = intentoActual
    caja.current?.replaceChildren()
    setEstado('cargando')
    setError('')
    setVencimiento(undefined)
    try {
      const google = await obtenerGIS()
      if (signal.aborted) return
      const inicio = Date.now()
      const intento = await cuentaApi<Desafio>('/auth/google/desafio', 'POST',
        { intencion, contrasenaActual, proposito }, token, signal)
      if (!caja.current || signal.aborted) return
      let enviado = false
      google.initialize({ client_id: clientId, nonce: intento.nonce, ux_mode: 'popup', auto_select: false,
        ...(intencion === 'REAUTENTICAR' ? { essential_claims: 'auth_time' } : {}),
        callback: async respuesta => {
          if (enviado || signal.aborted || !respuesta.credential) return
          enviado = true
          setEstado('enviando')
          setVencimiento(undefined)
          try {
            const resultado = await cuentaApi<ResultadoGoogle>('/auth/google', 'POST',
              { intentoId: intento.intentoId, credential: respuesta.credential }, token, signal)
            if (!signal.aborted) accion.current(resultado)
          } catch (fallo) {
            if (!signal.aborted) {
              setError(intencion === 'ACCESO' && fallo instanceof FalloCuenta && fallo.estado === 409
                ? 'Este acceso con Google no está vinculado. Entra con tu método habitual y vincúlalo en Seguridad.'
                : mensajeCuenta(fallo))
            }
          } finally {
            if (!signal.aborted) {
              caja.current?.replaceChildren()
              setEstado('reintento')
            }
          }
        } })
      google.renderButton(caja.current, { type: 'standard', theme: 'outline', size: 'large',
        shape: 'rectangular', text: 'continue_with', locale: 'es' })
      setVencimiento(inicio + intento.vigenciaSegundos * 1000)
      setEstado('listo')
    } catch (fallo) {
      if (!signal.aborted) {
        setError(fallo instanceof FalloCuenta ? mensajeCuenta(fallo) : 'No se pudo cargar el acceso oficial de Google.')
        setEstado('reintento')
      }
    }
  }, [clientId, contrasenaActual, intencion, proposito, token])

  useEffect(() => {
    let vigente = true
    if (cargaAutomatica) queueMicrotask(() => { if (vigente) void preparar() })
    else setEstado('inicial')
    return () => {
      vigente = false
      tarea.current?.abort()
      caja.current?.replaceChildren()
    }
  }, [cargaAutomatica, preparar])

  useEffect(() => {
    if (estado !== 'listo' || vencimiento === undefined) return
    const reloj = window.setTimeout(() => {
      tarea.current?.abort()
      caja.current?.replaceChildren()
      setEstado('reintento')
      setError('El intento con Google venció. Puedes preparar otro.')
    }, Math.max(0, vencimiento - Date.now()))
    return () => window.clearTimeout(reloj)
  }, [estado, vencimiento])

  const ocupado = estado === 'cargando' || estado === 'enviando'
  return <div className="cuenta-google" aria-busy={ocupado}>
    {(estado === 'cargando' || (estado === 'inicial' && cargaAutomatica)) &&
      <EstadoVisual tipo="carga">Cargando acceso con Google…</EstadoVisual>}
    {estado === 'enviando' && <EstadoVisual tipo="carga">Comprobando el acceso con Google…</EstadoVisual>}
    {estado === 'inicial' && !cargaAutomatica && <button className="button button-outline" type="button"
      onClick={() => void preparar()}>Verificar contraseña para vincular Google</button>}
    {estado === 'reintento' && <button className="button button-outline" type="button"
      onClick={() => void preparar()}>Volver a intentar con Google</button>}
    <div ref={caja}/>
    {error && <EstadoVisual tipo="error">{error}</EstadoVisual>}
  </div>
}
