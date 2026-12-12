import { useCallback, useEffect, useRef, useState } from 'react'
import { AccesoFamiliarPanel } from '../../features/ganaderias/AccesoFamiliarPanel'
import { AnimalesPanel } from '../../features/ganado/AnimalesPanel'
import { AnalisisPanel } from '../../features/analisis/AnalisisPanel'
import { ReportesPanel } from '../../features/reportes/ReportesPanel'
import type { Ganaderia, RolGanaderia } from '../../features/ganaderias/ganaderiasApi'
import type { SesionActiva } from '../../features/cuenta/sesionApi'
import { InicioGanaderia } from './InicioGanaderia'
import { Icono } from '../../shared/ui/Icono'
import marca from '../../assets/marca/ganadoconecta-marca.png'
import simbolo from '../../assets/marca/ganadoconecta-simbolo.png'
import './espacioGanaderia.css'

const vistas = {
  inicio: 'Inicio',
  ganado: 'Mi ganado',
  sanidad: 'Sanidad',
  reproduccion: 'Reproducción',
  produccion: 'Producción',
  calendario: 'Calendario',
  reportes: 'Reportes',
  analisis: 'Análisis y alertas',
  asistente: 'Asistente ganadero',
  anuncios: 'Anuncios',
  familia: 'Acceso familiar',
} as const

export type VistaGanaderia = keyof typeof vistas
export type DestinoGanaderia = { formulario?: string; animalId?: string; actividadId?: string }
export type AccionGanaderia = DestinoGanaderia & { turno: number }

const descripcionVista: Record<VistaGanaderia, string> = {
  inicio: '', ganado: 'Consulta la identificación y el historial de tus bovinos.',
  sanidad: 'Vacunas, tratamientos e historial por animal.',
  reproduccion: 'Gestaciones, partos y parentescos del ganado.',
  produccion: 'Mediciones de peso y evolución individual.',
  calendario: 'Actividades y campañas organizadas por fecha.',
  reportes: 'Consulta los registros confirmados por período.',
  analisis: 'Seguimiento y análisis de los registros autorizados.',
  asistente: 'Preguntas sobre los registros confirmados de tu ganadería.',
  anuncios: 'Publicaciones y ventas de la ganadería.', familia: 'Accesos y roles vigentes de la ganadería.',
}

const grupos = [
  { nombre: 'Trabajo diario', secciones: ['inicio', 'ganado', 'sanidad', 'reproduccion', 'produccion', 'calendario'] },
  { nombre: 'Seguimiento', secciones: ['reportes', 'analisis', 'asistente'] },
  { nombre: 'Gestión', secciones: ['anuncios', 'familia'] },
] as const satisfies readonly { nombre: string; secciones: readonly VistaGanaderia[] }[]

type Props = {
  ganaderia: Ganaderia
  ganaderias: Ganaderia[]
  sesion: SesionActiva
  conectado: boolean
  animalRuta?: string
  oculto?: boolean
  onSeleccionar: (id: string) => void
  onSesionInvalida: () => void
  asignarCuenta?: (elemento: HTMLDivElement | null) => void
  puedeAdministrar?: boolean
  gestionAbierta?: boolean
  onGestion?: () => void
}

