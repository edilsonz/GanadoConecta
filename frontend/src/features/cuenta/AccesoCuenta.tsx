import { FormEvent, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { VistaCuenta } from '../../app/layout/VistaCuenta'
import { CampoContrasena } from '../../shared/ui/CampoContrasena'
import { EstadoVisual } from '../../shared/ui/EstadoVisual'
import { Icono } from '../../shared/ui/Icono'
import { BotonGoogle } from './BotonGoogle'
import {
  cerrarSesionRemota,
  ErrorSesion,
  iniciarSesion,
  renovarSesionControlada,
  type SesionActiva,
} from './sesionApi'
import { bloquearContextosOfflineUsuario } from '../../offline/registroAnimalesOffline'
import { useProteccionActualizacionPwa } from '../../pwa/pwaActividad'

export const MARCA_CIERRE_PENDIENTE = 'ganadoconecta:salida-remota-pendiente'

const mensajesError = {
  credenciales: 'El correo o la contraseña no son válidos.',
  limite: 'Se alcanzó el límite temporal de intentos. Espera unos minutos antes de volver a intentar.',
  seguridad: 'No pudimos validar la seguridad de la solicitud. Actualiza la página e inténtalo otra vez.',
  conexion: 'No fue posible conectar con el servicio. Revisa tu conexión e inténtalo nuevamente.',
  sesion: 'Tu sesión terminó. Vuelve a iniciar sesión para continuar.',
  servicio: 'El acceso no está disponible en este momento. Inténtalo más tarde.',
  'correo-pendiente': 'Verifica tu correo antes de acceder.',
} as const

export function bloqueoTrasSalidaOffline(): boolean {
  try {
    return localStorage.getItem(MARCA_CIERRE_PENDIENTE) === '1'
  } catch {
    return true
  }
}

function leerCierrePendiente() {
  try {
    return localStorage.getItem(MARCA_CIERRE_PENDIENTE) === '1'
  } catch {
    return false
  }
}

function guardarCierrePendiente(pendiente: boolean) {
  try {
    if (pendiente) localStorage.setItem(MARCA_CIERRE_PENDIENTE, '1')
    else localStorage.removeItem(MARCA_CIERRE_PENDIENTE)
  } catch {
    // La sesión sigue cerrada localmente aunque el almacenamiento no esté disponible.
  }
}

type AccesoCuentaProps = {
  sesion: SesionActiva | null
  onSesionChange: (sesion: SesionActiva | null) => void
  puedeRegistrarse?: boolean
  vistaCuenta?: boolean
  perfilVisible?: boolean
  destinoSesion?: HTMLElement | null
  correoDisponible?: boolean
  googleClientId?: string | null
}

export function AccesoCuenta({ sesion, onSesionChange, puedeRegistrarse = true, vistaCuenta = true, destinoSesion,
  correoDisponible, googleClientId, perfilVisible }: AccesoCuentaProps) {
  const [correo, setCorreo] = useState('')
  const [contrasena, setContrasena] = useState('')
  const [restaurando, setRestaurando] = useState(true)
  const [enviando, setEnviando] = useState(false)
  const [mensajeError, setMensajeError] = useState<string | null>(null)
  const [errorCorreo, setErrorCorreo] = useState<string | null>(null)
  const envioEnCurso = useRef(false)
  const generacionSesion = useRef(0)
  useProteccionActualizacionPwa(
    'formulario-inicio-sesion',
    'FORMULARIO',
    Boolean(enviando || (!sesion && (correo || contrasena))),
  )

  useEffect(() => {
    let activo = true
    const generacion = generacionSesion.current
    async function restaurar() {
      if (leerCierrePendiente()) {
        try {
          await cerrarSesionRemota()
          guardarCierrePendiente(false)
        } catch {
          if (activo) setMensajeError('El cierre remoto sigue pendiente. Tus datos permanecen bloqueados en este dispositivo.')
        } finally {
          if (activo) setRestaurando(false)
        }
        return
      }

      try {
        const restaurada = await renovarSesionControlada()
        if (activo && generacionSesion.current === generacion) onSesionChange(restaurada)
      } catch (error) {
        if (activo && generacionSesion.current === generacion && error instanceof ErrorSesion && error.tipo !== 'sesion') {
          setMensajeError('No pudimos restaurar la sesión. Puedes iniciar sesión nuevamente.')
        }
      } finally {
        if (activo) setRestaurando(false)
      }
    }
    void restaurar()
    return () => { activo = false }
  }, [onSesionChange])

  useEffect(() => {
    if (!sesion) return
    let activo = true
    const generacion = generacionSesion.current
    const demora = Math.min(
      2_147_000_000,
      Math.max(0, Date.parse(sesion.expiresAt) - Date.now() - 60_000),
    )
    const temporizador = window.setTimeout(async () => {
      try {
        const renovada = await renovarSesionControlada()
        if (!activo || generacionSesion.current !== generacion) return
        if (renovada.usuarioId !== sesion.usuarioId) throw new ErrorSesion('sesion')
        onSesionChange({ ...renovada, correo: sesion.correo })
      } catch {
        if (!activo || generacionSesion.current !== generacion) return
        onSesionChange(null)
        try {
          await bloquearContextosOfflineUsuario(sesion.usuarioId)
          if (generacionSesion.current === generacion) {
            setMensajeError('No pudimos renovar la sesión de forma segura. Vuelve a iniciar sesión.')
          }
        } catch {
          if (generacionSesion.current === generacion) {
            setMensajeError('La sesión terminó y no pudimos actualizar el almacenamiento offline. Recupera la conexión e inicia sesión antes de continuar.')
          }
        }
      }
    }, demora)
    return () => {
      activo = false
      window.clearTimeout(temporizador)
    }
  }, [sesion, onSesionChange])

  async function enviar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (envioEnCurso.current) return
    const normalizado = correo.trim()
    if (!normalizado || !normalizado.includes('@')) {
      setErrorCorreo('Ingresa un correo electrónico válido.')
      setMensajeError(null)
      event.currentTarget.querySelector<HTMLInputElement>('#login-correo')?.focus()
      return
    }
    setErrorCorreo(null)
    if (!contrasena) {
      setMensajeError('Ingresa tu contraseña para continuar.')
      event.currentTarget.querySelector<HTMLInputElement>('#login-contrasena')?.focus()
      return
    }

    envioEnCurso.current = true
    generacionSesion.current += 1
    setEnviando(true)
    setErrorCorreo(null)
    setMensajeError(null)
    try {
      const nuevaSesion = await iniciarSesion(correo, contrasena)
      guardarCierrePendiente(false)
      onSesionChange(nuevaSesion)
      setContrasena('')
    } catch (error) {
      const fallo = error instanceof ErrorSesion ? error : new ErrorSesion('servicio')
      setMensajeError(mensajesError[fallo.tipo])
    } finally {
      envioEnCurso.current = false
      setEnviando(false)
    }
  }

  async function cerrar() {
    if (envioEnCurso.current) return
    envioEnCurso.current = true
    generacionSesion.current += 1
    const usuarioId = sesion?.usuarioId
    guardarCierrePendiente(true)
    onSesionChange(null)
    setEnviando(true)
    setMensajeError(null)
    let falloBloqueoLocal = false
    if (usuarioId) {
      try {
        await bloquearContextosOfflineUsuario(usuarioId)
      } catch {
        falloBloqueoLocal = true
      }
    }
    try {
      await cerrarSesionRemota()
      guardarCierrePendiente(false)
      if (falloBloqueoLocal) {
        setMensajeError('La sesión se cerró, pero no pudimos actualizar el almacenamiento offline. No uses este dispositivo sin conexión hasta volver a iniciar sesión.')
      }
    } catch {
      guardarCierrePendiente(true)
      setMensajeError(falloBloqueoLocal
        ? 'El cierre remoto y el bloqueo del almacenamiento offline siguen pendientes. No uses este dispositivo sin conexión hasta volver a iniciar sesión.'
        : 'Cierre remoto pendiente. La sesión está bloqueada en este dispositivo y se reintentará al volver.')
    } finally {
      envioEnCurso.current = false
      setEnviando(false)
    }
  }

  if (sesion) {
    const cuenta = <section className={perfilVisible ? 'cuenta-barra' : vistaCuenta ? 'account-session' : 'account-session account-session-compact'}
    id="iniciar-sesion" aria-labelledby={perfilVisible ? undefined : 'login-title'} aria-label={perfilVisible ? 'Acciones de cuenta' : undefined}>
    {!perfilVisible && (vistaCuenta ? <h1 id="login-title">Mi cuenta</h1> : <h2 id="login-title">Sesión activa</h2>)}
    {restaurando ? <EstadoVisual tipo="carga">Comprobando tu sesión…</EstadoVisual> :
          <div className="authenticated-view">
            {!perfilVisible && (sesion.correo
              ? <p className="session-email">{sesion.correo}</p>
              : <p className="session-email">Cuenta verificada</p>)}
            <button className="button button-outline logout-button" type="button" onClick={cerrar} disabled={enviando}>
              {destinoSesion && <Icono nombre="salir"/>}
              {enviando ? 'Cerrando sesión…' : 'Cerrar sesión'}
            </button>
          </div>}
    </section>
    return destinoSesion ? createPortal(cuenta, destinoSesion) : cuenta
  }

  return (
    <section id="iniciar-sesion" aria-labelledby="login-title">
      <VistaCuenta tipo="acceso">
        <h1 id="login-title">Iniciar sesión</h1>
        <p className="account-description">Consulta tus animales, actividades e historiales en un solo lugar.</p>
        {restaurando ? <EstadoVisual tipo="carga">Comprobando tu sesión…</EstadoVisual> : (
          <form onSubmit={enviar} noValidate aria-busy={enviando}>
            {mensajeError && <EstadoVisual tipo="error">{mensajeError}</EstadoVisual>}
            <div className="form-field">
              <label htmlFor="login-correo">Correo electrónico</label>
              <div className="cuenta-input-icono"><Icono nombre="correo"/>
              <input
                id="login-correo"
                name="correo"
                type="email"
                autoComplete="username"
                inputMode="email"
                value={correo}
                onChange={event => setCorreo(event.target.value)}
                aria-invalid={Boolean(errorCorreo)}
                aria-describedby={errorCorreo ? 'login-error-correo' : undefined}
                disabled={enviando}
                placeholder="nombre@correo.com"
              />
              </div>
              {errorCorreo && <span className="field-error" id="login-error-correo">{errorCorreo}</span>}
            </div>
            <div className="form-field">
              <CampoContrasena
                id="login-contrasena"
                etiqueta="Contraseña"
                name="contrasena"
                autoComplete="current-password"
                value={contrasena}
                onChange={event => setContrasena(event.target.value)}
                disabled={enviando}
              />
            </div>
            <button className="button button-primary submit-button" type="submit" disabled={enviando}>
              {enviando ? 'Iniciando sesión…' : 'Iniciar sesión'} <span aria-hidden="true">→</span>
            </button>
          </form>
        )}
        {!restaurando && googleClientId && <BotonGoogle clientId={googleClientId} intencion="ACCESO"
          onResultado={resultado => { if (resultado && 'accessToken' in resultado) onSesionChange(resultado) }}/>}
        {correoDisponible && <nav aria-label="Ayuda con el acceso" className="cuenta-ayuda">
          <a href="#recuperar-contrasena">Recuperar contraseña</a>
          <a href="#verificacion-pendiente">Reenviar verificación</a>
        </nav>}
        {puedeRegistrarse && <p className="account-alternate">¿Primera vez en GanadoConecta? <a href="#crear-cuenta">Crear cuenta</a></p>}
      </VistaCuenta>
    </section>
  )
}
