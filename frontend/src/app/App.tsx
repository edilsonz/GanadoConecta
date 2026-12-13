import { lazy, Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ApiStatus } from './ApiStatus'
import { AccesoCuenta } from '../features/cuenta/AccesoCuenta'
import { RegistroCuenta } from '../features/cuenta/RegistroCuenta'
import { animalDeRuta } from '../features/ganado/gestionFichaApi'
import { esRutaCatalogo } from '../features/catalogo/rutasCatalogo'
import { consultarPermisoAdministrativo } from '../features/administracion/administracionApi'
import { consultarSesion, ErrorSesion, type SesionActiva } from '../features/cuenta/sesionApi'
import { bloquearContextosOfflineUsuario } from '../offline/registroAnimalesOffline'
import marca from '../assets/marca/ganadoconecta-marca.png'
import { Portada } from './layout/Portada'
import { VistaCuenta } from './layout/VistaCuenta'
import { EstadoVisual } from '../shared/ui/EstadoVisual'
import { cuentaApi, type CapacidadesCuenta, type PerfilCuenta } from '../features/cuenta/cuentasApi'
import { rutaDeCuenta, RutasCuenta } from '../features/cuenta/RutasCuenta'
import {
  AccesoOfflineSeguro,
  PwaEstado,
  useEstadoConexion,
} from '../pwa/PwaEstado'