export function EspacioGanaderia({ ganaderia, ganaderias, sesion, conectado, onSeleccionar, onSesionInvalida,
  asignarCuenta, puedeAdministrar, gestionAbierta, onGestion, animalRuta, oculto }: Props) {
  const [vista, setVista] = useState<VistaGanaderia>('inicio')
  const [familiaVisitada, setFamiliaVisitada] = useState(false)
  const [rolEnLinea, setRolEnLinea] = useState<RolGanaderia | null>(null)
  const [accesoComprobado, setAccesoComprobado] = useState(false)
  const actualizarAcceso = useCallback((rol: RolGanaderia | null, comprobado: boolean) => {
    setRolEnLinea(rol)
    setAccesoComprobado(comprobado)
  }, [])
  const [pendientes, setPendientes] = useState<number>(0)
  const [plegado, setPlegado] = useState(false)
  const [movilAbierto, setMovilAbierto] = useState(false)
  const [accion, setAccion] = useState<AccionGanaderia>()
  const contenidoVista = useRef<HTMLDivElement>(null)
  const activarMenu = useRef<HTMLButtonElement>(null)
  const cerrarMenu = useRef<HTMLButtonElement>(null)
  const panelMenu = useRef<HTMLElement>(null)
  const turno = useRef(0)
  const propietario = ganaderia.rol === 'PROPIETARIO' && rolEnLinea === 'PROPIETARIO'
  const puedeEscribir = rolEnLinea === 'PROPIETARIO' || rolEnLinea === 'EDITOR'
  const disponibles = (Object.keys(vistas) as VistaGanaderia[]).filter(id =>
    propietario || (id !== 'familia' && id !== 'anuncios'))
  const vistaActual = animalRuta ? 'ganado' : disponibles.includes(vista) ? vista : 'inicio'
  useEffect(() => { if (animalRuta) setVista('ganado') }, [animalRuta])
  const vistaPropia = vistaActual === 'reportes' || vistaActual === 'analisis' || vistaActual === 'asistente'
  const gruposVisibles = grupos.map(grupo => ({
    nombre: grupo.nombre,
    secciones: grupo.secciones.filter(id => disponibles.includes(id)),
  })).filter(grupo => grupo.secciones.length)

  function navegar(destino: VistaGanaderia, objetivo?: DestinoGanaderia) {
    if (animalRuta) window.location.hash = 'mis-ganaderias'
    if (destino === 'familia') setFamiliaVisitada(true)
    setAccion(objetivo ? { ...objetivo, turno: ++turno.current } : undefined)
    setVista(destino)
    setMovilAbierto(false)
    if (movilAbierto) requestAnimationFrame(() => contenidoVista.current?.focus())
    else contenidoVista.current?.focus()
  }

  const ocultarMenu = useCallback(() => {
    setMovilAbierto(false)
    requestAnimationFrame(() => activarMenu.current?.focus())
  }, [])

  useEffect(() => {
    const panel = panelMenu.current
    if (!movilAbierto || !panel) return
    const teclado = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') { evento.preventDefault(); ocultarMenu(); return }
      if (evento.key !== 'Tab') return
      const controles = Array.from(panel.querySelectorAll<HTMLElement>('a[href],button:not(:disabled)'))
      const extremo = evento.shiftKey ? controles[0] : controles.at(-1)
      if (document.activeElement === extremo) {
        evento.preventDefault()
        const destino = evento.shiftKey ? controles.at(-1) : controles[0]
        destino?.focus()
      }
    }
    // El cierre de sesión se renderiza mediante un portal dentro de este nodo.
    panel.addEventListener('keydown', teclado)
    return () => panel.removeEventListener('keydown', teclado)
  }, [movilAbierto, ocultarMenu])

  useEffect(() => {
    const ancho = matchMedia('(min-width: 768px)')
    function alCambiar() { if (ancho.matches) setMovilAbierto(false) }
    ancho.addEventListener('change', alCambiar)
    return () => ancho.removeEventListener('change', alCambiar)
  }, [])

  return (
    <div className="farm-selected-workspace producer-layout" hidden={oculto} data-plegado={plegado} data-menu-abierto={movilAbierto}>
      {movilAbierto && <button className="gc-overlay" type="button" onClick={ocultarMenu} aria-label="Cerrar menú" tabIndex={-1}/>}
      <aside className="producer-sidebar" id="menu-ganaderia" role={movilAbierto ? 'dialog' : undefined}
        aria-modal={movilAbierto || undefined} aria-label="Navegación del productor" ref={panelMenu}>
        <div className="gc-marca-menu">
          <a href="#mis-ganaderias" aria-label="GanadoConecta, espacio del productor" onClick={() => { if (movilAbierto) ocultarMenu() }}>
            <img className="gc-marca-completa" src={marca} alt="GanadoConecta"/>
            <img className="gc-marca-simbolo" src={simbolo} alt=""/>
          </a>
          <button className="gc-icono-boton gc-cerrar-menu" type="button" ref={cerrarMenu} onClick={ocultarMenu} aria-label="Cerrar navegación"><Icono nombre="cerrar"/></button>
        </div>
        <nav aria-label="Secciones de la ganadería">
          {gruposVisibles.map(grupo => <div className="sidebar-group" key={grupo.nombre}>
            <p>{grupo.nombre}</p>
            {grupo.secciones.map(id => <button key={id} type="button"
              aria-current={id === vistaActual ? 'page' : undefined}
              data-modulo={id} title={vistas[id]} aria-label={vistas[id]}
              onClick={() => navegar(id)}><Icono nombre={id === 'asistente' ? 'analisis' : id}/><span>{vistas[id]}</span></button>)}
          </div>)}
        </nav>
        <div className="gc-pie-menu">
          <a href="#catalogo" title="Catálogo público" onClick={() => setMovilAbierto(false)}><Icono nombre="anuncios"/><span>Catálogo público</span></a>
          {puedeAdministrar && <a href="#administracion" title="Administración" onClick={() => setMovilAbierto(false)}><Icono nombre="reportes"/><span>Administración</span></a>}
          <a href="#mi-cuenta" title="Mi cuenta" onClick={() => setMovilAbierto(false)}><Icono nombre="cuenta"/><span>Mi cuenta</span></a>
          <div ref={asignarCuenta}/>
        </div>
      </aside>
      <div className="gc-columna-trabajo" inert={movilAbierto || undefined}>
        <header className="producer-header">
          <button className="gc-icono-boton gc-abrir-menu" type="button" ref={activarMenu} aria-label="Menú de la ganadería"
            aria-expanded={movilAbierto} aria-controls="menu-ganaderia" onClick={() => {
              setMovilAbierto(true)
              requestAnimationFrame(() => cerrarMenu.current?.focus())
            }}><Icono nombre="menu"/></button>
          <button className="gc-icono-boton gc-plegar-menu" type="button" aria-label={plegado ? 'Expandir menú' : 'Contraer menú'}
            aria-expanded={!plegado} aria-controls="menu-ganaderia" onClick={() => setPlegado(n => !n)}><Icono nombre="plegar"/></button>
          <div className="gc-nombre-ganaderia"><span>Espacio del productor</span><h1 id="producer-title">{ganaderia.nombre}</h1></div>
          <label className="form-field gc-selector"><span>Ganadería activa</span>
            <select value={ganaderia.id} onChange={event => onSeleccionar(event.target.value)}>
              {ganaderias.map(item => <option key={item.id} value={item.id}>{item.nombre}</option>)}
            </select>
          </label>
          <div className="producer-context"><span data-online={conectado}>{conectado ? 'En línea' : 'Sin conexión'}</span>
            {pendientes > 0 && <button type="button" className="gc-pendientes" aria-label="Abrir centro de sincronización"
              onClick={() => navegar('ganado', { formulario: 'automatic-sync-title' })}><Icono nombre="nube"/>{pendientes} {pendientes === 1 ? 'pendiente' : 'pendientes'}</button>}
            {rolEnLinea && <span>{rolEnLinea === 'PROPIETARIO' ? 'Propietario' : rolEnLinea === 'EDITOR' ? 'Editor' : 'Lector'}</span>}
          </div>
          {onGestion && <button className="button button-outline gc-gestion" type="button" aria-controls="farms-management"
            aria-expanded={gestionAbierta} onClick={onGestion} title="Gestionar ganaderías"><Icono nombre="mas"/><span>Gestionar ganaderías</span></button>}
          <a className="gc-icono-boton" href="#mi-cuenta" aria-label="Mi cuenta" title="Mi cuenta"><Icono nombre="cuenta"/></a>
        </header>
        <div className="producer-content" role="region" aria-label={vistas[vistaActual]} tabIndex={-1} ref={contenidoVista}>
          {vistaActual !== 'inicio' && <header className="gc-encabezado-modulo" data-modulo={vistaActual}>
            <span className="hf-icono"><Icono nombre={vistaActual === 'asistente' ? 'analisis' : vistaActual}/></span>
            <div><h2>{vistas[vistaActual]}</h2><p>{descripcionVista[vistaActual]}</p></div>
          </header>}
          {vistaActual === 'inicio' && <InicioGanaderia nombre={ganaderia.nombre} ganaderiaId={ganaderia.id} token={sesion.accessToken}
            conectado={conectado} accesoVigente={rolEnLinea !== null} accesoComprobado={accesoComprobado} navegar={navegar}
            onSesionInvalida={onSesionInvalida} puedeEscribir={puedeEscribir} />}
          <div hidden={vistaActual === 'inicio' || vistaActual === 'familia' || vistaPropia}>
            <AnimalesPanel ganaderia={ganaderia} sesion={sesion} vista={vistaPropia ? 'inicio' : vistaActual}
              onSesionInvalida={onSesionInvalida} onRolEnLineaChange={actualizarAcceso}
              onPendientesChange={setPendientes} accion={accion} animalRuta={animalRuta} usarRutaPrivada />
          </div>
          {vistaActual === 'reportes' && (conectado
            ? <ReportesPanel key={ganaderia.id} ganaderiaId={ganaderia.id}
                token={sesion.accessToken} onSesionInvalida={onSesionInvalida} />
            : <section className="producer-home"><h2>Reportes</h2>
                <p>Recupera la conexión para consultar los registros confirmados.</p></section>)}
          {(vistaActual === 'analisis' || vistaActual === 'asistente') && (conectado
            ? <AnalisisPanel key={sesion.usuarioId + ':' + ganaderia.id + ':' + vistaActual} solo={vistaActual} ganaderiaId={ganaderia.id} ganaderiaNombre={ganaderia.nombre}
                token={sesion.accessToken} onSesionInvalida={onSesionInvalida} />
            : <section className="producer-home"><h2>{vistas[vistaActual]}</h2>
                <p>Recupera la conexión para consultar los registros confirmados.</p></section>)}
          {propietario && familiaVisitada && <div hidden={vistaActual !== 'familia'}>
            <AccesoFamiliarPanel ganaderiaId={ganaderia.id}
              token={sesion.accessToken} onSesionInvalida={onSesionInvalida} />
          </div>}
        </div>
      </div>
    </div>
  )
}
