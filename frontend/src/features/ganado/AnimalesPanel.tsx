import { fechaVisible } from '../../shared/fechaVisible'
import { FormEvent, useEffect, useRef, useState } from 'react'
import type { AccionGanaderia, VistaGanaderia } from '../../app/layout/EspacioGanaderia'
import { Icono } from '../../shared/ui/Icono'
import { consultarPesos, type MedicionPeso } from '../produccion/pesosApi'
import { EdicionFicha, EtiquetaQr, GaleriaFicha, MiniaturaFicha, ResumenAvanzado } from './FichaAvanzada'
import { rutaFicha, listarFotos } from './gestionFichaApi'
import { FichaAnimalTabs, type SeccionFicha } from './FichaAnimalTabs'
import { categoriasPorSexo, crearSolicitud, etiquetasCategoria, fechaHoyLima, formularioAnimalModificado,
  formularioInicial, validarFormulario, type FormularioAnimal } from './formularioAnimal'
import { VacunacionesPanel } from '../sanidad/VacunacionesPanel'
import { HistorialSanitarioPanel } from '../sanidad/HistorialSanitarioPanel'
import { AgendaSanitariaPanel } from '../calendario/AgendaSanitariaPanel'
import { ReproduccionPanel } from '../reproduccion/ReproduccionPanel'
import { PartosPanel } from '../reproduccion/PartosPanel'
import { GenealogiaPanel } from '../reproduccion/GenealogiaPanel'
import { PesosPanel } from '../produccion/PesosPanel'
import { AltaMasivaPanel } from './AltaMasivaPanel'
import { AnunciosPanel } from '../catalogo/AnunciosPanel'
import { VentaAnimal } from '../catalogo/VentaAnimal'
import {
  ejecutarConProteccionActualizacionPwa,
  useProteccionActualizacionPwa,
} from '../../pwa/pwaActividad'
import {
  consultarAnimal,
  consultarReciboAnimal,
  ErrorAnimal,
  listarAnimales,
  registrarAnimal,
  type Animal,
  type FiltrosAnimales,
  type CategoriaAnimal,
  type SolicitudRegistroAnimal,
  type SexoAnimal,
  type UbicacionIdentificacionTextil,
} from './animalesApi'
import {
  consultarAccesoGanaderia,
  ErrorGanaderia,
  type AccesoGanaderia,
  type Ganaderia,
  type RolGanaderia,
} from '../ganaderias/ganaderiasApi'
import type { SesionActiva } from '../cuenta/sesionApi'
import {
  bloquearAccesoOffline,
  confirmarReciboAnimalLocal,
  guardarRegistroPendienteAutorizado,
  listarPendientesAutorizados,
  requerirRevalidacionOffline,
} from '../../offline/registroAnimalesOffline'
import { CentroPreparacionOffline } from './CentroPreparacionOffline'
import { custodiaCola, observarCustodia } from '../../offline/custodiaColaOffline'
import { archivarPendienteOffline } from '../../offline/archivarPendienteOffline'
import type { OperacionPendienteLocal } from '../../offline/operacionesPendientesDb'
import {
  listarEventosSanitariosPendientesAutorizados,
  confirmarReciboEventoLocal,
  consultarReciboEventoLocal,
} from '../../offline/registroSanidadOffline'
import type { EventoSanitarioPendienteLocal } from '../../offline/eventosSanitariosPendientesDb'
import {
  ErrorSincronizacion,
  sincronizarPendientesManualmente,
  type ResultadoSincronizacionManual,
} from '../../offline/sincronizacionAnimales'
import {
  ControladorSincronizacionAutomatica,
  type EstadoSincronizacionAutomatica,
} from '../../offline/sincronizacionAutomatica'

type AnimalesPanelProps = {
  ganaderia: Ganaderia
  sesion: SesionActiva
  onSesionInvalida: () => void
  vista?: VistaGanaderia
  onRolEnLineaChange?: (rol: RolGanaderia | null, comprobado: boolean) => void
  onPendientesChange?: (cantidad: number) => void
  accion?: AccionGanaderia
  animalRuta?: string
  usarRutaPrivada?: boolean
}

const vistasDeFicha: Partial<Record<VistaGanaderia, SeccionFicha>> = {
  sanidad: 'sanidad', reproduccion: 'reproduccion', produccion: 'peso', anuncios: 'anuncios',
}
const titulosDeVista: Partial<Record<VistaGanaderia, string>> = {
  sanidad: 'Sanidad', reproduccion: 'Reproducción', produccion: 'Producción',
  calendario: 'Calendario', anuncios: 'Anuncios',
}

type EstadoListadoAnimales = 'CARGANDO' | 'LISTO' | 'ERROR'

const mensajesError = {
  validacion: 'Revisa los campos indicados antes de volver a enviar.',
  conflicto: 'El registro entra en conflicto con una operación existente. Actualiza la lista antes de intentarlo otra vez.',
  permiso: 'Tu acceso a esta ganadería cambió. Selecciónala nuevamente para revalidarlo.',
  seguridad: 'No pudimos validar la seguridad de la solicitud. Actualiza la página e inténtalo otra vez.',
  limite: 'Se alcanzó el límite temporal de solicitudes. Espera unos minutos antes de volver a intentar.',
  sesion: 'Tu sesión terminó. Vuelve a iniciar sesión para continuar.',
  noEncontrado: 'No se encontró el animal solicitado en esta ganadería.',
  conexion: 'No se recibió una confirmación. Puedes reintentar exactamente el mismo registro.',
  servicio: 'El servicio no confirmó la operación. Puedes reintentar exactamente el mismo registro.',
} as const

const mensajesAutorizacionOffline = {
  AUSENTE: 'Este dispositivo no tiene una autorización offline vigente para esta ganadería.',
  VENCIDA: 'La autorización offline venció. Recupera la conexión para verificar tu acceso.',
  RELOJ_INCONSISTENTE: 'Debemos verificar la fecha del dispositivo y tu acceso antes de guardar sin conexión.',
  REQUIERE_SESION: 'Inicia sesión y recupera la conexión para volver a habilitar el registro offline.',
  BLOQUEADA: 'El acceso local está bloqueado hasta que el servidor vuelva a verificar tus permisos.',
  SOLO_LECTURA: 'Tu permiso verificado es de lectura y no permite preparar registros offline.',
  RED_NO_DISPONIBLE: 'No hay conexión para verificar el acceso de esta ganadería.',
  SERVICIO_NO_DISPONIBLE: 'El servicio no pudo verificar el acceso offline.',
  AUTORIZADA_ESCRITURA: '',
} as const

const etiquetasEstadoPendiente = {
  PENDIENTE: 'Pendiente de sincronización',
  SINCRONIZANDO: 'Sincronización en curso',
  ERROR_REINTENTABLE: 'Error temporal · puedes reintentar',
  REQUIERE_SESION: 'Requiere una sesión vigente',
  RECHAZADO: 'Requiere revisar acceso o datos',
  CONFLICTO: 'Conflicto · requiere revisión',
  SINCRONIZADO: 'Sincronizado',
} as const

type EstadoPendienteVisible = Pick<OperacionPendienteLocal, 'estado' | 'ultimoError'>

function esOperacionRecuperable(operacion: EstadoPendienteVisible) {
  return operacion.estado === 'PENDIENTE'
    || operacion.estado === 'ERROR_REINTENTABLE'
    || operacion.estado === 'REQUIERE_SESION'
    || operacion.estado === 'SINCRONIZANDO'
    || (operacion.estado === 'RECHAZADO'
      && operacion.ultimoError === 'AUTORIZACION')
}

function detalleEstadoPendiente(operacion: EstadoPendienteVisible) {
  if (operacion.estado === 'PENDIENTE') {
    return 'Todavía no se confirmó en PostgreSQL. Puedes enviarlo manualmente o con la sincronización automática.'
  }
  if (operacion.estado === 'SINCRONIZANDO') {
    return 'Existe un envío en curso o interrumpido. El motor recuperará su lease sin crear otra identidad.'
  }
  if (operacion.estado === 'ERROR_REINTENTABLE') {
    return operacion.ultimoError === 'RED'
      ? 'La red no permitió confirmar el resultado. Es seguro reintentar la misma operación.'
      : 'El servidor no pudo confirmar temporalmente el resultado. Es seguro reintentar la misma operación.'
  }
  if (operacion.estado === 'REQUIERE_SESION') {
    return 'La sesión venció. Inicia sesión con la misma cuenta y recupera una autorización válida antes de reenviar.'
  }
  if (operacion.estado === 'CONFLICTO') {
    return 'El servidor informó un conflicto 409. No se reintentará ni fusionará automáticamente; requiere revisión.'
  }
  if (operacion.ultimoError === 'AUTORIZACION') {
    return 'La membresía fue revocada o el rol no permite escribir. Solo podrá reenviarse tras recuperar permisos válidos.'
  }
  if (operacion.ultimoError === 'VALIDACION') {
    return 'El servidor rechazó los datos. Requiere revisión y no se reintentará automáticamente.'
  }
  return 'La solicitud fue rechazada de forma definitiva por seguridad o protocolo. Requiere revisión.'
}

function tituloPendienteSanitario(operacion: EventoSanitarioPendienteLocal) {
  if ('nombreVacuna' in operacion.payload) {
    return `Vacunación: ${operacion.payload.nombreVacuna}`
  }
  if (operacion.payload.tipo === 'REGISTRAR_PESO') return `Pesaje: ${operacion.payload.kilos} kg`
  const etiquetas = {
    DESPARASITACION: 'Desparasitación',
    TRATAMIENTO_SANITARIO: 'Tratamiento sanitario',
    REVISION_VETERINARIA: 'Revisión veterinaria',
  }
  return `${etiquetas[operacion.payload.tipo]}: ${operacion.payload.descripcion}`
}

const estadoAutomaticoInicial: EstadoSincronizacionAutomatica = { tipo: 'DESACTIVADA' }

function textoEstadoAutomatico(estado: EstadoSincronizacionAutomatica) {
  switch (estado.tipo) {
    case 'ACTIVADA': return 'Activada. Esperando operaciones pendientes.'
    case 'ESPERANDO_RECONEXION': return 'Sin conexión. Esperando reconexión.'
    case 'SINCRONIZANDO': return `Sincronizando en primer plano (intento ${estado.intento ?? 1}).`
    case 'REINTENTO_PROGRAMADO': return `Fallo temporal. Próximo intento en ${Math.ceil((estado.reintentoEnMs ?? 0) / 1_000)} s.`
    case 'SINCRONIZADA': return `${estado.sincronizadas ?? 0} ${estado.sincronizadas === 1 ? 'registro sincronizado' : 'registros sincronizados'}.`
    case 'ACCION_REQUERIDA': return 'Acción requerida. Revisa los pendientes o usa la sincronización manual.'
    case 'SESION_EXPIRADA': return 'Sesión expirada. Inicia sesión para continuar.'
    case 'PERMISO_INSUFICIENTE': return 'Permisos insuficientes. El servidor no autorizó la sincronización.'
    default: return 'Desactivada.'
  }
}

