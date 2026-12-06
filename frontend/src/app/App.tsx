import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ApiStatus } from './ApiStatus'
import { AccesoCuenta } from '../features/cuenta/AccesoCuenta'
import { GanaderiasPanel } from '../features/ganaderias/GanaderiasPanel'
import { RegistroCuenta } from '../features/cuenta/RegistroCuenta'
import { CatalogoPanel } from '../features/catalogo/CatalogoPanel'
import { ModeracionPanel } from '../features/catalogo/ModeracionPanel'
import { AdministracionPanel } from '../features/administracion/AdministracionPanel'
import { consultarPermisoAdministrativo } from '../features/administracion/administracionApi'
import type { SesionActiva } from '../features/cuenta/sesionApi'
import { bloquearContextosOfflineUsuario } from '../offline/registroAnimalesOffline'
import marca from '../assets/marca/ganadoconecta-marca.png'
import { Portada } from './layout/Portada'
import { VistaCuenta } from './layout/VistaCuenta'
import { EstadoVisual } from '../shared/ui/EstadoVisual'
import {
  AccesoOfflineSeguro,
  PwaEstado,
  useEstadoConexion,
} from '../pwa/PwaEstado'

function observarNavegacion(cambio: () => void) {
  window.addEventListener('hashchange', cambio)
  return () => window.removeEventListener('hashchange', cambio)
}

const vistaActual = () => window.location.hash

