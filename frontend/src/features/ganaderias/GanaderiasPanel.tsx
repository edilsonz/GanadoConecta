import { FormEvent, useEffect, useRef, useState } from 'react'
import { localizarFicha } from '../ganado/gestionFichaApi'
import { ErrorAnimal } from '../ganado/animalesApi'
import { EspacioGanaderia } from '../../app/layout/EspacioGanaderia'
import { AceptarInvitacion } from './AccesoFamiliarPanel'
import {
  crearGanaderia,
  ErrorGanaderia,
  listarGanaderias,
  type Ganaderia,
} from './ganaderiasApi'
import type { SesionActiva } from '../cuenta/sesionApi'
import { useProteccionActualizacionPwa } from '../../pwa/pwaActividad'
import { EstadoVisual } from '../../shared/ui/EstadoVisual'
import { Icono } from '../../shared/ui/Icono'
import '../../estilos/historiales.css'
import '../calendario/agendaSanitaria.css'
import '../catalogo/catalogo.css'
import '../../estilos/workspace.css'
import '../ganado/espacioAnimales.css'

type GanaderiasPanelProps = {
  sesion: SesionActiva | null
  conectado: boolean
  animalRuta?: string
  onSesionInvalida: () => void
  asignarCuenta?: (elemento: HTMLDivElement | null) => void
  puedeAdministrar?: boolean
}

const mensajesError = {
  validacion: 'Revisa el nombre. Debe tener entre 1 y 100 caracteres.',
  conflicto: 'No pudimos crear la ganadería porque existe un conflicto. Actualiza la lista e inténtalo otra vez.',
  seguridad: 'No pudimos validar la seguridad de la solicitud. Actualiza la página e inténtalo otra vez.',
  sesion: 'Tu sesión terminó. Vuelve a iniciar sesión para continuar.',
  conexion: 'No fue posible conectar con el servicio. Revisa tu conexión.',
  servicio: 'Las ganaderías no están disponibles en este momento. Inténtalo más tarde.',
} as const

function etiquetaRol(rol: Ganaderia['rol']) {
  return rol === 'PROPIETARIO' ? 'Propietario' : rol === 'EDITOR' ? 'Editor' : 'Lector'
}