function tituloAnimal(animal: Animal) {
  return animal.nombre || animal.areteFrente || `${animal.sexo === 'HEMBRA' ? 'Hembra' : 'Macho'} sin nombre`
}

function descripcionAnimal(animal: Animal) {
  const textil = animal.coloresIdentificacionTextil
    ? `Lana/cinta: ${animal.coloresIdentificacionTextil}` : null
  return [animal.categoria ? etiquetasCategoria[animal.categoria] : null,
    animal.raza, [animal.areteFrente, animal.areteReverso].filter(Boolean).join(' / '),
    textil && (textil + ' (' + (animal.ubicacionIdentificacionTextil === 'AMBAS'
      ? 'ambas orejas' : animal.ubicacionIdentificacionTextil === 'IZQUIERDA' ? 'izquierda' : 'derecha') + ')')]
    .filter(Boolean).join(' · ') || 'Sin datos descriptivos adicionales'
}

const formatoPesoLista = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 3 })

function edadAnimal(fecha: string) {
  const [a, m, d] = fecha.split('-').map(Number)
  const [h, mes, dia] = fechaHoyLima().split('-').map(Number)
  const meses = Math.max(0, (h - a) * 12 + mes - m - (dia < d ? 1 : 0))
  const anos = Math.floor(meses / 12)
  return anos ? anos + (anos === 1 ? ' año' : ' años') : meses + (meses === 1 ? ' mes' : ' meses')
}

