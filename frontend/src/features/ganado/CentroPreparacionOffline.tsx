import { useEffect, useRef, useState, type FormEvent } from 'react'
import { consultarAccesoGanaderia, ErrorGanaderia } from '../ganaderias/ganaderiasApi'
import { listarAnimales, ErrorAnimal, type FiltrosAnimales, type PaginaAnimales } from './animalesApi'
import { ServicioAutorizacionOffline } from '../../offline/autorizacionOffline'
import { bovedaFichas, fraseOfflineValida, tituloFichaPreparada, type PerfilFichas } from '../../offline/bovedaFichasOffline'
import { custodiaCola } from '../../offline/custodiaColaOffline'
import { useProteccionActualizacionPwa } from '../../pwa/pwaActividad'
import { DesbloqueoOffline, errorCopiaOffline, fechaCopiaOffline } from './DesbloqueoOffline'

const autorizacion = new ServicioAutorizacionOffline()
type Props = { usuarioId: string; ganaderiaId: string; ganaderiaNombre: string; accessToken: string; sinConexion: boolean;
  filtros?: FiltrosAnimales; onSesionInvalida: () => void; onAccesoPerdido: () => void }

export function CentroPreparacionOffline(p: Props) {
  const [consiente, setConsiente] = useState(false)
  const [perfil, setPerfil] = useState<PerfilFichas>()
  const [pagina, setPagina] = useState<PaginaAnimales>()
  const [seleccion, setSeleccion] = useState<string[]>([])
  const [frase, setFrase] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [anterior, setAnterior] = useState('')
  const [cambiar, setCambiar] = useState(false)
  const [abrirCola, setAbrirCola] = useState(false)
  const [cola, setCola] = useState({ pendientes: 0, antiguos: 0 })
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [estado, setEstado] = useState('')
  const activo = useRef(false)
  const enCurso = useRef(false)
  const ambito = p.usuarioId + ':' + p.ganaderiaId
  useProteccionActualizacionPwa('preparar-fichas:' + ambito, 'FORMULARIO', !p.sinConexion
    && Boolean(ocupado || frase || anterior || confirmacion || seleccion.length && pagina))

  useEffect(() => {
    activo.current = true
    let vigente = true
    void bovedaFichas.perfiles().then(datos => {
      if (vigente) setPerfil(datos.find(s => s.clave === ambito))
    }).catch(() => { if (vigente) setError('No se pudo consultar el almacenamiento local.') })
    void custodiaCola.estado(p).then(datos => { if (vigente) setCola(datos) }).catch(() => undefined)
    return () => { activo.current = false; vigente = false; custodiaCola.bloquear(p) }
  }, [ambito])

  function informar(fallo: unknown) {
    if ((fallo instanceof ErrorAnimal || fallo instanceof ErrorGanaderia) && fallo.tipo === 'sesion') {
      p.onSesionInvalida()
    } else if ((fallo instanceof ErrorAnimal && fallo.tipo === 'permiso')
      || (fallo instanceof ErrorGanaderia && fallo.tipo === 'seguridad')) {
      p.onAccesoPerdido()
    } else setError(fallo instanceof ErrorGanaderia || fallo instanceof ErrorAnimal
      ? 'No se pudo comprobar el acceso ni obtener las fichas. Comprueba tu conexión.' : errorCopiaOffline(fallo))
  }

  async function operar(accion: () => Promise<void>) {
    if (enCurso.current || p.sinConexion) return
    enCurso.current = true
    setOcupado(true)
    setError('')
    setEstado('')
    try {
      await accion()
    } catch (fallo) {
      if (activo.current) informar(fallo)
    } finally {
      enCurso.current = false
      if (activo.current) setOcupado(false)
    }
  }

  async function cargar() {
    if (navigator.serviceWorker?.controller?.state !== 'activated') {
      setError('Abre la PWA con conexión y vuelve a cargar antes de preparar las fichas.')
      return
    }
    await operar(async () => {
      const datos = await listarAnimales(p.ganaderiaId, p.accessToken, undefined, p.filtros)
      if (!activo.current) return
      setPagina(datos)
      setSeleccion([])
      if (!datos.items.length) setEstado('No se encontraron fichas con estos filtros.')
    })
  }

  function limpiarFrases() {
    setFrase('')
    setAnterior('')
    setConfirmacion('')
  }

  async function preparar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!consiente || !pagina || !seleccion.length) return
    if (!fraseOfflineValida(frase) || frase !== confirmacion) {
      setError(frase !== confirmacion ? 'Las frases no coinciden.' : 'Usa entre 24 y 256 caracteres y al menos cinco palabras elegidas al azar.')
      return
    }
    limpiarFrases()
    await operar(async () => {
      const acceso = await consultarAccesoGanaderia(p.ganaderiaId, p.accessToken)
      if (!activo.current) return
      if (acceso.ganaderiaId !== p.ganaderiaId) throw new ErrorGanaderia('seguridad')
      const permiso = await autorizacion.registrarAccesoConfirmado(p.usuarioId, acceso)
      if (!activo.current || !permiso.contexto) return
      const resultado = await bovedaFichas.preparar(permiso.contexto, p.ganaderiaNombre, pagina.consultadoEn,
        pagina.items.filter(a => seleccion.includes(a.animalId)), frase)
      if (!activo.current) { custodiaCola.bloquear(p); return }
      setPerfil(resultado.perfil)
      setCola(await custodiaCola.estado(p))
      setPagina(undefined)
      setConsiente(false)
      setEstado(`Copia privada preparada. ${resultado.copia.fichas.length} fichas guardadas · ${Math.ceil(resultado.copia.bytes / 1024)} KiB de contenido.`)
    })
  }

  async function cambiarFrase(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (frase !== confirmacion) {
      setError('Las frases no coinciden.')
      return
    }
    limpiarFrases()
    await operar(async () => {
      await bovedaFichas.cambiarFrase(ambito, anterior, frase)
      if (!activo.current) { custodiaCola.bloquear(p); return }
      setCambiar(false)
      setEstado('Frase local actualizada.')
    })
  }

  async function desbloquearCola(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    limpiarFrases()
    await operar(async () => {
      await bovedaFichas.desbloquear(ambito, frase)
      if (!activo.current) { custodiaCola.bloquear(p); return }
      setAbrirCola(false)
      setCola(await custodiaCola.estado(p))
      setEstado('Cola privada abierta en esta pestaña.')
    })
  }

  if (p.sinConexion) return <DesbloqueoOffline ambito={ambito} />

  return <section id="preparar-copia-offline" className="offline-preparation gc-copia-offline" aria-label="Preparar consulta sin conexión">
    <h4>Preparar consulta sin conexión</h4>
    <p>Selecciona hasta 30 fichas básicas de la primera página del listado. La copia se guarda cifrada en este perfil. Instalar la PWA es un paso independiente.</p>
    {perfil && <p>Última preparación: {fechaCopiaOffline.format(new Date(perfil.creadaEn))}
      {' · '}{Date.parse(perfil.venceEn) > Date.now()
        ? 'Acceso local hasta ' + fechaCopiaOffline.format(new Date(perfil.venceEn)) : 'Autorización vencida'}.</p>}
    {cola.antiguos > 0 && <p role="status">{cola.antiguos} operaciones de este ámbito requieren migración protegida. Sus originales se conservan.</p>}
    {estado && <p role="status">{estado}</p>}
    {error && <p role="alert">{error}</p>}
    {!pagina && !cambiar && !abrirCola && <div className="gc-copia-acciones">
      <button type="button" className="button button-outline" disabled={ocupado}
        onClick={() => void cargar()}>{ocupado ? 'Cargando fichas…' : perfil ? 'Volver a preparar fichas' : 'Seleccionar fichas'}</button>
      {perfil && Date.parse(perfil.venceEn) > Date.now() && <button type="button" className="button button-outline"
        disabled={ocupado} onClick={() => { setCambiar(true); setError(''); setEstado('') }}>Cambiar frase local</button>}
      {perfil && Date.parse(perfil.venceEn) > Date.now() && <button type="button" className="button button-outline"
        disabled={ocupado} onClick={() => { setAbrirCola(true); setError(''); setEstado('') }}>Desbloquear cola privada</button>}
    </div>}
    {pagina && <form onSubmit={preparar}>
      <fieldset disabled={ocupado}><legend>Fichas disponibles ({seleccion.length} seleccionadas)</legend>
        {pagina.items.slice(0, 30).map(item => <label className="gc-copia-opcion" key={item.animalId}>
          <input type="checkbox" checked={seleccion.includes(item.animalId)} onChange={e => setSeleccion(e.target.checked
            ? [...seleccion, item.animalId] : seleccion.filter(id => id !== item.animalId))} />
          {tituloFichaPreparada(item)}</label>)}
      </fieldset>
      <label className="gc-copia-opcion"><input type="checkbox" checked={consiente} onChange={e => setConsiente(e.target.checked)}/>
        Este es un dispositivo de confianza y autorizo guardar las fichas seleccionadas.</label>
      {perfil && <p>La selección sustituirá la copia anterior. Si olvidaste la frase, el servidor no puede leer esa copia. Tus operaciones pendientes se conservan.</p>}
      <label className="form-field">Frase de acceso local
        <input type="password" autoComplete="off" aria-describedby="gc-ayuda-frase-offline" value={frase}
          maxLength={512} onChange={e => setFrase(e.target.value)} required disabled={ocupado} /></label>
      <p id="gc-ayuda-frase-offline">Usa al menos cinco palabras elegidas al azar y 24 caracteres. No reutilices la contraseña de tu cuenta.</p>
      <label className="form-field">Confirmar frase de acceso local
        <input type="password" autoComplete="off" value={confirmacion} maxLength={512}
          onChange={e => setConfirmacion(e.target.value)} required disabled={ocupado} /></label>
      <div className="gc-copia-acciones">
        <button type="submit" className="button button-primary" disabled={!consiente || !seleccion.length || ocupado}>
          {ocupado ? 'Cifrando…' : 'Guardar fichas sin conexión'}</button>
        <button type="button" className="button button-outline" disabled={ocupado}
          onClick={() => { setPagina(undefined); setConsiente(false); limpiarFrases(); setError('') }}>Cancelar</button>
      </div>
    </form>}
    {abrirCola && <form onSubmit={desbloquearCola}>
      <label className="form-field">Frase para la cola privada<input type="password" autoComplete="off" value={frase}
        maxLength={512} onChange={e => setFrase(e.target.value)} required disabled={ocupado}/></label>
      <div className="gc-copia-acciones">
        <button type="submit" className="button button-primary" disabled={ocupado || !frase}>Abrir cola privada</button>
        <button type="button" className="button button-outline" disabled={ocupado}
          onClick={() => { limpiarFrases(); setAbrirCola(false); setError('') }}>Cancelar</button>
      </div>
    </form>}
    {cambiar && <form onSubmit={cambiarFrase}>
      <label className="form-field">Frase anterior<input type="password" autoComplete="off" value={anterior}
        maxLength={512} onChange={e => setAnterior(e.target.value)} required disabled={ocupado}/></label>
      <label className="form-field">Nueva frase local<input type="password" autoComplete="off" value={frase}
        maxLength={512} onChange={e => setFrase(e.target.value)} required disabled={ocupado}/></label>
      <label className="form-field">Confirmar nueva frase<input type="password" autoComplete="off" value={confirmacion}
        maxLength={512} onChange={e => setConfirmacion(e.target.value)} required disabled={ocupado}/></label>
      <div className="gc-copia-acciones">
        <button type="submit" className="button button-primary" disabled={ocupado}>Actualizar frase</button>
        <button type="button" className="button button-outline" disabled={ocupado}
          onClick={() => { limpiarFrases(); setCambiar(false); setError('') }}>Cancelar</button>
      </div>
    </form>}
  </section>
}