export function GanaderiasPanel({ sesion, conectado, animalRuta, onSesionInvalida, asignarCuenta, puedeAdministrar }: GanaderiasPanelProps) {
  const [ganaderias, setGanaderias] = useState<Ganaderia[]>([])
  const listadoVigente = useRef(ganaderias)
  listadoVigente.current = ganaderias
  const [revision, setRevision] = useState(0)
  const [seleccionada, setSeleccionada] = useState<string | null>(null)
  const [gestionar, setGestionar] = useState(false)
  const [nombre, setNombre] = useState('')
  const [cargando, setCargando] = useState(Boolean(sesion))
  const [errorConsulta, setErrorConsulta] = useState<string>()
  const [creando, setCreando] = useState(false)
  const [mensaje, setMensaje] = useState<string | null>(null)
  const [errorNombre, setErrorNombre] = useState<string | null>(null)
  const envioEnCurso = useRef(false)
  const [destino, setDestino] = useState<{ animal: string; ganaderia: string }>()
  const [errorFicha, setErrorFicha] = useState<{ animal: string; mensaje: string }>()
  const token = sesion?.accessToken
  const ganaderiaRuta = animalRuta && destino?.animal === animalRuta ? destino.ganaderia : undefined
  const ganaderiaActiva = ganaderias.find(item => item.id === (animalRuta ? ganaderiaRuta : seleccionada))
  // Mantener el listado montado durante la resolución para preservar filtros, cursor y foco.
  const espacio = ganaderiaActiva ?? (animalRuta ? ganaderias.find(item => item.id === seleccionada) : undefined)

  useEffect(() => {
    if (!animalRuta || !token || !conectado) return
    const abortar = new AbortController()
    setErrorFicha(undefined)
    void localizarFicha(animalRuta, token, abortar.signal).then(async localizada => {
      if (abortar.signal.aborted || localizada.animalId !== animalRuta) return
      if (!listadoVigente.current.some(item => item.id === localizada.ganaderiaId)) {
        const actualizado = await listarGanaderias(token)
        if (!abortar.signal.aborted) setGanaderias(actualizado)
      }
      if (!abortar.signal.aborted) {
        setDestino({ animal: animalRuta, ganaderia: localizada.ganaderiaId })
        setSeleccionada(localizada.ganaderiaId)
        setGestionar(false)
      }
    }).catch(e => {
      if (abortar.signal.aborted) return
      setDestino(undefined)
      if ((e instanceof ErrorAnimal || e instanceof ErrorGanaderia) && e.tipo === 'sesion') onSesionInvalida()
      setErrorFicha({ animal: animalRuta, mensaje: e instanceof ErrorAnimal && e.tipo === 'noEncontrado'
        ? 'No se encontró la ficha solicitada.' : 'No se pudo abrir la ficha. Vuelve a intentarlo con conexión.' })
    })
    return () => abortar.abort()
  }, [animalRuta, token, conectado, onSesionInvalida])
  const primeraGanaderia = Boolean(sesion && conectado && !cargando && !errorConsulta && ganaderias.length === 0)
  useProteccionActualizacionPwa(
    'formulario-crear-ganaderia',
    'FORMULARIO',
    Boolean(nombre || creando),
  )

  useEffect(() => {
    if (!sesion) {
      setGanaderias([])
      setSeleccionada(null)
      setMensaje(null)
      setErrorConsulta(undefined)
      return
    }
    let activo = true
    setCargando(true)
    setErrorConsulta(undefined)
    listarGanaderias(sesion.accessToken)
      .then(resultado => {
        if (activo) {
          setGanaderias(resultado)
          setSeleccionada(actual => resultado.some(item => item.id === actual) ? actual : null)
        }
      })
      .catch(error => {
        if (!activo) return
        const fallo = error instanceof ErrorGanaderia ? error : new ErrorGanaderia('servicio')
        setErrorConsulta(mensajesError[fallo.tipo])
        if (fallo.tipo === 'sesion') onSesionInvalida()
      })
      .finally(() => {
        if (activo) setCargando(false)
      })
    return () => { activo = false }
  }, [sesion, onSesionInvalida, revision])

  async function crear(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!sesion || envioEnCurso.current) return
    const normalizado = nombre.trim()
    const longitud = Array.from(normalizado).length
    if (longitud < 1 || longitud > 100) {
      setErrorNombre('Ingresa un nombre de 1 a 100 caracteres.')
      return
    }

    envioEnCurso.current = true
    setCreando(true)
    setErrorNombre(null)
    setMensaje(null)
    try {
      const creada = await crearGanaderia(normalizado, sesion.accessToken)
      setGanaderias(actuales => {
        const sinDuplicado = actuales.filter(item => item.id !== creada.id)
        return [...sinDuplicado, creada].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
      })
      setSeleccionada(creada.id)
      setGestionar(false)
      setNombre('')
      setMensaje('Ganadería creada y seleccionada correctamente.')
    } catch (error) {
      const fallo = error instanceof ErrorGanaderia ? error : new ErrorGanaderia('servicio')
      setMensaje(mensajesError[fallo.tipo])
      if (fallo.tipo === 'sesion') onSesionInvalida()
    } finally {
      envioEnCurso.current = false
      setCreando(false)
    }
  }

  return (
    <section className={ganaderiaActiva ? 'farms-section farms-section-active' : 'farms-section'} id="mis-ganaderias"
      aria-labelledby={ganaderiaActiva ? 'producer-title' : 'farms-title'}>
      <div className="farms-heading" hidden={Boolean(ganaderiaActiva)}>
        <p className="eyebrow"><span className="small-rule" /> MIS GANADERÍAS</p>
        <h2 id="farms-title">{primeraGanaderia ? 'Empieza con tu ganadería' : 'Elige dónde trabajar.'}</h2>
        <p>{primeraGanaderia ? 'Crea tu espacio de trabajo o únete al de tu familia.'
          : 'Selecciona una ganadería para consultar y registrar sus animales según tu permiso vigente.'}</p>
      </div>

      {!sesion ? (
        <div className="farms-empty"><p>Inicia sesión para crear y consultar tus ganaderías autorizadas.</p></div>
      ) : (
        <>
        {mensaje && <div className="form-notice farms-manage" role="status">{mensaje}</div>}
        <div className="farms-workspace" id="farms-management" hidden={Boolean(ganaderiaActiva) && !gestionar}>
          <div className={primeraGanaderia ? 'cuenta-primera-ganaderia' : 'cuenta-primera-panel'}>
          <div className={primeraGanaderia ? 'cuenta-primera-tarjeta' : undefined}>
            {primeraGanaderia && <>
              <span className="cuenta-medallon"><Icono nombre="ganado"/></span>
              <h3>Crear mi primera ganadería</h3>
              <p>Elige un nombre para comenzar a llevar tus registros.</p>
            </>}
            <form className="farm-create" onSubmit={crear} noValidate aria-busy={creando}>
            <div className="form-field">
              <label htmlFor="ganaderia-nombre">Nombre de la ganadería</label>
              <input
                id="ganaderia-nombre"
                name="nombre"
                value={nombre}
                onChange={event => setNombre(event.target.value)}
                maxLength={100}
                autoComplete="organization"
                disabled={creando}
                aria-invalid={Boolean(errorNombre)}
                aria-describedby={errorNombre ? 'ganaderia-error-nombre' : undefined}
                placeholder="Ej. Los Pinos"
              />
              {errorNombre && <span className="field-error" id="ganaderia-error-nombre">{errorNombre}</span>}
            </div>
            <button className="button button-primary" type="submit" disabled={creando}>
              {creando ? 'Creando ganadería…' : 'Crear ganadería'}
            </button>
            </form>
          </div>
          <div className={primeraGanaderia ? 'cuenta-primera-tarjeta' : undefined}>
            {primeraGanaderia && <>
              <span className="cuenta-medallon" data-tono="azul"><Icono nombre="familia"/></span>
              <h3>Unirme a una ganadería</h3>
              <p>Usa el código que compartió contigo el propietario.</p>
            </>}
            <AceptarInvitacion key={sesion.usuarioId} token={sesion.accessToken}
              onSesionInvalida={onSesionInvalida} actualizar={() => setRevision(a => a + 1)} />
          </div>
          </div>

          {cargando && <EstadoVisual tipo="carga">Consultando tus ganaderías…</EstadoVisual>}
          {errorConsulta && <EstadoVisual tipo="error">
            <p>{errorConsulta}{ganaderias.length > 0 && ' La lista visible puede estar desactualizada.'}</p>
            <button type="button" className="button button-outline" onClick={() => setRevision(a => a + 1)}>Actualizar lista</button>
          </EstadoVisual>}
          {!primeraGanaderia && !cargando && !errorConsulta && ganaderias.length === 0 &&
            <EstadoVisual tipo="vacio">Aún no tienes ganaderías disponibles.</EstadoVisual>}
          {ganaderias.length > 0 && (
            <div className="farm-list" aria-label="Ganaderías disponibles">
              {ganaderias.map(ganaderia => (
                <button
                  className="farm-option"
                  type="button"
                  key={ganaderia.id}
                  aria-pressed={seleccionada === ganaderia.id}
                  onClick={() => { setSeleccionada(ganaderia.id); setGestionar(false) }}
                >
                  <span><strong>{ganaderia.nombre}</strong><small>{etiquetaRol(ganaderia.rol)}</small></span>
                  <span aria-hidden="true">{seleccionada === ganaderia.id ? '✓' : '→'}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        </>
      )}
      {animalRuta && !ganaderiaActiva && <div className="form-notice" role="status">
        {!conectado ? 'Conéctate para abrir esta ficha.' : errorFicha?.animal === animalRuta ? errorFicha.mensaje
          : ganaderiaRuta && !cargando ? 'No se encontró la ficha solicitada.' : 'Comprobando acceso a la ficha…'}
        {(!conectado || errorFicha?.animal === animalRuta || (ganaderiaRuta && !cargando)) &&
          <a className="button button-outline" href="#mis-ganaderias">Volver a Mis ganaderías</a>}
      </div>}
      {sesion && espacio && <EspacioGanaderia oculto={!ganaderiaActiva} key={`${sesion.usuarioId}-${espacio.id}`}
        ganaderia={espacio} ganaderias={ganaderias} sesion={sesion} conectado={conectado} animalRuta={ganaderiaActiva ? animalRuta : undefined}
        onSeleccionar={id => { setSeleccionada(id); if (animalRuta) window.location.hash = 'mis-ganaderias' }} onSesionInvalida={onSesionInvalida}
        asignarCuenta={asignarCuenta} puedeAdministrar={puedeAdministrar}
        gestionAbierta={gestionar} onGestion={() => setGestionar(actual => !actual)} />}
    </section>
  )
}