const DesbloqueoOffline = lazy(() => import('../features/ganado/DesbloqueoOffline').then(m => ({ default: m.DesbloqueoOffline })))
const CatalogoPanel = lazy(() => import('../features/catalogo/CatalogoPanel').then(m => ({ default: m.CatalogoPanel })))
const GanaderiasPanel = lazy(() => import('../features/ganaderias/GanaderiasPanel').then(m => ({ default: m.GanaderiasPanel })))
const ModeracionPanel = lazy(() => import('../features/catalogo/ModeracionPanel').then(m => ({ default: m.ModeracionPanel })))
const AdministracionPanel = lazy(() => import('../features/administracion/AdministracionPanel').then(m => ({ default: m.AdministracionPanel })))
const CentroCuenta = lazy(() => import('../features/cuenta/CentroCuenta').then(m => ({ default: m.CentroCuenta })))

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
  const menu = useRef<HTMLButtonElement>(null)
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [productorMontado, setProductorMontado] = useState(false)
  const ultimaVista = useRef(vista)
  const [capacidades, setCapacidades] = useState<CapacidadesCuenta>()
  const [datosCuenta, setDatosCuenta] = useState<PerfilCuenta>()
  const perfil = datosCuenta?.usuarioId === sesion?.usuarioId ? datosCuenta : undefined
  const registroAbierto = import.meta.env.VITE_REGISTRO_PUBLICO !== 'false' && capacidades?.registro !== false
  const puedeRegistrarse = registroAbierto && conectado && !sesion
  const fichaRuta = animalDeRuta(vista)
  const mostrarCatalogo = esRutaCatalogo(vista)
  const token = sesion?.accessToken
  const [permisoAdministracion, setPermisoAdministracion] = useState<string>()
  const puedeAdministrar = conectado && Boolean(token && permisoAdministracion === token)
  const mostrarAdministracion = vista === '#administracion' && puedeAdministrar
  const mostrarFlujoCuenta = rutaDeCuenta(vista)
  const vistaExterna = mostrarCatalogo || mostrarAdministracion || mostrarFlujoCuenta
  const mostrarRegistro = !vistaExterna && conectado && !sesion && vista === '#crear-cuenta'
  const mostrarAcceso = !vistaExterna && (sesion ? vista === '#mi-cuenta' : conectado &&
    (Boolean(fichaRuta) || ['#iniciar-sesion', '#mi-cuenta', '#mis-ganaderias'].includes(vista)))
  const mostrarPortada = !sesion && !vistaExterna && !mostrarRegistro && !mostrarAcceso
  const espacioActivo = Boolean(sesion && cuentaEn && !vistaExterna && !mostrarAcceso)
  const mostrarProductor = Boolean(sesion && !vistaExterna && !mostrarAcceso)
  useEffect(() => { if (mostrarProductor) setProductorMontado(true) }, [mostrarProductor])
  const cambiarSesion = useCallback((activa: SesionActiva | null) => {
    setSesion(activa)
    if (activa && ['#iniciar-sesion', '#crear-cuenta'].includes(vistaActual())) {
      window.location.replace('#mis-ganaderias')
    }
    if (!activa && vistaActual() === '#mi-cuenta') window.location.replace('#iniciar-sesion')
  }, [])
  const retirarPermiso = useCallback(() => setPermisoAdministracion(undefined), [])
  const invalidarSesion = useCallback((tokenEsperado?: string) => setSesion(actual => {
    if (tokenEsperado && actual?.accessToken !== tokenEsperado) return actual
    if (actual) void bloquearContextosOfflineUsuario(actual.usuarioId).catch(() => undefined)
    return null
  }), [])

  const invalidarSesionCatalogo = useCallback(() => invalidarSesion(token), [invalidarSesion, token])

  const revalidarSesionActual = useCallback(async () => {
    if (!token) return
    try {
      await consultarSesion(token)
    } catch (error) {
      if (error instanceof ErrorSesion && error.tipo === 'sesion') invalidarSesion(token)
    }
  }, [token, invalidarSesion])

  useEffect(() => {
    if (!conectado) return
    const abortar = new AbortController()
    void cuentaApi<CapacidadesCuenta>('/auth/capacidades', 'GET', undefined, undefined, abortar.signal)
      .then(datos => { if (!abortar.signal.aborted && datos && typeof datos.cuentas === 'boolean') setCapacidades(datos) })
      .catch(() => undefined)
    return () => abortar.abort()
  }, [conectado])

  useEffect(() => {
    if (!capacidades?.cuentas || !conectado || !token) return
    const abortar = new AbortController()
    void cuentaApi<PerfilCuenta>('/cuenta/perfil', 'GET', undefined, token, abortar.signal).then(datos => {
      if (!abortar.signal.aborted) setDatosCuenta(datos)
    }).catch(() => undefined)
    return () => abortar.abort()
  }, [capacidades?.cuentas, conectado, token, mostrarAcceso])

  useEffect(() => {
    if (ultimaVista.current === vista) return
    ultimaVista.current = vista
    setMenuAbierto(false)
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
      <header className="site-header" data-autenticado={Boolean(sesion)} data-catalogo={mostrarCatalogo}
        hidden={espacioActivo} onKeyDown={e => {
          if (menuAbierto && e.key === 'Escape') { setMenuAbierto(false); menu.current?.focus() }
        }}>
        <a className="brand" href={sesion ? '#mis-ganaderias' : '#inicio'} aria-label="GanadoConecta, inicio">
          <img src={marca} alt="" width="392" height="180" />
        </a>
        {mostrarCatalogo && <button type="button" ref={menu} className="site-menu-catalogo button button-outline"
          aria-expanded={menuAbierto} aria-controls="site-nav" onClick={() => setMenuAbierto(!menuAbierto)}>Menú</button>}
        <nav id="site-nav" aria-label="Navegación principal" data-abierto={menuAbierto} onClick={e => {
          if ((e.target as HTMLElement).closest('a')) setMenuAbierto(false)
        }}>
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

      <PwaEstado conectado={conectado} sesionActiva={Boolean(sesion)} destinoInstalacion={instalarEn}
        mostrarPromocion={!mostrarAcceso && !mostrarRegistro && !mostrarFlujoCuenta}
        mostrarAvisoOffline={!mostrarCatalogo} />

      <main id="contenido" className={espacioActivo ? 'gc-area-productor' : undefined} ref={contenido} tabIndex={-1}>
        {mostrarFlujoCuenta && (conectado ? <RutasCuenta key={vista} ruta={vista}
          tokenSesion={sesion?.accessToken} alRevocarSesiones={revalidarSesionActual}/> :
          <EstadoVisual tipo="error">Conéctate a internet para gestionar tu cuenta.</EstadoVisual>)}
        {sesion && perfil && conectado && !perfil.correoVerificado && !vistaExterna && (
          <EstadoVisual>Tu correo aún está sin verificar. <a href="#mi-cuenta">Revisar la seguridad de mi cuenta</a></EstadoVisual>
        )}
        {mostrarPortada && (conectado ? <>
          <Portada puedeIngresar puedeRegistrarse={puedeRegistrarse} />
          <ApiStatus />
        </> : <>
            <AccesoOfflineSeguro />
            <Suspense fallback={<p role="status">Comprobando almacenamiento local…</p>}><DesbloqueoOffline /></Suspense>
        </>)}
        {(conectado || sesion) && <div hidden={!(mostrarAcceso || (sesion && !vistaExterna))}>
          <AccesoCuenta sesion={sesion} onSesionChange={cambiarSesion} puedeRegistrarse={puedeRegistrarse}
            vistaCuenta={mostrarAcceso} destinoSesion={espacioActivo ? cuentaEn : null}
            perfilVisible={Boolean(sesion && perfil && conectado && mostrarAcceso)}
            correoDisponible={capacidades?.cuentas}
            googleClientId={mostrarAcceso && !sesion ? capacidades?.googleClientId : undefined} />
          {sesion && perfil && conectado && mostrarAcceso && <Suspense fallback={<p role="status">Abriendo mi cuenta…</p>}>
            <CentroCuenta key={sesion.usuarioId} sesion={sesion} perfil={perfil} actualizar={setDatosCuenta}
              cerrar={invalidarSesion} google={capacidades?.googleClientId}
              claveInicialPorCorreo={capacidades?.claveInicialPorCorreo}/>
          </Suspense>}
        </div>}
        {mostrarRegistro && (registroAbierto ? <RegistroCuenta googleClientId={capacidades?.googleClientId}
          correoDePrueba={capacidades?.correoDePrueba} /> : <VistaCuenta tipo="registro">
          <h1>Registro cerrado</h1>
          <EstadoVisual>La creación de cuentas está deshabilitada en este entorno.</EstadoVisual>
          <a className="button button-primary" href="#iniciar-sesion">Volver a iniciar sesión</a>
        </VistaCuenta>)}
        {sesion && <div hidden={vistaExterna || mostrarAcceso}>
          {(mostrarProductor || productorMontado) && <Suspense fallback={<p role="status">Abriendo mi ganadería…</p>}>
          <GanaderiasPanel key={sesion.usuarioId} animalRuta={fichaRuta} sesion={sesion} conectado={conectado} onSesionInvalida={invalidarSesion}
            asignarCuenta={setCuentaEn} puedeAdministrar={puedeAdministrar} />
          {conectado && !vistaExterna && !mostrarAcceso && <ModeracionPanel key={sesion.usuarioId}
            token={sesion.accessToken} onSesionInvalida={invalidarSesion} />}
          </Suspense>}
        </div>}
        {mostrarAdministracion && sesion && <Suspense fallback={<p role="status">Abriendo administración…</p>}>
          <AdministracionPanel key={sesion.usuarioId} token={sesion.accessToken}
            onSesionInvalida={invalidarSesion} onPermisoPerdido={retirarPermiso} />
        </Suspense>}
        {mostrarCatalogo && (conectado
          ? <Suspense fallback={<p role="status">Abriendo catálogo…</p>}>
              <CatalogoPanel key={sesion?.usuarioId ?? 'visitante'} token={token} hash={vista} alExpirar={invalidarSesionCatalogo} />
            </Suspense>
          : <section className="project-section" id="catalogo"><h1>Catálogo público</h1>
              <p>Conéctate a internet para consultar las publicaciones.</p></section>)}
      </main>
      <footer className="site-footer"><a className="footer-brand" href={sesion ? '#mis-ganaderias' : '#inicio'}>GanadoConecta</a><p>Tu ganadería, siempre conectada</p><div ref={setInstalarEn} className="pwa-install-slot" /></footer>
    </>
  )
}
