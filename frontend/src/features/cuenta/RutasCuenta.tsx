import { useEffect, useRef, useState, type FormEvent } from 'react'
import { VistaCuenta } from '../../app/layout/VistaCuenta'
import { CampoContrasena } from '../../shared/ui/CampoContrasena'
import { EstadoVisual } from '../../shared/ui/EstadoVisual'
import { Icono } from '../../shared/ui/Icono'
import { cuentaApi, FalloCuenta, mensajeCuenta } from './cuentasApi'

const confirmaciones = {
  '#verificar-correo': { titulo: 'Verifica tu correo', accion: 'Verificar mi correo', endpoint: '/auth/correo/verificacion/confirmar',
    descripcion: 'Confirma que esta dirección te pertenece para activar tu acceso a GanadoConecta.' },
  '#nueva-contrasena': { titulo: 'Elige una contraseña nueva', accion: 'Restablecer contraseña', endpoint: '/auth/contrasena/restablecer',
    descripcion: 'Cerramos las sesiones existentes al guardar el cambio. Luego podrás entrar con tu contraseña nueva.' },
  '#clave-inicial-correo': { titulo: 'Configura tu primera contraseña', accion: 'Guardar contraseña',
    endpoint: '/cuenta/contrasena/establecer/confirmar-correo',
    descripcion: 'Autoriza esta operación desde la misma sesión donde solicitaste el correo. Al guardar se cerrarán tus sesiones.' },
  '#confirmar-correo-anterior': { titulo: 'Autoriza el cambio de correo', accion: 'Autorizar cambio de correo', endpoint: '/auth/correo/cambio/confirmar',
    descripcion: 'Autoriza el cambio desde tu dirección actual. Tu correo sigue vigente hasta que ambas direcciones confirmen.',
    lado: 'CORREO_ANTERIOR' },
  '#confirmar-correo-nuevo': { titulo: 'Confirma tu nueva dirección', accion: 'Confirmar nueva dirección', endpoint: '/auth/correo/cambio/confirmar',
    descripcion: 'Confirma el acceso a esta dirección. El cambio requiere una confirmación desde cada bandeja.',
    lado: 'CORREO_NUEVO' },
} as const

type Progreso = { estado: 'PENDIENTE_ANTERIOR' | 'PENDIENTE_NUEVO' | 'COMPLETADO' }
type Resultado = { titulo: string; descripcion: string; completado: boolean }

export function rutaDeCuenta(ruta: string) {
  return Object.hasOwn(confirmaciones, ruta) || ruta === '#recuperar-contrasena' || ruta === '#verificacion-pendiente'
}

export function leerEnlace(hash: string) {
  const [ruta, consulta] = hash.split('?', 2)
  if (!Object.hasOwn(confirmaciones, ruta) || !consulta) return null
  const token = new URLSearchParams(consulta).get('token')
  return { ruta, token: token && /^[\w-]{43}$/.test(token) ? token : null }
}

let enlace: ReturnType<typeof leerEnlace> = null

function retirarTokenDeLaUbicacion() {
  const encontrado = leerEnlace(window.location.hash)
  if (!encontrado) {
    if (enlace?.ruta !== window.location.hash) enlace = null
    return
  }
  enlace = encontrado
  window.history.replaceState(window.history.state, '', encontrado.ruta)
}

if (typeof window !== 'undefined') {
  retirarTokenDeLaUbicacion()
  window.addEventListener('hashchange', retirarTokenDeLaUbicacion)
}

function progresoCorreo(progreso: Progreso): Resultado {
  if (progreso?.estado === 'COMPLETADO') {
    return { titulo: 'Correo actualizado', descripcion: 'Confirmaste ambas direcciones. Las sesiones anteriores se cerraron y ya puedes entrar con tu correo nuevo.', completado: true }
  }
  if (progreso?.estado === 'PENDIENTE_ANTERIOR' || progreso?.estado === 'PENDIENTE_NUEVO') {
    const direccion = progreso.estado === 'PENDIENTE_ANTERIOR' ? 'anterior' : 'nueva'
    return { titulo: 'Primera confirmación recibida', descripcion: 'Falta confirmar la dirección ' + direccion
      + '. El correo anterior sigue vigente.', completado: false }
  }
  return { titulo: 'Confirmación recibida', descripcion: 'Consulta el estado de tu correo al volver a iniciar sesión.', completado: false }
}