export default function App() {
  const [sesion, setSesion] = useState<SesionActiva | null>(null)
  const [cuentaEn, setCuentaEn] = useState<HTMLDivElement | null>(null)
  const [instalarEn, setInstalarEn] = useState<HTMLDivElement | null>(null)
  const conectado = useEstadoConexion()
  const vista = useSyncExternalStore(observarNavegacion, vistaActual)
  const contenido = useRef<HTMLElement>(null)
  const ultimaVista = useRef(vista)
  const registroAbierto = import.meta.env.VITE_REGISTRO_PUBLICO !== 'false'
  const puedeRegistrarse = registroAbierto && conectado && !sesion
  const mostrarCatalogo = vista === '#catalogo'
  const token = sesion?.accessToken
  const [permisoAdministracion, setPermisoAdministracion] = useState<string>()
  const puedeAdministrar = conectado && Boolean(token && permisoAdministracion === token)
  const mostrarAdministracion = vista === '#administracion' && puedeAdministrar
  const vistaExterna = mostrarCatalogo || mostrarAdministracion
  const mostrarRegistro = !vistaExterna && conectado && !sesion && vista === '#crear-cuenta'
  const mostrarAcceso = !vistaExterna && (sesion ? vista === '#mi-cuenta' : conectado &&
    ['#iniciar-sesion', '#mi-cuenta', '#mis-ganaderias'].includes(vista))
  const mostrarPortada = !sesion && !vistaExterna && !mostrarRegistro && !mostrarAcceso
  const espacioActivo = Boolean(sesion && cuentaEn && !vistaExterna && !mostrarAcceso)
  const cambiarSesion = useCallback((activa: SesionActiva | null) => {
    setSesion(activa)
    if (activa && ['#iniciar-sesion', '#crear-cuenta'].includes(vistaActual())) {
      window.location.replace('#mis-ganaderias')
    }
    if (!activa && vistaActual() === '#mi-cuenta') window.location.replace('#iniciar-sesion')
  }, [])
  const retirarPermiso = useCallback(() => setPermisoAdministracion(undefined), [])
  const invalidarSesion = useCallback(() => setSesion(actual => {
    if (actual) void bloquearContextosOfflineUsuario(actual.usuarioId).catch(() => undefined)
    return null
  }), [])

  useEffect(() => {
    if (ultimaVista.current === vista) return
    ultimaVista.current = vista
    contenido.current?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [vista])

  useEffect(() => {
    let vigente = true
    if (conectado && token) void consultarPermisoAdministrativo(token).then(permitido => {
      if (vigente) setPermisoAdministracion(permitido ? token : undefined)
    }).catch(() => { if (vigente) retirarPermiso() })
    return () => { vigente = false }
  }, [token, conectado, retirarPermiso])

  return (
    <>
      <a className="skip-link" href="#contenido" onClick={event => {
        event.preventDefault()
        contenido.current?.focus()
      }}>Ir al contenido</a>
      <header className="site-header" data-autenticado={Boolean(sesion)} hidden={espacioActivo}>
        <a className="brand" href={sesion ? '#mis-ganaderias' : '#inicio'} aria-label="GanadoConecta, inicio">
          <img src={marca} alt="" width="392" height="180" />
        </a>
        <nav aria-label="Navegación principal">
          <a href={sesion ? '#mis-ganaderias' : '#inicio'}
            aria-current={mostrarPortada || (sesion && !vistaExterna && !mostrarAcceso) ? 'page' : undefined}>{sesion ? 'Mi ganadería' : 'Inicio'}</a>
          <a href={sesion ? '#mi-cuenta' : '#iniciar-sesion'} aria-current={mostrarAcceso ? 'page' : undefined}>
            {sesion ? 'Mi cuenta' : 'Iniciar sesión'}
          </a>
          <a className={mostrarCatalogo ? 'nav-active' : undefined}
            aria-current={mostrarCatalogo ? 'page' : undefined} href="#catalogo">Catálogo público</a>
          {puedeRegistrarse && <a className="nav-cta" href="#crear-cuenta" aria-current={mostrarRegistro ? 'page' : undefined}>Crear cuenta</a>}
          {puedeAdministrar && <a className={mostrarAdministracion ? 'nav-active' : undefined}
            aria-current={mostrarAdministracion ? 'page' : undefined} href="#administracion">Administración</a>}
        </nav>
      </header>

      <PwaEstado conectado={conectado} sesionActiva={Boolean(sesion)} destinoInstalacion={instalarEn} />

      <main id="contenido" className={espacioActivo ? 'gc-area-productor' : undefined} ref={contenido} tabIndex={-1}>
        {mostrarPortada && <>
          <Portada puedeIngresar={conectado} puedeRegistrarse={puedeRegistrarse} />
          {conectado ? <ApiStatus /> : <AccesoOfflineSeguro />}
        </>}
        {(conectado || sesion) && <div hidden={!(mostrarAcceso || (sesion && !vistaExterna))}>
          <AccesoCuenta sesion={sesion} onSesionChange={cambiarSesion} puedeRegistrarse={puedeRegistrarse}
            vistaCuenta={mostrarAcceso} destinoSesion={espacioActivo ? cuentaEn : null} />
        </div>}
        {mostrarRegistro && (registroAbierto ? <RegistroCuenta /> : <VistaCuenta tipo="registro">
          <h1>Registro cerrado</h1>
          <EstadoVisual>La creación de cuentas está deshabilitada en este entorno.</EstadoVisual>
          <a className="button button-primary" href="#iniciar-sesion">Volver a iniciar sesión</a>
        </VistaCuenta>)}
        {sesion && <div hidden={vistaExterna || mostrarAcceso}>
          <GanaderiasPanel key={sesion.usuarioId} sesion={sesion} conectado={conectado} onSesionInvalida={invalidarSesion}
            asignarCuenta={setCuentaEn} puedeAdministrar={puedeAdministrar} />
          {conectado && <ModeracionPanel key={sesion.usuarioId} token={sesion.accessToken} onSesionInvalida={invalidarSesion} />}
        </div>}
        {mostrarAdministracion && sesion && <AdministracionPanel key={sesion.usuarioId}
          token={sesion.accessToken} onSesionInvalida={invalidarSesion} onPermisoPerdido={retirarPermiso} />}
        {mostrarCatalogo && (conectado
          ? <CatalogoPanel token={sesion?.accessToken} />
          : <section className="project-section" id="catalogo"><h1>Catálogo público</h1>
              <p>Conéctate a internet para consultar las publicaciones.</p></section>)}
      </main>
      <footer className="site-footer"><a className="footer-brand" href={sesion ? '#mis-ganaderias' : '#inicio'}>GanadoConecta</a><p>Tu ganadería, siempre conectada</p><div ref={setInstalarEn} className="pwa-install-slot" /></footer>
    </>
  )
}