export function AnimalesPanel({ ganaderia, sesion, onSesionInvalida,
  vista = 'ganado', onRolEnLineaChange, onPendientesChange, accion, animalRuta, usarRutaPrivada }: AnimalesPanelProps) {
  const [acceso, setAcceso] = useState<AccesoGanaderia | null>(null)
  const [animales, setAnimales] = useState<Animal[]>([])
  const [candidatos, setCandidatos] = useState<Animal[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [formulario, setFormulario] = useState<FormularioAnimal>(formularioInicial)
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [mensaje, setMensaje] = useState<string | null>(null)
  const [cargando, setCargando] = useState(true)
  const [estadoListado, setEstadoListado] = useState<EstadoListadoAnimales>('CARGANDO')
  const [actualizandoLista, setActualizandoLista] = useState(false)
  const [cargandoMas, setCargandoMas] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [pendienteIncierto, setPendienteIncierto] = useState<SolicitudRegistroAnimal | null>(null)
  const [animalIdActual, setAnimalIdActual] = useState<string | null>(null)
  const [ficha, setFicha] = useState<Animal | null>(null)
  const [filtros, setFiltros] = useState<FiltrosAnimales>({})
  const [filtrosAplicados, setFiltrosAplicados] = useState(false)
  const filtrosVigentes = useRef<FiltrosAnimales | undefined>(undefined)
  const [seccionActiva, setSeccionActiva] = useState<SeccionFicha>('general')
  const [dialogo, setDialogo] = useState<'edicion' | 'qr'>()
  const [fotoActual, setFotoActual] = useState<string>()
  const [estadoFoto, setEstadoFoto] = useState<'cargando' | 'lista' | 'error'>('cargando')
  const solicitudFicha = useRef(0)
  const [alta, setAlta] = useState<'individual' | 'lote' | null>(null)
  const lanzadorAlta = useRef<HTMLButtonElement>(null)
  const [calendarioVisitado, setCalendarioVisitado] = useState(false)
  const [cargandoFicha, setCargandoFicha] = useState(false)
  const [pendientesLocales, setPendientesLocales] = useState<OperacionPendienteLocal[]>([])
  const [pendientesSanitarios, setPendientesSanitarios] =
    useState<EventoSanitarioPendienteLocal[]>([])
  const [revisionSanidadLocal, setRevisionSanidadLocal] = useState(0)
  const [modoSinConexion, setModoSinConexion] = useState(false)
  const [offlinePreparado, setOfflinePreparado] = useState(false)
  const [pendientesBloqueados, setPendientesBloqueados] = useState(0)
  const [sincronizando, setSincronizando] = useState(false)
  const [ultimaConfirmacion, setUltimaConfirmacion] = useState<string>()
  const archivoEnCurso = useRef(false)
  const [descarte, setDescarte] = useState<{ operationId: string; tipo: 'animal' | 'sanidad' }>()
  const [revisionConflicto, setRevisionConflicto] = useState<{ id: string; descripcion: string }>()
  const [sincronizacionAutomaticaActiva, setSincronizacionAutomaticaActiva] = useState(false)
  const [estadoSincronizacionAutomatica, setEstadoSincronizacionAutomatica] =
    useState<EstadoSincronizacionAutomatica>(estadoAutomaticoInicial)
  const [navegadorSinConexion, setNavegadorSinConexion] = useState(
    () => typeof navigator !== 'undefined' && navigator.onLine === false,
  )
  const envioEnCurso = useRef(false)
  const sincronizacionEnCurso = useRef(false)
  const controlSincronizacion = useRef<AbortController | null>(null)
  const procesarResultadoAutomatico = useRef<(
    resultado: ResultadoSincronizacionManual,
  ) => Promise<void>>(async () => undefined)
  const ambitoActual = useRef({ usuarioId: sesion.usuarioId, ganaderiaId: ganaderia.id })
  const invalidarSesionActual = useRef(onSesionInvalida)
  ambitoActual.current = { usuarioId: sesion.usuarioId, ganaderiaId: ganaderia.id }
  invalidarSesionActual.current = onSesionInvalida
  const controladorAutomatico = useRef<ControladorSincronizacionAutomatica | null>(null)
  if (!controladorAutomatico.current) {
    controladorAutomatico.current = new ControladorSincronizacionAutomatica({
      alCambiarEstado: estado => {
        setEstadoSincronizacionAutomatica(estado)
        if (estado.tipo === 'SESION_EXPIRADA') {
          setMensaje(mensajesError.sesion)
          void requerirRevalidacionOffline(ambitoActual.current).catch(() => undefined)
          invalidarSesionActual.current()
        }
        if (estado.tipo === 'PERMISO_INSUFICIENTE') {
          setMensaje(mensajesError.permiso)
          void bloquearAccesoOffline(ambitoActual.current).catch(() => undefined)
          setAcceso(null)
          setAnimales([])
          setEstadoListado('ERROR')
          setPendientesLocales([])
          setPendientesSanitarios([])
          setCursor(null)
          setFicha(null)
        }
      },
      alObtenerResultado: resultado => procesarResultadoAutomatico.current(resultado),
    })
  }

  useProteccionActualizacionPwa(
    `formulario-animal:${ganaderia.id}`,
    'FORMULARIO',
    formularioAnimalModificado(formulario) || enviando || Boolean(pendienteIncierto),
  )
  useProteccionActualizacionPwa(
    `sincronizacion-animal:${ganaderia.id}`,
    'SINCRONIZACION',
    sincronizando || estadoSincronizacionAutomatica.tipo === 'SINCRONIZANDO',
  )

  const ambitoLocal = { usuarioId: sesion.usuarioId, ganaderiaId: ganaderia.id }
  const operacionesRecuperables = pendientesLocales.filter(esOperacionRecuperable)
  const sanitariasRecuperables = pendientesSanitarios.filter(esOperacionRecuperable)
  const hayPendientesAutomaticos = operacionesRecuperables.length
    + sanitariasRecuperables.length > 0

  useEffect(() => {
    const marcarOnline = () => setNavegadorSinConexion(false)
    const marcarOffline = () => setNavegadorSinConexion(true)
    window.addEventListener('online', marcarOnline)
    window.addEventListener('offline', marcarOffline)
    return () => {
      window.removeEventListener('online', marcarOnline)
      window.removeEventListener('offline', marcarOffline)
    }
  }, [])

  useEffect(() => {
    controladorAutomatico.current?.actualizarContexto({
      sesion,
      ganaderiaId: ganaderia.id,
      conectado: !navegadorSinConexion,
      hayPendientes: hayPendientesAutomaticos,
      colaBloqueada: !offlinePreparado,
      puedeEscribir: acceso?.rol === 'PROPIETARIO' || acceso?.rol === 'EDITOR',
      sincronizacionManualEnCurso: sincronizando,
    })
  }, [acceso?.rol, ganaderia.id, hayPendientesAutomaticos, navegadorSinConexion,
    offlinePreparado, sesion, sincronizando])

  useEffect(() => () => controladorAutomatico.current?.destruir(), [])

  function cambiarSincronizacionAutomatica(activa: boolean) {
    setSincronizacionAutomaticaActiva(activa)
    if (!activa) {
      controladorAutomatico.current?.desactivar()
      return
    }
    controladorAutomatico.current?.activar({
      sesion,
      ganaderiaId: ganaderia.id,
      conectado: !navegadorSinConexion,
      hayPendientes: hayPendientesAutomaticos,
      colaBloqueada: !offlinePreparado,
      puedeEscribir: acceso?.rol === 'PROPIETARIO' || acceso?.rol === 'EDITOR',
      sincronizacionManualEnCurso: sincronizando,
    })
  }

  function fallo(error: unknown) {
    return error instanceof ErrorAnimal ? error : new ErrorAnimal('servicio')
  }

  function aplicarFallo(error: ErrorAnimal) {
    setMensaje(mensajesError[error.tipo])
    if (error.tipo === 'validacion') setErrores(error.erroresPorCampo)
    if (error.tipo === 'sesion') {
      void requerirRevalidacionOffline(ambitoLocal).catch(() => undefined)
      onSesionInvalida()
    }
    if (error.tipo === 'permiso') {
      void bloquearAccesoOffline(ambitoLocal).catch(() => undefined)
      setAcceso(null)
      setAnimales([])
      setCandidatos([])
      setEstadoListado('ERROR')
      setPendientesLocales([])
      setPendientesSanitarios([])
      setCursor(null)
      setFicha(null)
    }
  }

  async function cargarPrimeraPagina() {
    try {
      const filtros = filtrosVigentes.current
      const pagina = await (filtros ? listarAnimales(ganaderia.id, sesion.accessToken, undefined, filtros)
        : listarAnimales(ganaderia.id, sesion.accessToken))
      if (filtros !== filtrosVigentes.current) return
      setAnimales(pagina.items)
      if (!filtros) setCandidatos(pagina.items)
      setCursor(pagina.siguienteCursor)
      setEstadoListado('LISTO')
    } catch (error) {
      setEstadoListado('ERROR')
      throw error
    }
  }

  async function cargarPendientesLocales() {
    const [resultado, sanidad] = await Promise.all([
      listarPendientesAutorizados(ambitoLocal),
      listarEventosSanitariosPendientesAutorizados(ambitoLocal),
    ])
    setPendientesLocales(resultado.operaciones)
    setPendientesSanitarios(sanidad.operaciones)
    return { ...resultado, sanitarias: sanidad.operaciones }
  }

  function prepararOffline() {
    if (!acceso || acceso.rol === 'LECTOR') return
    setAlta(null)
    setMensaje('En «Preparar consulta sin conexión» selecciona las fichas que necesitas.')
    requestAnimationFrame(() => {
      const destino = document.getElementById('preparar-copia-offline')
      destino?.scrollIntoView?.({ block: 'start' })
      destino?.querySelector('button')?.focus()
    })
  }

  useEffect(() => {
    let activo = true
    const ambito = { usuarioId: sesion.usuarioId, ganaderiaId: ganaderia.id }
    setOfflinePreparado(false)
    setPendientesBloqueados(0)
    const revisar = async (cargar = true) => {
      try {
        const [material, estado] = await Promise.all([custodiaCola.material(ambito), custodiaCola.estado(ambito)])
        if (!activo) return
        setOfflinePreparado(Boolean(material))
        setPendientesBloqueados(material ? 0 : estado.pendientes)
        if (!material) {
          setPendientesLocales([])
          setPendientesSanitarios([])
          return
        }
        if (!cargar) return
        const [animales, sanidad] = await Promise.all([
          listarPendientesAutorizados(ambito), listarEventosSanitariosPendientesAutorizados(ambito),
        ])
        if (!activo || await custodiaCola.material(ambito) !== material) return
        setPendientesLocales(animales.operaciones)
        setPendientesSanitarios(sanidad.operaciones)
      } catch {
        if (activo) setOfflinePreparado(false)
      }
    }
    const dejar = observarCustodia(() => { void revisar() })
    const alReconectar = () => { void revisar() }
    window.addEventListener('online', alReconectar)
    void revisar(false)
    const revisarVigencia = window.setInterval(() => {
      void custodiaCola.material(ambito).catch(() => undefined)
    }, 5000)
    return () => {
      activo = false
      dejar()
      window.removeEventListener('online', alReconectar)
      window.clearInterval(revisarVigencia)
      custodiaCola.bloquear(ambito)
    }
  }, [ganaderia.id, sesion.usuarioId])

  async function procesarResultadoSincronizacion(
    resultado: ResultadoSincronizacionManual,
    automatica: boolean,
  ) {
    if (!automatica && resultado.operaciones.some(
      operacion => operacion.codigoError === 'AUTENTICACION',
    )) {
      aplicarFallo(new ErrorAnimal('sesion'))
      return
    }
    if (!automatica && resultado.operaciones.some(
      operacion => operacion.codigoError === 'AUTORIZACION',
    )) {
      aplicarFallo(new ErrorAnimal('permiso'))
      return
    }
    const pendientes = await cargarPendientesLocales()
    setRevisionSanidadLocal(actual => actual + 1)
    if (resultado.confirmadasRemotamente > 0) {
      setUltimaConfirmacion(new Date().toISOString())
      try {
        await cargarPrimeraPagina()
      } catch (error) {
        const errorAnimal = fallo(error)
        if (errorAnimal.tipo === 'sesion' || errorAnimal.tipo === 'permiso') {
          aplicarFallo(errorAnimal)
          return
        }
      }
    }
    setModoSinConexion(false)
    if (!automatica) {
      if (resultado.sincronizadas === resultado.total && resultado.total > 0) {
        setMensaje(`${resultado.sincronizadas} ${resultado.sincronizadas === 1
          ? 'registro pendiente sincronizado' : 'registros pendientes sincronizados'} correctamente.`)
      } else if (resultado.confirmadasRemotamente > 0 && resultado.fallidas > 0) {
        setMensaje('El servidor confirmó el registro, pero falta completar su confirmación local. No generes otra operación; vuelve a sincronizar más tarde.')
      } else if (resultado.fallidas > 0) {
        setMensaje(`${resultado.fallidas} ${resultado.fallidas === 1
          ? 'operación requiere' : 'operaciones requieren'} atención. Revisa el estado antes de reintentar.`)
      } else if (resultado.ocupadas > 0) {
        setMensaje('Otra pestaña ya está procesando estas operaciones. Actualiza el listado en unos segundos.')
      } else if (pendientes.operaciones.length + pendientes.sanitarias.length === 0) {
        setMensaje('No hay operaciones pendientes para sincronizar.')
      }
    }
  }

  procesarResultadoAutomatico.current = resultado =>
    procesarResultadoSincronizacion(resultado, true)

  async function sincronizarPendientes() {
    if (!acceso || acceso.rol === 'LECTOR' || sincronizacionEnCurso.current
        || navegadorSinConexion
        || operacionesRecuperables.length + sanitariasRecuperables.length === 0) return

    sincronizacionEnCurso.current = true
    setSincronizando(true)
    setMensaje(null)
    const control = new AbortController()
    controlSincronizacion.current = control
    try {
      const resultado = await ejecutarConProteccionActualizacionPwa(() =>
        sincronizarPendientesManualmente(sesion, ganaderia.id, control.signal))
      await procesarResultadoSincronizacion(resultado, false)
    } catch (error) {
      if (control.signal.aborted) return
      const tipo = error instanceof ErrorSincronizacion ? error.tipo : 'servicio'
      if (tipo === 'sesion') {
        aplicarFallo(new ErrorAnimal('sesion'))
      } else if (tipo === 'permiso') {
        aplicarFallo(new ErrorAnimal('permiso'))
      } else if (tipo === 'conexion') {
        setMensaje('No hay conexión estable. Las operaciones permanecen guardadas en este dispositivo.')
      } else if (tipo === 'almacenamiento') {
        setMensaje('No pudimos actualizar el almacenamiento local. No se descartó ninguna operación pendiente.')
      } else if (tipo === 'enCurso') {
        setMensaje('La sincronización ya está en curso.')
      } else {
        setMensaje('El servicio no pudo iniciar la sincronización. Las operaciones locales se conservan.')
      }
      try {
        await cargarPendientesLocales()
      } catch {
        // La operación permanece en IndexedDB aunque no podamos refrescar la vista.
      }
    } finally {
      if (controlSincronizacion.current === control) controlSincronizacion.current = null
      sincronizacionEnCurso.current = false
      setSincronizando(false)
    }
  }

  useEffect(() => {
    setAcceso(null)
    setAnimales([])
    setEstadoListado('CARGANDO')
    setCursor(null)
    setFicha(null)
    setPendientesLocales([])
    setPendientesSanitarios([])
    setRevisionSanidadLocal(0)
    setModoSinConexion(false)
    setSincronizando(false)
    setUltimaConfirmacion(undefined)
    setRevisionConflicto(undefined)
    setActualizandoLista(false)
    controladorAutomatico.current?.desactivar()
    setSincronizacionAutomaticaActiva(false)
    setEstadoSincronizacionAutomatica(estadoAutomaticoInicial)
    setMensaje(null)
    setErrores({})
    setFormulario(formularioInicial)
    setPendienteIncierto(null)
    setAnimalIdActual(null)
    setCargando(true)
    return () => {
      controlSincronizacion.current?.abort()
      controlSincronizacion.current = null
      sincronizacionEnCurso.current = false
    }
  }, [ganaderia.id, sesion.usuarioId])

  useEffect(() => {
    let activo = true
    async function cargar() {
      try {
        const contexto = await consultarAccesoGanaderia(ganaderia.id, sesion.accessToken)
        if (!activo) return
        setAcceso(contexto)
        setModoSinConexion(false)
        try {
          const existente = await cargarPendientesLocales()
          if (contexto.rol === 'LECTOR' && existente.contexto && existente.contexto.rol !== 'LECTOR') {
            await bloquearAccesoOffline(ambitoLocal)
            if (activo) { setPendientesLocales([]); setPendientesSanitarios([]) }
          }
        } catch {
          if (activo) setMensaje('El acceso online funciona, pero el almacenamiento offline no está disponible en este dispositivo.')
        }
        try {
          const filtros = filtrosVigentes.current
          const pagina = await (filtros ? listarAnimales(ganaderia.id, sesion.accessToken, undefined, filtros)
            : listarAnimales(ganaderia.id, sesion.accessToken))
          if (!activo || filtros !== filtrosVigentes.current) return
          setAnimales(pagina.items)
          if (!filtros) setCandidatos(pagina.items)
          setCursor(pagina.siguienteCursor)
          setEstadoListado('LISTO')
        } catch (error) {
          if (!activo) return
          const errorAnimal = fallo(error)
          if (errorAnimal.tipo !== 'conexion') throw errorAnimal
          setEstadoListado('ERROR')
          setModoSinConexion(true)
          setMensaje('Sin conexión. Los animales confirmados no se actualizaron; puedes ver tus pendientes locales autorizados.')
        }
      } catch (error) {
        if (!activo) return
        if (error instanceof ErrorGanaderia) {
          if (error.tipo === 'conexion') {
            try {
              const local = await cargarPendientesLocales()
              if (!activo) return
              if ((local.autorizacion === 'AUTORIZADA_ESCRITURA' || local.autorizacion === 'SOLO_LECTURA') && local.contexto) {
                setAcceso({
                  ganaderiaId: local.contexto.ganaderiaId,
                  rol: local.contexto.rol,
                  estado: 'ACTIVA',
                  validadoEn: local.contexto.validadoEnServidor,
                })
                setModoSinConexion(true)
                setEstadoListado('ERROR')
                setMensaje('Sin conexión. Desbloquea la copia local para consultar o preparar registros provisionales.')
              } else {
                setMensaje(mensajesAutorizacionOffline[local.autorizacion])
              }
            } catch {
              setMensaje('No hay conexión y no pudimos consultar el almacenamiento offline de este dispositivo.')
            }
          } else {
            const tipo = error.tipo === 'sesion' ? 'sesion'
              : error.tipo === 'seguridad' ? 'permiso' : 'servicio'
            aplicarFallo(new ErrorAnimal(tipo))
          }
        } else {
          const errorAnimal = fallo(error)
          setEstadoListado('ERROR')
          aplicarFallo(errorAnimal)
        }
      } finally {
        if (activo) setCargando(false)
      }
    }
    void cargar()
    return () => {
      activo = false
    }
  }, [ganaderia.id, sesion.accessToken, sesion.usuarioId, onSesionInvalida])

  function cambiar<K extends keyof FormularioAnimal>(campo: K, valor: FormularioAnimal[K]) {
    if (pendienteIncierto) return
    setFormulario(actual => ({ ...actual, [campo]: valor }))
    setErrores(actual => {
      const siguientes = { ...actual }
      delete siguientes[campo]
      return siguientes
    })
    setMensaje(null)
  }

  function cambiarSexo(sexo: '' | SexoAnimal) {
    if (pendienteIncierto) return
    setFormulario(actual => ({
      ...actual,
      sexo,
      categoria: actual.categoria && sexo
        && categoriasPorSexo[sexo].includes(actual.categoria as never) ? actual.categoria : '',
    }))
    setErrores(actual => {
      const siguientes = { ...actual }
      delete siguientes.sexo
      delete siguientes.categoria
      return siguientes
    })
    setMensaje(null)
  }

  async function registrar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!acceso || acceso.rol === 'LECTOR' || envioEnCurso.current) return

    let solicitud = pendienteIncierto
    if (!solicitud) {
      const erroresFormulario = validarFormulario(formulario)
      setErrores(erroresFormulario)
      if (Object.keys(erroresFormulario).length > 0) {
        setMensaje(mensajesError.validacion)
        return
      }
      const animalId = animalIdActual ?? crypto.randomUUID()
      setAnimalIdActual(animalId)
      solicitud = crearSolicitud(formulario, animalId)
    }

    envioEnCurso.current = true
    setEnviando(true)
    setMensaje(null)
    try {
      const resultado = await registrarAnimal(ganaderia.id, solicitud, sesion.accessToken)
      setPendienteIncierto(null)
      setAnimalIdActual(null)
      setFormulario(formularioInicial)
      setErrores({})
      const aviso = resultado.advertencias.includes('ARETE_COINCIDENTE')
        ? ' Revisa el arete: coincide con otro registro de esta ganadería.' : ''
      setMensaje(`Animal registrado correctamente.${aviso}`)
      try {
        await cargarPrimeraPagina()
      } catch (error) {
        const errorAnimal = fallo(error)
        if (errorAnimal.tipo === 'sesion' || errorAnimal.tipo === 'permiso') aplicarFallo(errorAnimal)
        else setMensaje(`Animal registrado correctamente.${aviso} Actualiza el listado para verlo.`)
      }
    } catch (error) {
      const errorAnimal = fallo(error)
      if (errorAnimal.tipo === 'conexion') {
        setPendienteIncierto(solicitud)
        try {
          const local = await guardarRegistroPendienteAutorizado(ambitoLocal, solicitud)
          if (local.operacion) {
            setPendientesLocales(actuales => {
              const sinDuplicado = actuales.filter(item => item.operationId !== local.operacion?.operationId)
              return [...sinDuplicado, local.operacion!]
            })
            setPendienteIncierto(null)
            setAnimalIdActual(null)
            setFormulario(formularioInicial)
            setErrores({})
            setModoSinConexion(true)
            setOfflinePreparado(true)
            setMensaje('Guardado en este dispositivo. Pendiente de sincronización.')
          } else {
            setMensaje(mensajesAutorizacionOffline[local.autorizacion])
          }
        } catch {
          setMensaje('No se pudo guardar en este dispositivo. Conservamos el formulario para que puedas reintentar.')
        }
      } else if (errorAnimal.tipo === 'servicio' || errorAnimal.tipo === 'limite') {
        setPendienteIncierto(solicitud)
        aplicarFallo(errorAnimal)
      } else {
        setPendienteIncierto(null)
        if (errorAnimal.tipo === 'conflicto') setAnimalIdActual(null)
        aplicarFallo(errorAnimal)
      }
    } finally {
      envioEnCurso.current = false
      setEnviando(false)
    }
  }

  async function actualizarLista() {
    setActualizandoLista(true)
    setMensaje(null)
    try {
      const contexto = await consultarAccesoGanaderia(ganaderia.id, sesion.accessToken)
      setAcceso(contexto)
      setModoSinConexion(false)
      try {
        const existente = await cargarPendientesLocales()
        if (contexto.rol === 'LECTOR' && existente.contexto && existente.contexto.rol !== 'LECTOR') {
          await bloquearAccesoOffline(ambitoLocal)
          setPendientesLocales([])
          setPendientesSanitarios([])
        }
      } catch {
        setMensaje('El listado online se actualizó, pero el almacenamiento offline no está disponible.')
      }
      await cargarPrimeraPagina()
    } catch (error) {
      setEstadoListado('ERROR')
      if (error instanceof ErrorGanaderia) {
        if (error.tipo === 'conexion') {
          setModoSinConexion(true)
        } else {
          const tipo = error.tipo === 'sesion' ? 'sesion'
            : error.tipo === 'seguridad' ? 'permiso' : 'servicio'
          aplicarFallo(new ErrorAnimal(tipo))
        }
      } else {
        const errorAnimal = fallo(error)
        if (errorAnimal.tipo === 'sesion' || errorAnimal.tipo === 'permiso') {
          aplicarFallo(errorAnimal)
        } else if (errorAnimal.tipo === 'conexion') {
          setModoSinConexion(true)
        }
      }
    } finally {
      setActualizandoLista(false)
    }
  }

  async function cargarMas() {
    if (!cursor || cargandoMas) return
    setCargandoMas(true)
    setMensaje(null)
    try {
      const filtros = filtrosVigentes.current
      const pagina = await (filtros ? listarAnimales(ganaderia.id, sesion.accessToken, cursor, filtros)
        : listarAnimales(ganaderia.id, sesion.accessToken, cursor))
      if (filtros !== filtrosVigentes.current) return
      setAnimales(actuales => {
        const porId = new Map(actuales.map(animal => [animal.animalId, animal]))
        pagina.items.forEach(animal => porId.set(animal.animalId, animal))
        return Array.from(porId.values())
      })
      setCursor(pagina.siguienteCursor)
    } catch (error) {
      aplicarFallo(fallo(error))
    } finally {
      setCargandoMas(false)
    }
  }

  async function abrirFicha(animalId: string) {
    const orden = ++solicitudFicha.current
    setDialogo(undefined)
    setFotoActual(undefined)
    setEstadoFoto('cargando')
    setCargandoFicha(true)
    setMensaje(null)
    try {
      const animal = await consultarAnimal(ganaderia.id, animalId, sesion.accessToken)
      if (orden === solicitudFicha.current) setFicha(animal)
    } catch (error) {
      if (orden === solicitudFicha.current) { setFicha(null); aplicarFallo(fallo(error)) }
    } finally {
      if (orden === solicitudFicha.current) setCargandoFicha(false)
    }
  }

  const puedeRegistrar = acceso?.rol === 'PROPIETARIO' || acceso?.rol === 'EDITOR'
  const sincronizandoAutomaticamente = estadoSincronizacionAutomatica.tipo === 'SINCRONIZANDO'
  const camposBloqueados = enviando || Boolean(pendienteIncierto)
  // IndexedDB excluye SINCRONIZADO. Una operación no resuelta debe seguir
  // visible aunque el animal ya aparezca en GET: puede faltar guardar el recibo.
  const pendientesVisibles = offlinePreparado ? pendientesLocales : []
  const recuperablesVisibles = pendientesVisibles.filter(esOperacionRecuperable)
  const sanitariasVisibles = offlinePreparado ? pendientesSanitarios : []
  const sanitariasRecuperablesVisibles = sanitariasVisibles.filter(esOperacionRecuperable)
  const totalPendientesVisibles = pendientesVisibles.length + sanitariasVisibles.length
  const totalRecuperablesVisibles = recuperablesVisibles.length
    + sanitariasRecuperablesVisibles.length
  const enGanado = vista === 'ganado'
  const fichaId = ficha?.animalId
  const [ultimoDato, setUltimoDato] = useState<{ animalId: string; peso: MedicionPeso }>()
  const ultimoPeso = ultimoDato?.animalId === fichaId ? ultimoDato?.peso : undefined
  const accionAtendida = useRef<number | undefined>(undefined)
  const objetivoFicha = useRef<number | undefined>(undefined)
  const encabezadoFicha = useRef<HTMLHeadingElement>(null)
  const filaFicha = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (cargandoFicha) return
    if (fichaId) encabezadoFicha.current?.focus()
    else if (filaFicha.current?.isConnected) {
      const fila = filaFicha.current
      if (!usarRutaPrivada) {
        fila.focus()
        filaFicha.current = null
        return
      }
      const marco = requestAnimationFrame(() => {
        if (!fila.isConnected || fila.closest('[hidden]')) return
        fila.focus()
        filaFicha.current = null
      })
      return () => cancelAnimationFrame(marco)
    }
  }, [cargandoFicha, fichaId, usarRutaPrivada])
  const enCalendario = vista === 'calendario'
  const seccionFicha = vistasDeFicha[vista]
  const detalleAbierto = Boolean((ficha || cargandoFicha) && (enGanado || seccionFicha))
  const verListado = !detalleAbierto && (enGanado || Boolean(seccionFicha))
  const puedeAdministrarAnuncios = acceso?.rol === 'PROPIETARIO' && !navegadorSinConexion
  const alFallarFicha = (error: unknown) => {
    const e = fallo(error)
    if (e.tipo === 'sesion' || e.tipo === 'permiso') aplicarFallo(e)
  }
  const rutaPrevia = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!usarRutaPrivada) return
    if (!animalRuta) {
      if (rutaPrevia.current) {
        solicitudFicha.current++
        setFicha(null)
        setCargandoFicha(false)
        setDialogo(undefined)
      }
      rutaPrevia.current = undefined
      return
    }
    if (!acceso || cargando || modoSinConexion || navegadorSinConexion) return
    if (rutaPrevia.current === animalRuta && (fichaId === animalRuta || cargandoFicha)) return
    if (rutaPrevia.current === animalRuta) return
    rutaPrevia.current = animalRuta
    setAlta(null)
    void abrirFicha(animalRuta)
  }, [animalRuta, acceso, cargando, fichaId, cargandoFicha, modoSinConexion, navegadorSinConexion, usarRutaPrivada])
  useEffect(() => {
    if (!fichaId || !usarRutaPrivada || !acceso || navegadorSinConexion || modoSinConexion) return
    const abortar = new AbortController()
    void listarFotos({ ganaderiaId: ganaderia.id, animalId: fichaId, token: sesion.accessToken }, abortar.signal)
      .then(lista => {
        if (abortar.signal.aborted) return
        setFotoActual(lista.find(f => f.principal)?.id)
        setEstadoFoto('lista')
      }).catch(error => {
        if (abortar.signal.aborted) return
        setEstadoFoto('error')
        alFallarFicha(error)
      })
    return () => abortar.abort()
  }, [fichaId, ganaderia.id, sesion.accessToken, usarRutaPrivada, acceso, navegadorSinConexion, modoSinConexion])

  function volverListado() {
    if (usarRutaPrivada && animalRuta) {
      window.location.hash = 'mis-ganaderias'
      return
    }
    solicitudFicha.current++
    setFicha(null)
    setCargandoFicha(false)
  }

  function consultarFiltros(evento: FormEvent) {
    evento.preventDefault()
    if (actualizandoLista || cargandoMas) return
    const solicitud = { ...filtros, buscar: filtros.buscar?.trim(), raza: filtros.raza?.trim() }
    const usaFiltros = Object.values(solicitud).some(Boolean)
    filtrosVigentes.current = usaFiltros ? solicitud : undefined
    setFiltrosAplicados(usaFiltros)
    setCursor(null)
    void actualizarLista()
  }

  useEffect(() => {
    if (enCalendario) setCalendarioVisitado(true)
  }, [enCalendario])
  useEffect(() => {
    if (!enGanado) setAlta(null)
  }, [enGanado])
  const rolEnLinea = navegadorSinConexion || modoSinConexion ? null : (acceso?.rol ?? null)
  useEffect(() => {
    onRolEnLineaChange?.(rolEnLinea, !cargando)
  }, [onRolEnLineaChange, rolEnLinea, cargando])
  useEffect(() => {
    onPendientesChange?.(acceso ? totalPendientesVisibles : 0)
  }, [acceso, totalPendientesVisibles, onPendientesChange])

  useEffect(() => {
    if (!fichaId || !rolEnLinea) return
    let vigente = true
    void consultarPesos(ganaderia.id, fichaId, sesion.accessToken).then(({ ultimo }) => {
      if (vigente) setUltimoDato(ultimo ? { animalId: fichaId, peso: ultimo } : undefined)
    }).catch(() => { if (vigente) setUltimoDato(undefined) })
    return () => { vigente = false }
  }, [fichaId, rolEnLinea, ganaderia.id, sesion.accessToken])

  useEffect(() => {
    if (!accion || !acceso || vista === 'inicio' || accionAtendida.current === accion.turno) return
    if (enGanado && puedeRegistrar && accion.formulario === 'registro-animal' && alta !== 'individual') {
      setAlta('individual')
      return
    }
    if (enGanado && accion.formulario === 'automatic-sync-title' && (alta || detalleAbierto)) {
      setAlta(null)
      volverListado()
      return
    }
    if (accion.animalId && accion.animalId !== fichaId) {
      if (objetivoFicha.current !== accion.turno) {
        objetivoFicha.current = accion.turno
        void abrirFicha(accion.animalId)
      }
      return
    }
    const id = accion.formulario
    const objetivo = id ? document.getElementById(id) : null
    if (!objetivo || objetivo.closest('[hidden]')) return
    const panel = objetivo.closest('details')
    if (panel) panel.open = true
    accionAtendida.current = accion.turno
    objetivo.scrollIntoView({ block: 'start' })
    const foco = objetivo.matches('[tabindex]') ? objetivo
      : objetivo.querySelector<HTMLElement>('select:not(:disabled), input:not(:disabled), textarea:not(:disabled)')
    foco?.focus({ preventScroll: true })
  }, [accion, acceso, fichaId, cargandoFicha, vista, enGanado, puedeRegistrar, alta, detalleAbierto])

  useEffect(() => {
    if (!alta || !enGanado || !puedeRegistrar) return
    const destino = document.getElementById(alta === 'individual' ? 'registro-animal' : 'alta-masiva-ganado')
    if (destino instanceof HTMLDetailsElement) destino.open = true
    destino?.scrollIntoView({ block: 'start' })
    const foco = destino?.querySelector<HTMLElement>('summary') ?? destino
    foco?.focus({ preventScroll: true })
  }, [alta, enGanado, puedeRegistrar])

  async function confirmarDescarte() {
    if (!descarte || !puedeRegistrar || archivoEnCurso.current) return
    archivoEnCurso.current = true
    const ambito = ambitoActual.current
    try {
      const archivada = await archivarPendienteOffline(ambito, descarte.operationId, descarte.tipo)
      if (ambitoActual.current.usuarioId !== ambito.usuarioId || ambitoActual.current.ganaderiaId !== ambito.ganaderiaId) return
      setDescarte(undefined)
      setMensaje(archivada ? 'Operación retirada de la cola activa de este dispositivo. No se modificó el servidor.'
        : 'La operación ya no puede retirarse. Comprueba el acceso o el estado actual.')
      await cargarPendientesLocales()
    } catch {
      setMensaje('No se pudo retirar la operación. El original se conserva.')
    } finally {
      archivoEnCurso.current = false
    }
  }

  function cerrarAlta() {
    setAlta(null)
    lanzadorAlta.current?.focus()
  }

  return (
    <section className="animals-panel" id="mis-animales" data-modulo={vista} aria-labelledby="animals-title">
      <div className="animals-heading" hidden={enGanado && detalleAbierto}>
        <div>
          <p className="eyebrow"><span className="small-rule" /> MI GANADO</p>
          <h3 id="animals-title">{titulosDeVista[vista] ?? 'Mis animales'}</h3>
          <p>{ganaderia.nombre}</p>
        </div>
        {acceso && (!onRolEnLineaChange || modoSinConexion) && <span className="access-badge">
          Acceso: {acceso.rol.toLowerCase()}{modoSinConexion ? ' · offline' : ''}
        </span>}
        {enGanado && puedeRegistrar && <div className="gc-acciones-ganado">
          <button className="button button-primary" type="button" ref={lanzadorAlta}
            aria-expanded={alta === 'individual'} aria-controls="registro-animal"
            onClick={() => setAlta('individual')}><Icono nombre="mas"/> Nuevo bovino</button>
          {!navegadorSinConexion && <button className="button button-outline" type="button"
            aria-expanded={alta === 'lote'} aria-controls="alta-masiva-ganado"
            onClick={() => setAlta('lote')}>Registro masivo</button>}
        </div>}
      </div>

      {mensaje && <div className="form-notice animals-notice" role="status">{mensaje}</div>}
      <div className={enGanado ? 'animals-stage animals-stage-ganado' : 'animals-stage'}
        data-flujo={enGanado && alta && puedeRegistrar ? 'alta' : detalleAbierto ? 'ficha' : 'lista'}
        data-offline={navegadorSinConexion || modoSinConexion}>
      {cargando ? (
        <p className="animals-loading" role="status">Verificando acceso y consultando animales…</p>
      ) : !acceso ? (
        <div className="animals-empty"><p>No hay acceso vigente para mostrar esta ganadería.</p></div>
      ) : (
        <div className={enGanado ? 'animals-layout' : 'animals-browser'} hidden={!verListado && !navegadorSinConexion && !modoSinConexion}>
          <div className="animals-list-column" aria-busy={actualizandoLista}>
            {enGanado && <CentroPreparacionOffline key={sesion.usuarioId + ':' + ganaderia.id}
              usuarioId={sesion.usuarioId} ganaderiaId={ganaderia.id} ganaderiaNombre={ganaderia.nombre} accessToken={sesion.accessToken}
              sinConexion={navegadorSinConexion || modoSinConexion} puedeEscribir={puedeRegistrar}
              onSesionInvalida={onSesionInvalida} onAccesoPerdido={() => aplicarFallo(new ErrorAnimal('permiso'))}/>}
            {!navegadorSinConexion && <><div className="animals-list-heading">
              <h4>Animales registrados</h4>
              {estadoListado === 'LISTO' && <span className="gc-cantidad-animal">{animales.length}{cursor ? ' cargados' : ' en total'}</span>}
              <button className="button button-outline" type="button"
                onClick={() => void actualizarLista()} disabled={actualizandoLista}>
                {actualizandoLista ? 'Actualizando…' : 'Actualizar'}
              </button>
            </div>
            {estadoListado === 'ERROR' && (
              <div className="animals-list-error" role="alert">
                <strong>No se pudo cargar el listado de animales</strong>
                <p>{animales.length > 0
                  ? 'Conservamos los últimos datos cargados, pero podrían estar desactualizados.'
                  : 'No se confirmó si existen animales. Pulsa «Actualizar» para volver a intentarlo.'}</p>
              </div>
            )}
            </>}
            {!(navegadorSinConexion || modoSinConexion) && <>
            <form className="ficha-filtros" onSubmit={consultarFiltros}>
              <label className="form-field">Buscar por nombre, arete o raza
                <input type="search" maxLength={100} value={filtros.buscar ?? ''} onChange={e => setFiltros({ ...filtros, buscar: e.target.value })} />
              </label>
              <details className="ficha-filtros-opciones">
                <summary>Más filtros{filtrosAplicados ? ' · activos' : ''}</summary>
                <div className="ficha-filtros-grid">
              <label className="form-field">Raza
                <input type="search" maxLength={100} value={filtros.raza ?? ''} onChange={e => setFiltros({ ...filtros, raza: e.target.value })} />
              </label>
              <label className="form-field">Categoría
                <select value={filtros.categoria ?? ''} onChange={e => setFiltros({ ...filtros, categoria: e.target.value as FiltrosAnimales['categoria'] })}>
                  <option value="">Todas</option>{Object.entries(etiquetasCategoria).map(([clave, nombre]) => <option key={clave} value={clave}>{nombre}</option>)}
                </select>
              </label>
              <label className="form-field">Filtrar por sexo
                <select value={filtros.sexo ?? ''} onChange={e => setFiltros({ ...filtros, sexo: e.target.value as FiltrosAnimales['sexo'] })}>
                  <option value="">Todos</option><option value="HEMBRA">Hembras</option><option value="MACHO">Machos</option>
                </select>
              </label>
              <label className="form-field">Estado
                <select value={filtros.estado ?? ''} onChange={e => setFiltros({ ...filtros, estado: e.target.value as FiltrosAnimales['estado'] })}>
                  <option value="">Todos</option><option value="ACTIVO">Activo</option><option value="VENDIDO">Vendido</option>
                </select>
              </label>
                </div>
              </details>
              <button className="button button-outline" type="submit" disabled={actualizandoLista || cargandoMas}>Aplicar filtros</button>
            </form>
            {estadoListado === 'LISTO' && animales.length === 0 ? (
              <div className="animals-empty"><p>{filtrosAplicados ? "Ningún animal coincide con los filtros." : "Aún no hay animales registrados en esta ganadería."}</p></div>
            ) : animales.length > 0 && (
              <div className="animal-list" aria-label="Animales de la ganadería">
                {animales.map(animal => (
                  <button className="animal-option" type="button" key={animal.animalId}
                    aria-expanded={fichaId === animal.animalId}
                    aria-controls={fichaId === animal.animalId ? 'ficha-animal-activa' : undefined}
                    onClick={event => {
                      setAlta(null)
                      filaFicha.current = event.currentTarget
                      if (usarRutaPrivada) window.location.hash = rutaFicha(animal.animalId)
                      else void abrirFicha(animal.animalId)
                    }}>
                    <MiniaturaFicha acceso={{ ganaderiaId: ganaderia.id, animalId: animal.animalId, token: sesion.accessToken }} id={rolEnLinea ? animal.fotoPrincipalId : undefined}/>
                    <span className="gc-nombre-animal">
                      <strong>{tituloAnimal(animal)}</strong>
                      <small>{descripcionAnimal(animal)}</small>
                      <small>{animal.sexo === 'HEMBRA' ? 'Hembra' : 'Macho'}{animal.fechaNacimiento ? ' · ' + edadAnimal(animal.fechaNacimiento) : ''}</small>
                      {animal.ultimoPeso != null && <small className="gc-peso-lista">{formatoPesoLista.format(animal.ultimoPeso)} kg</small>}
                    </span>
                    <span className="gc-estado-animal" data-vendido={animal.estado === 'VENDIDO'}>{animal.estado === 'VENDIDO' ? 'Vendido' : 'Activo'}</span>
                    <span className="gc-abrir-ficha">Ver ficha <Icono nombre="flecha"/></span>
                  </button>
                ))}
              </div>
            )}
            {cursor && (
              <button className="button button-outline load-more" type="button"
                onClick={() => void cargarMas()} disabled={cargandoMas}>
                {cargandoMas ? 'Cargando…' : 'Cargar más'}
              </button>
            )}
            </>}
            <section className="automatic-sync" aria-labelledby="automatic-sync-title" hidden={!enGanado}>
              <div>
                <h4 id="automatic-sync-title" tabIndex={-1}>Centro de sincronización</h4>
                <p>{navegadorSinConexion || modoSinConexion ? 'Sin conexión' : 'Con conexión'} · {totalPendientesVisibles} pendientes.
                  {ultimaConfirmacion && ' Última confirmación: ' + new Date(ultimaConfirmacion).toLocaleString('es-PE', { timeZone: 'America/Lima' }) + '.'}</p>
                {totalPendientesVisibles > 0 && <ul className="gc-sincronizacion-estados" aria-label="Estados de la cola">
                  {Object.entries(etiquetasEstadoPendiente).map(([estado, etiqueta]) => {
                    const total = pendientesVisibles.filter(item => item.estado === estado).length
                      + sanitariasVisibles.filter(item => item.estado === estado).length
                    return total > 0 && <li key={estado}><strong>{total}</strong> {etiqueta.toLocaleLowerCase('es-PE')}</li>
                  })}
                </ul>}
                {pendientesBloqueados > 0 && <p role="status">{pendientesBloqueados} pendientes protegidos u ocultos. Desbloquea la cola con tu código o frase local.</p>}
                <p>Desactivar el envío automático pausa nuevos envíos. Una solicitud que ya salió puede haber sido aplicada.</p>
              </div>
              <label className="automatic-sync-toggle">
                <input type="checkbox" checked={sincronizacionAutomaticaActiva}
                  disabled={!sincronizacionAutomaticaActiva && (!puedeRegistrar || !offlinePreparado)}
                  onChange={event => cambiarSincronizacionAutomatica(event.target.checked)} />
                Sincronización automática al recuperar conexión
              </label>
              <p className={`automatic-sync-state state-${estadoSincronizacionAutomatica.tipo.toLowerCase()}`}
                role="status">
                {!puedeRegistrar ? 'No disponible para el rol lector.'
                  : !offlinePreparado ? 'Prepara las fichas o desbloquea la cola privada para activar el envío automático.'
                  : textoEstadoAutomatico(estadoSincronizacionAutomatica)}
              </p>
            </section>
            {totalPendientesVisibles > 0 && (
              <section className="local-pending" aria-labelledby="local-pending-title" hidden={!enGanado}>
                <div className="local-pending-heading">
                  <div>
                    <h4 id="local-pending-title">Pendientes en este dispositivo</h4>
                    <span>{totalPendientesVisibles}</span>
                  </div>
                  {puedeRegistrar && (
                    <button className="button button-primary sync-pending-button" type="button"
                      onClick={() => void sincronizarPendientes()}
                      disabled={sincronizando || sincronizandoAutomaticamente
                        || navegadorSinConexion || totalRecuperablesVisibles === 0}
                      aria-describedby="local-pending-help">
                      {sincronizando ? 'Sincronizando…'
                        : totalRecuperablesVisibles > 0
                          ? 'Sincronizar pendientes'
                          : 'Sin operaciones recuperables'}
                    </button>
                  )}
                </div>
                <p id="local-pending-help">Los datos e identificadores originales permanecen en este dispositivo. {totalRecuperablesVisibles} {totalRecuperablesVisibles === 1 ? 'operación recuperable puede' : 'operaciones recuperables pueden'} reenviarse con el botón o mediante sincronización automática.</p>
                {descarte && puedeRegistrar && <section className="form-notice" aria-label="Confirmación de descarte local">
                  <p>¿Retirar este registro de la cola activa? Se conserva el original local. Esta acción no revierte un envío que el servidor pueda haber aplicado.</p>
                  <div className="gc-copia-acciones">
                    <button type="button" className="button button-primary" onClick={() => void confirmarDescarte()}>Confirmar descarte local</button>
                    <button type="button" className="button button-outline" onClick={() => setDescarte(undefined)}>Conservar pendiente</button>
                  </div>
                </section>}
                <div className="local-pending-list">
                  {pendientesVisibles.map(operacion => (
                    <article className="local-pending-item" key={operacion.operationId}>
                      <span>
                        <strong>{operacion.payload.nombre
                          || operacion.payload.areteFrente
                          || (operacion.payload.sexo === 'HEMBRA' ? 'Hembra sin nombre' : 'Macho sin nombre')}</strong>
                        <small>{operacion.payload.sexo === 'HEMBRA' ? 'Hembra' : 'Macho'}</small>
                        <small className="local-pending-reason">{detalleEstadoPendiente(operacion)}</small>
                        {operacion.estado === 'CONFLICTO' && <button type="button" className="button button-outline"
                          disabled={navegadorSinConexion || modoSinConexion}
                          onClick={async () => {
                            setRevisionConflicto({ id: operacion.operationId, descripcion: 'Consultando registro remoto…' })
                            try {
                              const remoto = await consultarAnimal(ganaderia.id, operacion.animalId, sesion.accessToken)
                              setRevisionConflicto(actual => actual?.id === operacion.operationId
                                ? { ...actual, descripcion: `Ficha remota: ${tituloAnimal(remoto)} · versión ${remoto.version}.` } : actual)
                            } catch (error) {
                              const problema = fallo(error)
                              if (ambitoActual.current.usuarioId === sesion.usuarioId && ambitoActual.current.ganaderiaId === ganaderia.id
                                && (problema.tipo === 'permiso' || problema.tipo === 'sesion')) aplicarFallo(problema)
                              setRevisionConflicto(actual => actual?.id === operacion.operationId
                                ? { ...actual, descripcion: 'No fue posible confirmar la ficha remota.' } : actual)
                            }
                          }}>Consultar ficha del conflicto</button>}
                        {(operacion.estado === 'CONFLICTO' || operacion.estado === 'ERROR_REINTENTABLE') && offlinePreparado
                          && <button type="button" className="button button-outline" disabled={navegadorSinConexion || modoSinConexion}
                            onClick={async () => {
                              const ambito = ambitoActual.current
                              try {
                                const recibo = await consultarReciboAnimal(ganaderia.id, operacion.payload, sesion.accessToken)
                                if (ambitoActual.current.usuarioId !== ambito.usuarioId || ambitoActual.current.ganaderiaId !== ambito.ganaderiaId) return
                                if (!recibo) {
                                  setMensaje('El servidor no tiene un recibo exacto para esta operación. El original se conserva.')
                                  return
                                }
                                await confirmarReciboAnimalLocal(ambito, recibo)
                                if (ambitoActual.current.usuarioId !== ambito.usuarioId || ambitoActual.current.ganaderiaId !== ambito.ganaderiaId) return
                                setMensaje('El servidor confirmó el recibo exacto. La operación quedó conciliada.')
                                await cargarPendientesLocales()
                              } catch (error) {
                                if (ambitoActual.current.usuarioId !== ambito.usuarioId || ambitoActual.current.ganaderiaId !== ambito.ganaderiaId) return
                                aplicarFallo(fallo(error))
                                setMensaje('No fue posible conciliar. El sobre original se conserva.')
                              }
                            }}>Comprobar recibo exacto</button>}
                        {revisionConflicto?.id === operacion.operationId && !(navegadorSinConexion || modoSinConexion)
                          && <span role="status">{revisionConflicto.descripcion} El pendiente se conserva bloqueado. Una ficha remota por sí sola no confirma esta operación.</span>}
                      </span>
                      <footer>
                        {puedeRegistrar && (operacion.estado === 'CONFLICTO'
                          || (operacion.estado === 'RECHAZADO' && operacion.ultimoError === 'VALIDACION'))
                          && <button type="button" className="button button-outline"
                            onClick={() => setDescarte({ operationId: operacion.operationId, tipo: 'animal' })}>Descartar copia local</button>}
                        <b>{etiquetasEstadoPendiente[operacion.estado]}</b>
                        <small>{operacion.intentos} {operacion.intentos === 1 ? 'intento' : 'intentos'}</small>
                      </footer>
                    </article>
                  ))}
                  {sanitariasVisibles.map(operacion => (
                    <article className="local-pending-item" key={operacion.operationId}>
                      <span>
                        <strong>{tituloPendienteSanitario(operacion)}</strong>
                        <small>{operacion.clase === 'PESAJE' ? 'Medición provisional' : 'Registro sanitario · ficha del animal'}</small>
                        {(operacion.estado === 'CONFLICTO' || operacion.estado === 'ERROR_REINTENTABLE')
                          && offlinePreparado && <button type="button" className="button button-outline"
                            disabled={navegadorSinConexion || modoSinConexion}
                            onClick={async () => {
                              try {
                                const recibo = await consultarReciboEventoLocal(operacion, sesion.accessToken)
                                if (ambitoActual.current.usuarioId !== operacion.usuarioId
                                  || ambitoActual.current.ganaderiaId !== operacion.ganaderiaId) return
                                if (!recibo) {
                                  setMensaje('No existe un recibo exacto para esta operación. El original se conserva.')
                                  return
                                }
                                await confirmarReciboEventoLocal(ambitoLocal, recibo)
                                setMensaje('Operación conciliada con el recibo exacto del servidor.')
                                await cargarPendientesLocales()
                              } catch (error) {
                                aplicarFallo(fallo(error))
                                setMensaje('No fue posible comprobar el recibo exacto. El original se conserva.')
                              }
                            }}>Comprobar recibo exacto</button>}
                        <small className="local-pending-reason">{detalleEstadoPendiente(operacion)}</small>
                      </span>
                      <footer>
                        {puedeRegistrar && (operacion.estado === 'CONFLICTO'
                          || (operacion.estado === 'RECHAZADO' && operacion.ultimoError === 'VALIDACION'))
                          && <button type="button" className="button button-outline"
                            onClick={() => setDescarte({ operationId: operacion.operationId, tipo: 'sanidad' })}>Descartar copia local</button>}
                        <b>{etiquetasEstadoPendiente[operacion.estado]}</b>
                        <small>{operacion.intentos} {operacion.intentos === 1 ? 'intento' : 'intentos'}</small>
                      </footer>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </div>

        </div>
      )}

      {!navegadorSinConexion && !modoSinConexion && (cargandoFicha || ficha) && (
        <div className="animal-detail" id="ficha-animal-activa" hidden={enGanado ? Boolean(alta && puedeRegistrar) : !seccionFicha}>
          {cargandoFicha ? <p role="status">Consultando ficha…</p> : ficha && (
            <>
              <div className="animal-detail-heading">
                <MiniaturaFicha grande acceso={{ ganaderiaId: ganaderia.id, animalId: ficha.animalId, token: sesion.accessToken }} id={rolEnLinea ? fotoActual : undefined}
                  consultando={Boolean(usarRutaPrivada && rolEnLinea && estadoFoto === 'cargando')} errorConsulta={estadoFoto === 'error'}/>
                <div className="gc-titulo-ficha"><p className="eyebrow">Ficha individual</p>
                  <h4 tabIndex={-1} ref={encabezadoFicha}>{tituloAnimal(ficha)}</h4>
                  <p>{descripcionAnimal(ficha)}</p>
                  <p>{ficha.sexo === 'HEMBRA' ? 'Hembra' : 'Macho'}{ficha.fechaNacimiento && ' · ' + edadAnimal(ficha.fechaNacimiento) + (ficha.nacimientoEstimado ? ' aprox.' : '')}</p>
                  <span className="gc-estado-animal" data-vendido={ficha.estado === 'VENDIDO'}>{ficha.estado === 'VENDIDO' ? 'Vendido' : 'Activo'}</span>
                  {ultimoPeso && rolEnLinea && <p>Último peso <strong>{new Intl.NumberFormat('es-PE').format(ultimoPeso.kilos)} kg</strong> · <time dateTime={ultimoPeso.fecha}>{fechaVisible(ultimoPeso.fecha)}</time></p>}
                </div>
                <div className="ficha-acciones">
                  <button className="button button-outline" type="button" onClick={volverListado}>Volver al listado</button>
                  {usarRutaPrivada && rolEnLinea && <button className="button button-outline" type="button" onClick={() => setDialogo('qr')}>Etiqueta QR</button>}
                  {usarRutaPrivada && rolEnLinea && puedeRegistrar && <button className="button button-primary" type="button" onClick={() => setDialogo('edicion')}>Editar ficha</button>}
                  {usarRutaPrivada && !rolEnLinea && <small>La edición, el QR y las fotos privadas requieren conexión.</small>}
                </div>
              </div>
              <FichaAnimalTabs key={ficha.animalId} sugerida={seccionFicha ?? 'general'} alSeleccionar={setSeccionActiva} contenido={{
                general: <>
                  {usarRutaPrivada && rolEnLinea && <ResumenAvanzado activa={seccionActiva === 'general'} key={ficha.animalId + ':' + ficha.version} acceso={{ ganaderiaId: ganaderia.id,
                    animalId: ficha.animalId, token: sesion.accessToken }} onError={alFallarFicha} />}
                  <section className="gc-ficha-grupo"><h5>Datos del animal</h5><dl>
                    <div><dt>Sexo</dt><dd>{ficha.sexo === 'HEMBRA' ? 'Hembra' : 'Macho'}</dd></div>
                    <div><dt>Categoría</dt><dd>{ficha.categoria ? etiquetasCategoria[ficha.categoria] : 'No indicada'}</dd></div>
                    <div><dt>Raza</dt><dd>{ficha.raza || 'No indicada'}</dd></div>
                    <div><dt>Nacimiento</dt><dd>{ficha.fechaNacimiento ? <time dateTime={ficha.fechaNacimiento}>{fechaVisible(ficha.fechaNacimiento)}</time> : 'No indicado'}{ficha.nacimientoEstimado ? ' (aproximado)' : ''}</dd></div>
                    <div><dt>Estado</dt><dd>{ficha.estado === 'VENDIDO' ? 'Vendido' : 'Activo'}</dd></div>
                  </dl></section>
                  <section className="gc-ficha-grupo"><h5>Identificación</h5><dl>
                    <div><dt>Arete frontal</dt><dd>{ficha.areteFrente || 'No indicado'}</dd></div>
                    <div><dt>Arete reverso</dt><dd>{ficha.areteReverso || 'No indicado'}</dd></div>
                    <div><dt>Lana o cinta</dt><dd>{ficha.coloresIdentificacionTextil || 'No indicada'}</dd></div>
                    <div><dt>Ubicación textil</dt><dd>{ficha.ubicacionIdentificacionTextil
                      ? ficha.ubicacionIdentificacionTextil === 'IZQUIERDA' ? 'Oreja izquierda'
                        : ficha.ubicacionIdentificacionTextil === 'DERECHA' ? 'Oreja derecha'
                          : 'Ambas orejas'
                      : 'No indicada'}</dd></div>
                  </dl></section>
                  {ficha.observaciones && <p className="animal-observations"><strong>Observaciones</strong>{ficha.observaciones}</p>}
                </>,
                sanidad: <div className="ficha-temas">
                  <VacunacionesPanel key={`${ganaderia.id}-${ficha.animalId}`} ganaderiaId={ganaderia.id}
                    usuarioId={sesion.usuarioId} animalId={ficha.animalId}
                    accessToken={sesion.accessToken} puedeEscribir={puedeRegistrar}
                    revisionLocal={revisionSanidadLocal}
                    onPendientesLocalesChange={() => void cargarPendientesLocales()}
                    onSesionInvalida={onSesionInvalida} />
                  <HistorialSanitarioPanel ganaderiaId={ganaderia.id} animalId={ficha.animalId}
                    usuarioId={sesion.usuarioId} accessToken={sesion.accessToken} puedeEscribir={puedeRegistrar}
                    revisionLocal={revisionSanidadLocal}
                    onPendientesLocalesChange={() => void cargarPendientesLocales()}
                    onSesionInvalida={onSesionInvalida} />
                </div>,
                reproduccion: <div className="ficha-temas">
                  <ReproduccionPanel ganaderiaId={ganaderia.id} animal={ficha}
                    animales={candidatos} accessToken={sesion.accessToken}
                    puedeEscribir={puedeRegistrar} onSesionInvalida={onSesionInvalida} />
                  <PartosPanel ganaderiaId={ganaderia.id} madre={ficha}
                    animales={candidatos} accessToken={sesion.accessToken}
                    puedeEscribir={puedeRegistrar} onSesionInvalida={onSesionInvalida} />
                </div>,
                peso: <>
                  <PesosPanel key={ficha.animalId} ganaderiaId={ganaderia.id} animalId={ficha.animalId}
                    token={sesion.accessToken} puedeEscribir={puedeRegistrar} onSesionInvalida={onSesionInvalida} />
                </>,
                fotos: usarRutaPrivada ? <GaleriaFicha acceso={{ ganaderiaId: ganaderia.id, animalId: ficha.animalId, token: sesion.accessToken }}
                  conectado={Boolean(rolEnLinea)} puedeEditar={puedeRegistrar} onError={alFallarFicha}
                  alCambiar={id => {
                    setFotoActual(id)
                    setEstadoFoto('lista')
                    setAnimales(actuales => actuales.map(a => a.animalId === ficha.animalId ? { ...a, fotoPrincipalId: id } : a))
                  }} /> : undefined,
                anuncios: puedeAdministrarAnuncios ? <div className="ficha-temas">
                  <AnunciosPanel key={`anuncios-${ficha.animalId}-${ficha.estado}`} ganaderiaId={ganaderia.id}
                      animalId={ficha.animalId} token={sesion.accessToken} vendido={ficha.estado === 'VENDIDO'}
                      onSesionInvalida={onSesionInvalida} />
                  {ficha.estado === 'ACTIVO' &&
                    <VentaAnimal key={`venta-${ficha.animalId}`} ganaderiaId={ganaderia.id} animalId={ficha.animalId}
                      token={sesion.accessToken} onSesionInvalida={onSesionInvalida} onVenta={() => {
                        setFicha(actual => actual?.animalId === ficha.animalId ? { ...actual, estado:'VENDIDO' } : actual)
                        void cargarPrimeraPagina().catch(() => undefined)
                      }} />}
                </div> : undefined,
                genealogia: <>
                  <GenealogiaPanel ganaderiaId={ganaderia.id} animal={ficha}
                    animales={candidatos} accessToken={sesion.accessToken}
                    puedeEscribir={puedeRegistrar} onSesionInvalida={onSesionInvalida} />
                </>,
              }} />
              {dialogo === 'edicion' && <EdicionFicha animal={ficha} acceso={{ ganaderiaId: ganaderia.id, animalId: ficha.animalId, token: sesion.accessToken }}
                conectado={Boolean(rolEnLinea)} cerrar={() => setDialogo(undefined)} onError={alFallarFicha}
                confirmado={(actual, aviso) => {
                  setFicha(actual); setDialogo(undefined); setMensaje(aviso ?? null)
                  void cargarPrimeraPagina().catch(e => alFallarFicha(e))
                }} />}
              {dialogo === 'qr' && rolEnLinea && <EtiquetaQr animal={ficha} acceso={{ ganaderiaId: ganaderia.id, animalId: ficha.animalId, token: sesion.accessToken }}
                cerrar={() => setDialogo(undefined)} onError={alFallarFicha} />}
            </>
          )}
        </div>
      )}
      {acceso && puedeRegistrar && <div className="animal-entry" hidden={!enGanado || !alta}>
        <button className="button button-outline animal-entry-back" type="button" onClick={cerrarAlta}>Volver {ficha ? 'a la ficha' : 'al listado'}</button>
        <div hidden={alta !== 'individual'}>
          <form id="registro-animal" className="animal-form" tabIndex={-1} onSubmit={registrar} noValidate aria-busy={enviando}>
            <div className="animal-form-heading">
              <h4>Registrar un animal</h4>
              <p>Solo el sexo es obligatorio. Completa los demás datos si los conoces.</p>
            </div>
            {offlinePreparado ? (
              <div className="offline-preparation offline-preparation-ready" role="status">
                <strong>Trabajo sin conexión preparado</strong>
                <p>Este usuario y ganadería pueden crear pendientes locales durante la vigencia autorizada.</p>
                <span className={navegadorSinConexion ? 'network-state offline' : 'network-state online'}>
                  {navegadorSinConexion
                    ? 'El navegador informa: sin conexión'
                    : 'El navegador informa: con conexión'}
                </span>
              </div>
            ) : (
              <div className="offline-preparation">
                <p>Opcional: habilita registros locales solo si este es un dispositivo de confianza.</p>
                <button className="button button-outline" type="button"
                  onClick={() => void prepararOffline()} disabled={enviando}>
                  Preparar trabajo sin conexión
                </button>
              </div>
            )}
            <div className="form-field">
              <label htmlFor="animal-sexo">Sexo *</label>
              <select id="animal-sexo" value={formulario.sexo}
                onChange={event => cambiarSexo(event.target.value as '' | SexoAnimal)}
                disabled={camposBloqueados} aria-invalid={Boolean(errores.sexo)}
                aria-describedby={errores.sexo ? 'animal-error-sexo' : undefined}>
                <option value="">Selecciona una opción</option>
                <option value="HEMBRA">Hembra</option>
                <option value="MACHO">Macho</option>
              </select>
              {errores.sexo && <span className="field-error" id="animal-error-sexo">{errores.sexo}</span>}
            </div>
            <div className="animal-fields-grid">
              <CampoTexto id="animal-nombre" etiqueta="Nombre" valor={formulario.nombre}
                maximo={100} error={errores.nombre} disabled={camposBloqueados}
                onChange={valor => cambiar('nombre', valor)} />
              <CampoTexto id="animal-raza" etiqueta="Raza" valor={formulario.raza}
                maximo={100} error={errores.raza} disabled={camposBloqueados}
                onChange={valor => cambiar('raza', valor)} />
              <CampoTexto id="animal-arete-frente" etiqueta="Arete frontal" valor={formulario.areteFrente}
                maximo={100} error={errores.areteFrente} disabled={camposBloqueados}
                onChange={valor => cambiar('areteFrente', valor)} />
              <CampoTexto id="animal-arete-reverso" etiqueta="Arete reverso" valor={formulario.areteReverso}
                maximo={100} error={errores.areteReverso} disabled={camposBloqueados}
                onChange={valor => cambiar('areteReverso', valor)} />
            </div>
            <fieldset className="textile-identification">
              <legend>Lana o cinta en las orejas</legend>
              <p>Opcional. Si la usas, indica sus colores y ubicación.</p>
              <div className="animal-fields-grid">
                <CampoTexto id="animal-colores-textil" etiqueta="Colores de la lana o cinta"
                  valor={formulario.coloresIdentificacionTextil} maximo={100}
                  error={errores.coloresIdentificacionTextil} disabled={camposBloqueados}
                  onChange={valor => cambiar('coloresIdentificacionTextil', valor)} />
                <div className="form-field">
                  <label htmlFor="animal-ubicacion-textil">Ubicación</label>
                  <select id="animal-ubicacion-textil"
                    value={formulario.ubicacionIdentificacionTextil}
                    onChange={event => cambiar('ubicacionIdentificacionTextil',
                      event.target.value as '' | UbicacionIdentificacionTextil)}
                    disabled={camposBloqueados}
                    aria-invalid={Boolean(errores.ubicacionIdentificacionTextil)}
                    aria-describedby={errores.ubicacionIdentificacionTextil
                      ? 'animal-error-ubicacion-textil' : undefined}>
                    <option value="">Sin ubicación</option>
                    <option value="IZQUIERDA">Oreja izquierda</option>
                    <option value="DERECHA">Oreja derecha</option>
                    <option value="AMBAS">Ambas orejas</option>
                  </select>
                  {errores.ubicacionIdentificacionTextil && (
                    <span className="field-error" id="animal-error-ubicacion-textil">
                      {errores.ubicacionIdentificacionTextil}
                    </span>
                  )}
                </div>
              </div>
            </fieldset>
            <div className="animal-fields-grid">
              <div className="form-field">
                <label htmlFor="animal-fecha">Fecha de nacimiento</label>
                <input id="animal-fecha" type="date" value={formulario.fechaNacimiento}
                  max={fechaHoyLima()} disabled={camposBloqueados}
                  onChange={event => cambiar('fechaNacimiento', event.target.value)}
                  aria-invalid={Boolean(errores.fechaNacimiento)}
                  aria-describedby={errores.fechaNacimiento ? 'animal-error-fecha' : undefined} />
                {errores.fechaNacimiento
                  && <span className="field-error" id="animal-error-fecha">{errores.fechaNacimiento}</span>}
              </div>
              <div className="form-field">
                <label htmlFor="animal-categoria">Categoría</label>
                <select id="animal-categoria" value={formulario.categoria}
                  onChange={event => cambiar('categoria', event.target.value as '' | CategoriaAnimal)}
                  disabled={camposBloqueados || !formulario.sexo}
                  aria-invalid={Boolean(errores.categoria)}>
                  <option value="">Sin categoría</option>
                  {formulario.sexo && categoriasPorSexo[formulario.sexo].map(categoria => (
                    <option value={categoria} key={categoria}>{etiquetasCategoria[categoria]}</option>
                  ))}
                </select>
                {!formulario.sexo && <span className="field-help">Selecciona primero el sexo.</span>}
              </div>
            </div>
            {formulario.fechaNacimiento && (
              <label className="checkbox-field">
                <input type="checkbox" checked={formulario.nacimientoEstimado}
                  onChange={event => cambiar('nacimientoEstimado', event.target.checked)}
                  disabled={camposBloqueados} />
                La fecha de nacimiento es aproximada
              </label>
            )}
            <div className="form-field">
              <label htmlFor="animal-observaciones">Observaciones</label>
              <textarea id="animal-observaciones" value={formulario.observaciones}
                rows={3} disabled={camposBloqueados}
                onChange={event => cambiar('observaciones', event.target.value)}
                aria-invalid={Boolean(errores.observaciones)}
                aria-describedby={errores.observaciones
                  ? 'animal-observaciones-error animal-observaciones-contador'
                  : 'animal-observaciones-contador'} />
              <span className="field-help" id="animal-observaciones-contador">
                {Array.from(formulario.observaciones).length}/2000 caracteres
              </span>
              {errores.observaciones
                && <span className="field-error" id="animal-observaciones-error">{errores.observaciones}</span>}
            </div>
            {pendienteIncierto && (
              <p className="retry-note">No se generarán identificadores nuevos: este botón reenvía la misma operación.</p>
            )}
            <button className="button button-primary submit-button" type="submit" disabled={enviando}>
              {enviando ? 'Registrando…' : pendienteIncierto ? 'Reintentar mismo registro' : 'Registrar animal'}
            </button>
          </form>
        </div>
      <div hidden={alta !== 'lote'}><AltaMasivaPanel ganaderiaId={ganaderia.id} token={sesion.accessToken}
        conectado={!navegadorSinConexion} inicial={formularioInicial} validar={validarFormulario}
        preparar={crearSolicitud} categorias={etiquetasCategoria} onSesionInvalida={onSesionInvalida}
        alConfirmar={() => { void cargarPrimeraPagina().catch(() => undefined) }} /></div>
      </div>}
      {enGanado && acceso && !puedeRegistrar && <div className="reader-note">
        <strong>Acceso de lectura</strong><p>Puedes consultar las fichas, pero este rol no permite registrar animales.</p>
      </div>}
      </div>
      {acceso && (enCalendario || calendarioVisitado) && <div hidden={!enCalendario}>
        <AgendaSanitariaPanel ganaderiaId={ganaderia.id} animales={animales}
        accessToken={sesion.accessToken} puedeEscribir={puedeRegistrar}
        animalInicialId={accion?.actividadId || accion?.formulario === 'formulario-agenda' ? undefined : ficha?.animalId}
        actividadObjetivo={enCalendario ? accion?.actividadId : undefined} onSesionInvalida={onSesionInvalida}
        cargarMasAnimales={cursor ? () => void cargarMas() : undefined} cargandoAnimales={cargandoMas}
        onAbrirAnimal={id => { window.location.hash = rutaFicha(id) }}
        onAtencionesConfirmadas={() => setRevisionSanidadLocal(n => n + 1)} /></div>}
    </section>
  )
}

type CampoTextoProps = {
  id: string
  etiqueta: string
  valor: string
  maximo: number
  error?: string
  disabled: boolean
  onChange: (valor: string) => void
}

function CampoTexto({ id, etiqueta, valor, maximo, error, disabled, onChange }: CampoTextoProps) {
  const ayudaId = `${id}-contador`
  return (
    <div className="form-field">
      <label htmlFor={id}>{etiqueta}</label>
      <input id={id} value={valor} disabled={disabled}
        onChange={event => onChange(event.target.value)} aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error ${ayudaId}` : ayudaId} />
      <span className="field-help" id={ayudaId}>{Array.from(valor).length}/{maximo} caracteres</span>
      {error && <span className="field-error" id={`${id}-error`}>{error}</span>}
    </div>
  )
}