export function RutasCuenta({ ruta, tokenSesion, alRevocarSesiones }: {
  ruta: string; tokenSesion?: string; alRevocarSesiones: () => Promise<void>
}) {
  const [correo, setCorreo] = useState('')
  const [clave, setClave] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [esLegado, setLegado] = useState(false)
  const [resultado, setResultado] = useState<Resultado>()
  const [error, setError] = useState('')
  const [rechazado, setRechazado] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const ocupado = useRef(false)
  const encabezado = useRef<HTMLHeadingElement>(null)
  const confirmar = confirmaciones[ruta as keyof typeof confirmaciones]
  const claveInicial = ruta === '#clave-inicial-correo'
  const nueva = ruta === '#nueva-contrasena' || claveInicial
  const faltaSesion = claveInicial && !tokenSesion
  const recuperar = ruta === '#recuperar-contrasena'
  const titulo = confirmar?.titulo ?? (recuperar ? 'Recupera tu contraseña' : 'Verifica tu dirección')
  const descripcion = confirmar?.descripcion ?? (recuperar
    ? 'Escribe el correo con el que accedes a GanadoConecta para solicitar un enlace seguro.'
    : 'Solicita un enlace para confirmar tu correo y habilitar el acceso a tu cuenta.')
  const accion = confirmar?.accion ?? (recuperar ? 'Enviar enlace de recuperación' : 'Enviar enlace de verificación')
  const token = enlace?.ruta === ruta ? enlace.token : null
  const enlaceInvalido = Boolean(confirmar && (rechazado || !token))
  const verificacionEnSesion = Boolean(tokenSesion && resultado?.completado && ruta === '#verificar-correo')

  useEffect(() => {
    if (resultado || rechazado) encabezado.current?.focus()
  }, [resultado, rechazado])

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (ocupado.current || faltaSesion) return
    setError('')
    if (nueva && ([...clave].length < 15 || [...clave].length > 128 || clave !== confirmacion)) {
      setError(clave !== confirmacion ? 'Las contraseñas no coinciden.' : 'Usa entre 15 y 128 caracteres.')
      return
    }
    ocupado.current = true
    setEnviando(true)
    try {
      if (confirmar) {
        const cambio = await cuentaApi<Progreso>(confirmar.endpoint, 'POST', {
          token, ...(nueva ? { nuevaContrasena: clave } : {}),
          ...('lado' in confirmar ? { lado: confirmar.lado } : {}),
        }, claveInicial ? tokenSesion : undefined)
        enlace = null
        if (nueva || cambio?.estado === 'COMPLETADO') await alRevocarSesiones()
        setResultado(nueva ? { titulo: 'Contraseña actualizada', completado: true,
          descripcion: claveInicial ? 'Se cerraron las sesiones anteriores. Ya puedes iniciar sesión con tu contraseña o con Google.'
            : 'Se cerraron las sesiones anteriores. Inicia sesión con tu contraseña nueva.' }
          : 'lado' in confirmar ? progresoCorreo(cambio) : { titulo: '¡Correo verificado!', completado: true,
            descripcion: tokenSesion ? 'Tu dirección ya está verificada.' : 'Ya puedes iniciar sesión y entrar a tu espacio ganadero.' })
      } else {
        await cuentaApi(recuperar ? '/auth/contrasena/recuperar' : '/auth/correo/verificacion/solicitar', 'POST',
          esLegado && !recuperar ? { correo, contrasena: clave } : { correo })
        setResultado({ titulo: 'Revisa tu bandeja', completado: false,
          descripcion: 'Si corresponde, recibirás un mensaje con los siguientes pasos. Revisa también el correo no deseado.' })
      }
      setClave('')
      setConfirmacion('')
    } catch (fallo) {
      if (fallo instanceof FalloCuenta && fallo.codigo === 'ENLACE_INVALIDO') {
        enlace = null
        setRechazado(true)
        setClave('')
        setConfirmacion('')
      } else {
        setError(mensajeCuenta(fallo))
      }
    } finally {
      ocupado.current = false
      setEnviando(false)
    }
  }

  return <VistaCuenta tipo="acceso">
    <div className="cuenta-flujo">
      <span className="cuenta-medallon" data-tono={resultado?.completado ? 'verde' : enlaceInvalido ? 'ambar' : nueva || recuperar ? 'coral' : 'azul'}>
        <Icono nombre={resultado?.completado ? 'listo' : enlaceInvalido ? 'enlace' : nueva || recuperar ? 'candado' : 'correo'}/>
      </span>
      <h1 ref={encabezado} tabIndex={-1}>{resultado?.titulo ?? (enlaceInvalido ? 'Enlace no disponible' : titulo)}</h1>
      <p className="account-description">{resultado?.descripcion ?? (enlaceInvalido
        ? claveInicial ? 'El enlace venció, ya se usó o pertenece a otra sesión. Solicita uno nuevo desde Seguridad.'
          : 'El enlace es inválido, venció o ya fue utilizado. Si ya confirmaste la operación, vuelve a iniciar sesión.'
        : descripcion)}</p>
      {resultado || enlaceInvalido ? <div className="cuenta-acciones">
        <a className="button button-primary" href={verificacionEnSesion ? '#mi-cuenta' : '#iniciar-sesion'}>
          {verificacionEnSesion ? 'Ir a Mi cuenta' : 'Iniciar sesión'}
        </a>
        {enlaceInvalido && claveInicial && <a href="#mi-cuenta">Ir a Mi cuenta</a>}
        {enlaceInvalido && (!claveInicial && nueva || ruta === '#verificar-correo') &&
          <a href={nueva ? '#recuperar-contrasena' : '#verificacion-pendiente'}>Solicitar otro enlace</a>}
      </div> : <>
      <form onSubmit={enviar} aria-busy={enviando}>
        {error && <EstadoVisual tipo="error">{error}</EstadoVisual>}
        {faltaSesion && <EstadoVisual>Para continuar, abre el enlace en el mismo perfil del navegador donde lo solicitaste.</EstadoVisual>}
        {!confirmar && <label className="form-field">Correo electrónico
          <span className="cuenta-input-icono"><Icono nombre="correo"/>
            <input type="email" autoComplete="email" required maxLength={254} value={correo}
              onChange={e => setCorreo(e.target.value)} disabled={enviando}/>
          </span>
        </label>}
        {!confirmar && !recuperar && <label className="checkbox-field">
          <input type="checkbox" checked={esLegado} onChange={e => { setLegado(e.target.checked); setClave('') }}/>
          Ya tenía una cuenta antes de que se pidiera verificar el correo
        </label>}
        {(nueva || esLegado) && <div className="form-field">
          <CampoContrasena id="confirmar-clave-cuenta" etiqueta={nueva ? 'Contraseña nueva' : 'Contraseña actual'}
            name="contrasena" autoComplete={nueva ? 'new-password' : 'current-password'} value={clave} required
            aria-describedby={nueva ? 'requisito-restablecer' : undefined}
            onChange={e => setClave(e.target.value)} disabled={enviando || faltaSesion}/>
          {nueva && <small id="requisito-restablecer">Usa entre 15 y 128 caracteres.</small>}
        </div>}
        {nueva && <div className="form-field">
          <CampoContrasena id="repetir-clave-cuenta" etiqueta="Repite la contraseña nueva"
            name="confirmacion" autoComplete="new-password" value={confirmacion} required
            onChange={e => setConfirmacion(e.target.value)} disabled={enviando || faltaSesion}/>
        </div>}
        <button className="button button-primary" type="submit" disabled={enviando || faltaSesion}>
          {enviando ? 'Procesando…' : accion}
        </button>
      </form>
      <p className="cuenta-nota">{confirmar ? 'El enlace es personal y se puede usar una sola vez.'
        : 'El envío puede tardar unos minutos. Usa el enlace más reciente.'}</p>
      <a href="#iniciar-sesion">Volver a iniciar sesión</a>
      </>}
    </div>
  </VistaCuenta>
}
