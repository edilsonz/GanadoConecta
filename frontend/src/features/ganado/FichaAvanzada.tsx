import { fechaVisible } from '../../shared/fechaVisible'
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useProteccionActualizacionPwa } from '../../pwa/pwaActividad'
import { Icono } from '../../shared/ui/Icono'
import { ErrorAnimal, consultarAnimal, type Animal } from './animalesApi'
import { categoriasPorSexo, etiquetasCategoria, fechaHoyLima, validarFormulario, type FormularioAnimal } from './formularioAnimal'
import { actualizarFicha, borrarFoto, cargarFoto, fotoFicha, listarFotos, principalFoto, qrFicha, resumenFicha,
  type AccesoFicha, type FotoFicha, type ResumenFicha } from './gestionFichaApi'
import './fichaAvanzada.css'

type Props = { acceso: AccesoFicha; onError: (e: unknown) => void }
const kilos = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 3 })
const variacion = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 3, signDisplay: 'exceptZero' })
const limiteFotos = 5

export function useImagenPrivada(cargar: (signal: AbortSignal) => Promise<Blob>, habilitada: boolean) {
  const [resultado, setResultado] = useState<{ origen: typeof cargar; url?: string; error?: unknown }>()
  useEffect(() => {
    if (!habilitada) return
    const abortar = new AbortController()
    let url: string | undefined
    void cargar(abortar.signal).then(async imagen => {
      if (abortar.signal.aborted) return
      url = URL.createObjectURL(imagen)
      const vista = new Image()
      vista.src = url
      await vista.decode()
      if (!abortar.signal.aborted) setResultado({ origen: cargar, url })
    }).catch(error => { if (!abortar.signal.aborted) setResultado({ origen: cargar, error }) })
    return () => { abortar.abort(); if (url) URL.revokeObjectURL(url) }
  }, [cargar, habilitada])
  return habilitada && resultado?.origen === cargar ? resultado : undefined
}

export function MiniaturaFicha({ acceso, id, grande = false, consultando, errorConsulta }: {
  acceso: AccesoFicha; id?: string; grande?: boolean; consultando?: boolean; errorConsulta?: boolean;
}) {
  const { token, animalId, ganaderiaId } = acceso
  const [visible, setVisible] = useState(grande)
  const referencia = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!id || visible) return
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return }
    const observador = new IntersectionObserver(([entrada]) => {
      if (entrada.isIntersecting) { setVisible(true); observador.disconnect() }
    })
    if (referencia.current) observador.observe(referencia.current)
    return () => observador.disconnect()
  }, [id, visible])
  const cargar = useCallback((signal: AbortSignal) =>
    fotoFicha({ token, animalId, ganaderiaId }, id!, true, signal), [token, animalId, ganaderiaId, id])
  const resultado = useImagenPrivada(cargar, Boolean(id && visible))
  const estado = errorConsulta || resultado?.error ? 'error'
    : resultado?.url ? 'lista' : id || consultando ? 'cargando' : 'ausente'
  return <span className={'gc-avatar-animal' + (grande ? ' gc-avatar-ficha' : '')} ref={referencia} data-foto={estado}>
    {resultado?.url ? <img src={resultado.url} alt={grande ? 'Fotografía privada del animal' : ''} /> :
      <span className="ficha-placeholder" aria-hidden={!grande}><Icono nombre="ganado"/>
        {estado === 'ausente' ? 'Sin foto' : estado === 'error' ? 'Foto no disponible' : 'Cargando foto'}</span>}
  </span>
}

function DialogoFicha({ titulo, cerrar, children }: { titulo: string; cerrar: () => void; children: React.ReactNode }) {
  const panel = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const dialogo = panel.current
    if (!dialogo) return
    const disparador = document.activeElement
    dialogo.showModal()
    return () => {
      dialogo.close()
      if (disparador instanceof HTMLElement && disparador.isConnected) disparador.focus()
    }
  }, [])
  return <dialog className="ficha-dialogo" ref={panel} aria-labelledby={id} onCancel={e => { e.preventDefault(); cerrar() }}>
    <header><h5 id={id}>{titulo}</h5><button type="button" className="button button-outline" onClick={cerrar}>Cerrar</button></header>
    {children}
  </dialog>
}

function valores(animal: Animal): FormularioAnimal {
  return {
    sexo: animal.sexo, nombre: animal.nombre ?? '', areteFrente: animal.areteFrente ?? '',
    areteReverso: animal.areteReverso ?? '', coloresIdentificacionTextil: animal.coloresIdentificacionTextil ?? '',
    ubicacionIdentificacionTextil: animal.ubicacionIdentificacionTextil ?? '', raza: animal.raza ?? '',
    fechaNacimiento: animal.fechaNacimiento ?? '', nacimientoEstimado: animal.nacimientoEstimado ?? false,
    categoria: animal.categoria ?? '', observaciones: animal.observaciones ?? '',
  }
}

const textos = {
  nombre: 'Nombre', areteFrente: 'Arete frontal', areteReverso: 'Arete reverso',
  raza: 'Raza', coloresIdentificacionTextil: 'Colores de lana o cinta',
} as const

export function EdicionFicha({ acceso, animal, cerrar, confirmado, onError, conectado }: Props & {
  animal: Animal; cerrar: () => void; confirmado: (animal: Animal, aviso?: string) => void; conectado: boolean;
}) {
  const [form, setForm] = useState(() => valores(animal))
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [conflicto, setConflicto] = useState(false)
  const [versionActual, setVersionActual] = useState<Animal>()
  const [base, setBase] = useState(animal.version)
  const [campos, setCampos] = useState<Record<string, string>>({})
  const id = useId()
  const envio = useRef(false)
  useProteccionActualizacionPwa('editar-ficha-privada', 'FORMULARIO', ocupado || JSON.stringify(form) !== JSON.stringify(valores(animal)))
  function cambiar<K extends keyof FormularioAnimal>(campo: K, valor: FormularioAnimal[K]) {
    setForm(actual => ({ ...actual, [campo]: valor }))
    setCampos(actual => ({ ...actual, [campo]: '' }))
  }
  async function guardar(e: FormEvent) {
    e.preventDefault()
    if (envio.current || !conectado || conflicto) return
    const errores = validarFormulario(form)
    setCampos(errores)
    if (Object.keys(errores).length) { setError('Revisa los campos marcados.'); return }
    envio.current = true
    setOcupado(true)
    setError('')
    try {
      const respuesta = await actualizarFicha(acceso, base, form)
      try {
        const actual = await consultarAnimal(acceso.ganaderiaId, acceso.animalId, acceso.token)
        confirmado(actual, respuesta.advertencias.includes('ARETE_COINCIDENTE')
          ? 'Ficha actualizada. Otro animal tiene el mismo arete frontal.' : 'Ficha actualizada.')
      } catch (e) {
        // El PUT ya fue confirmado. Un fallo del GET nunca se presenta como fallo de escritura.
        if (e instanceof ErrorAnimal && (e.tipo === 'sesion' || e.tipo === 'permiso')) onError(e)
        else setError('Los cambios se guardaron. Cierra el formulario y vuelve a abrir la ficha para verlos.')
        setConflicto(true)
      }
    } catch (e) {
      if (e instanceof ErrorAnimal && e.tipo === 'conflicto') {
        setConflicto(true)
        setError('Otra sesión cambió la ficha. Se conservaron tus cambios para que puedas revisarlos.')
      } else {
        if (e instanceof ErrorAnimal) setCampos(e.erroresPorCampo)
        setError('No se pudo confirmar la modificación. Verifica la ficha antes de volver a guardar.')
        onError(e)
      }
    } finally { envio.current = false; setOcupado(false) }
  }
  async function revisar() {
    try { setVersionActual(await consultarAnimal(acceso.ganaderiaId, acceso.animalId, acceso.token)) }
    catch (e) { setError('No se pudo consultar la versión actual. Tu formulario sigue disponible.'); onError(e) }
  }
  return <DialogoFicha titulo="Editar ficha" cerrar={cerrar}>
    <form onSubmit={e => void guardar(e)} noValidate aria-busy={ocupado} className="ficha-editor">
      {!conectado && <p role="status">Necesitas conexión para guardar los cambios.</p>}
      <p>Sexo registrado: <strong>{animal.sexo === 'HEMBRA' ? 'Hembra' : 'Macho'}</strong></p>
      {error && <p role="alert">{error}</p>}
      {conflicto && <div className="ficha-conflicto">
        <button type="button" className="button button-outline" disabled={!conectado} onClick={() => void revisar()}>Consultar versión actual</button>
        {versionActual && <>
          <p>Versión {versionActual.version} en el servidor</p>
          <dl>{(Object.entries(valores(versionActual)) as [keyof FormularioAnimal, string | boolean][])
            .filter(([campo, valor]) => campo !== 'sexo' && valor !== form[campo])
            .map(([campo, valor]) => <div key={campo}><dt>{
              textos[campo as keyof typeof textos] ?? ({
                categoria: 'Categoría', fechaNacimiento: 'Nacimiento', nacimientoEstimado: 'Nacimiento aproximado',
                ubicacionIdentificacionTextil: 'Ubicación textil', observaciones: 'Observaciones',
              })[campo as 'categoria']}</dt><dd>{typeof valor === 'boolean' ? (valor ? 'Sí' : 'No') : valor ? (campo === 'fechaNacimiento' ? fechaVisible(valor) : valor) : 'Sin dato'}</dd></div>)}</dl>
          <button type="button" className="button button-outline" onClick={() => {
            setBase(versionActual.version); setConflicto(false); setError('Revisa el formulario antes de guardar sobre la versión actual.')
          }}>Conservar mi borrador y revisar</button>
        </>}
      </div>}
      <div className="animal-fields-grid">
        {(Object.entries(textos) as [keyof typeof textos, string][]).map(([campo, etiqueta]) =>
          <label key={campo} className="form-field">{etiqueta}
            <input value={form[campo]} maxLength={200} aria-invalid={Boolean(campos[campo])}
              aria-describedby={campos[campo] ? id + campo : undefined} onChange={e => cambiar(campo, e.target.value)} />
            {campos[campo] && <small id={id + campo}>{campos[campo]}</small>}
          </label>)}
        <label className="form-field">Ubicación textil
          <select value={form.ubicacionIdentificacionTextil} onChange={e => cambiar('ubicacionIdentificacionTextil', e.target.value as FormularioAnimal['ubicacionIdentificacionTextil'])}>
            <option value="">No indicada</option><option value="IZQUIERDA">Oreja izquierda</option>
            <option value="DERECHA">Oreja derecha</option><option value="AMBAS">Ambas orejas</option>
          </select>{campos.ubicacionIdentificacionTextil && <small>{campos.ubicacionIdentificacionTextil}</small>}
        </label>
        <label className="form-field">Fecha de nacimiento
          <input type="date" max={fechaHoyLima()} value={form.fechaNacimiento} onChange={e => cambiar('fechaNacimiento', e.target.value)} />
          {campos.fechaNacimiento && <small>{campos.fechaNacimiento}</small>}
        </label>
        <label className="form-field">Categoría
          <select value={form.categoria} onChange={e => cambiar('categoria', e.target.value as FormularioAnimal['categoria'])}>
            <option value="">No indicada</option>
            {categoriasPorSexo[animal.sexo].map(c => <option key={c} value={c}>{etiquetasCategoria[c]}</option>)}
          </select>{campos.categoria && <small>{campos.categoria}</small>}
        </label>
      </div>
      <label className="ficha-check"><input type="checkbox" disabled={!form.fechaNacimiento}
        checked={Boolean(form.fechaNacimiento && form.nacimientoEstimado)}
        onChange={e => cambiar('nacimientoEstimado', e.target.checked)} /> Fecha aproximada</label>
      <label className="form-field">Observaciones<textarea rows={3} value={form.observaciones}
        onChange={e => cambiar('observaciones', e.target.value)}/>{campos.observaciones && <small>{campos.observaciones}</small>}</label>
      <button className="button button-primary" type="submit" disabled={ocupado || conflicto || !conectado}>
        {ocupado ? 'Guardando…' : 'Guardar cambios'}
      </button>
    </form>
  </DialogoFicha>
}

export function ResumenAvanzado({ acceso, onError, activa }: Props & { activa: boolean }) {
  const [datos, setDatos] = useState<ResumenFicha>()
  const [error, setError] = useState(false)
  const { token, ganaderiaId, animalId } = acceso
  const errorRef = useRef(onError)
  errorRef.current = onError
  useEffect(() => {
    if (!activa) return
    const abortar = new AbortController()
    setError(false)
    void resumenFicha({ token, ganaderiaId, animalId }, abortar.signal).then(setDatos).catch(e => {
      if (!abortar.signal.aborted) { setError(true); errorRef.current(e) }
    })
    return () => abortar.abort()
  }, [token, ganaderiaId, animalId, activa])
  if (error) return <p role="status">No se pudo consultar la actividad de esta ficha.</p>
  if (!datos) return <p role="status">Consultando actividad reciente…</p>
  const [ultimo, anterior] = datos.pesos
  const secciones = [
    ['Sanidad reciente', 'sanidad', datos.sanidad],
    ['Reproducción reciente', 'reproduccion', datos.reproduccion],
    ['Progenitores registrados', 'genealogia', datos.parentescos],
    ['Agenda pendiente', 'agenda', datos.agenda],
    ['Cambios recientes', 'actividad', datos.actividad],
  ] as const
  return <div className="ficha-resumen">
    <section className="gc-ficha-grupo" data-tono="peso"><h5>Último pesaje</h5>
      {ultimo ? <p><strong>{kilos.format(ultimo.kilos)} kg</strong> · <time dateTime={ultimo.fecha}>{fechaVisible(ultimo.fecha)}</time>
        {anterior && <small> · {variacion.format(ultimo.kilos - anterior.kilos)} kg desde el pesaje anterior</small>}</p>
        : <p>Sin pesajes confirmados.</p>}
    </section>
    {secciones.map(([titulo, tono, hechos]) => <section className="gc-ficha-grupo" key={tono} data-tono={tono}><h5>{titulo}</h5>
      {!hechos.length ? <p>Sin registros.</p> : <ul>{hechos.map((h, i) =>
        <li key={i}><time dateTime={h.fecha}>{fechaVisible(h.fecha)}</time> · {h.tipo.toLocaleLowerCase('es').replaceAll('_', ' ')}
          {h.detalle && ' · ' + h.detalle}</li>)}</ul>}
    </section>)}
  </div>
}

export function EtiquetaQr({ acceso, animal, cerrar, onError }: Props & { animal: Animal; cerrar: () => void }) {
  const [identificacion, setIdentificacion] = useState('')
  const opciones = [...new Set([animal.nombre, animal.areteFrente, animal.areteReverso].filter((valor): valor is string => Boolean(valor)))]
  const [cargar] = useState(() => (signal: AbortSignal) => qrFicha(acceso, signal))
  const imagen = useImagenPrivada(cargar, true)
  useEffect(() => { if (imagen?.error) onError(imagen.error) }, [imagen?.error, onError])
  return <DialogoFicha titulo="Etiqueta QR" cerrar={cerrar}>
    <p>Escanea el código para abrir la ficha con una sesión y acceso vigentes.</p>
    {imagen?.error ? <p role="alert">No se pudo generar el código para este entorno.</p>
      : imagen?.url ? <>
        {opciones.length > 0 && <label className="form-field">Identificación visible al imprimir
          <select value={identificacion} onChange={e => setIdentificacion(e.target.value)}>
            <option value="">Sin identificación adicional</option>
            {opciones.map(opcion => <option key={opcion} value={opcion}>{opcion}</option>)}
          </select>
        </label>}
        <figure className="ficha-etiqueta"><img src={imagen.url} alt="Código QR de la ficha privada" />
          <figcaption><strong>GanadoConecta</strong>{identificacion && <span>{identificacion}</span>}</figcaption>
        </figure>
        <div className="ficha-acciones">
          <a className="button button-primary" href={imagen.url} download="ganadoconecta-qr.png">Descargar QR</a>
          <button className="button button-outline" onClick={() => window.print()}>Imprimir etiqueta</button>
        </div>
      </> : <p role="status">Generando código…</p>}
  </DialogoFicha>
}

function VerFoto({ acceso, foto, cerrar }: { acceso: AccesoFicha; foto: FotoFicha; cerrar: () => void }) {
  const [cargar] = useState(() => (signal: AbortSignal) => fotoFicha(acceso, foto.id, false, signal))
  const imagen = useImagenPrivada(cargar, true)
  return <DialogoFicha titulo={'Fotografía ' + foto.posicion} cerrar={cerrar}>
    {imagen?.url ? <img className="ficha-foto-grande" src={imagen.url} alt={'Fotografía privada ' + foto.posicion} />
      : <p role={imagen?.error ? 'alert' : 'status'}>{imagen?.error ? 'No se pudo abrir la fotografía.' : 'Cargando fotografía…'}</p>}
  </DialogoFicha>
}

export function GaleriaFicha({ acceso, puedeEditar, conectado, onError, alCambiar }: Props & {
  puedeEditar: boolean; conectado: boolean; alCambiar: (foto?: string) => void;
}) {
  const [fotos, setFotos] = useState<FotoFicha[]>()
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [ampliada, setAmpliada] = useState<FotoFicha>()
  const [retirar, setRetirar] = useState<FotoFicha>()
  const ultimo = useRef({ onError, alCambiar })
  ultimo.current = { onError, alCambiar }
  const envio = useRef(false)
  const { token, ganaderiaId, animalId } = acceso
  useEffect(() => {
    if (!conectado) return
    const abortar = new AbortController()
    setError('')
    void listarFotos({ token, ganaderiaId, animalId }, abortar.signal).then(lista => {
      if (!abortar.signal.aborted) {
        setFotos(lista)
        ultimo.current.alCambiar(lista.find(f => f.principal)?.id)
      }
    }).catch(e => {
      if (!abortar.signal.aborted) { setError('No se pudo cargar la galería privada.'); ultimo.current.onError(e) }
    })
    return () => abortar.abort()
  }, [token, ganaderiaId, animalId, conectado])
  async function operar(operacion: () => Promise<void>, confirmacion: string) {
    if (!conectado || envio.current) return
    envio.current = true
    setOcupado(true); setError(''); setMensaje('')
    try {
      await operacion()
      setRetirar(undefined)
      setMensaje(confirmacion)
      try {
        const actuales = await listarFotos(acceso)
        setFotos(actuales)
        alCambiar(actuales.find(f => f.principal)?.id)
      } catch (e) {
        setError('El cambio se confirmó. Vuelve a abrir la galería para actualizar la vista.')
        onError(e)
      }
    } catch (e) {
      setError(e instanceof ErrorAnimal && e.tipo === 'conflicto' ? 'Se alcanzó el límite de fotografías. Vuelve a abrir la galería.'
        : e instanceof ErrorAnimal && e.tipo === 'validacion' ? 'Usa JPEG o PNG de hasta 5 MiB y 12 megapíxeles.'
          : 'No se pudo confirmar la operación de la galería.')
      onError(e)
    } finally { envio.current = false; setOcupado(false) }
  }
  return <section className="ficha-galeria" aria-label="Fotografías privadas" aria-busy={ocupado}>
    <header className="ficha-galeria-encabezado">
      <h5>Galería privada</h5>{conectado && fotos && <small>{fotos.length} de {limiteFotos} fotografías</small>}
    </header>
    {!conectado ? <p role="status">Necesitas conexión para consultar o gestionar las fotografías privadas.</p> : <>
      {puedeEditar && fotos && <label className="form-field">Añadir fotografía <small>JPEG o PNG · hasta 5 MiB · {fotos.length}/{limiteFotos}</small>
        <input type="file" accept="image/jpeg,image/png" disabled={ocupado || fotos.length >= limiteFotos}
          onChange={e => {
            const archivo = e.target.files?.item(0)
            e.target.value = ''
            if (archivo) void operar(() => cargarFoto(acceso, archivo), 'Fotografía guardada.')
          }} /></label>}
      {ocupado && <p role="status">Procesando cambios en la galería…</p>}
      {error && <p role="alert">{error}</p>}
      {mensaje && <p role="status">{mensaje}</p>}
      {!fotos && !error && <p role="status">Cargando galería…</p>}
      {fotos?.length === 0 && <p>Este animal todavía no tiene fotografías privadas.</p>}
      {fotos && <ul className="ficha-fotos">
        {fotos.map(f => <li key={f.id}>
          <button type="button" className="ficha-miniatura" aria-label={'Ampliar fotografía ' + f.posicion} onClick={() => setAmpliada(f)}>
            <MiniaturaFicha acceso={acceso} id={f.id} grande />
          </button>
          {f.principal && <strong>Principal</strong>}
          {puedeEditar && <div className="ficha-acciones">
            {!f.principal && <button type="button" className="button button-outline" disabled={ocupado}
              onClick={() => void operar(() => principalFoto(acceso, f.id), 'Fotografía principal actualizada.')}>Hacer principal</button>}
            <button type="button" className="button button-outline" disabled={ocupado} onClick={() => setRetirar(f)}
              aria-label={'Eliminar fotografía ' + f.posicion}>Eliminar</button>
          </div>}
        </li>)}
      </ul>}
      {ampliada && <VerFoto acceso={acceso} foto={ampliada} cerrar={() => setAmpliada(undefined)} />}
      {retirar && <DialogoFicha titulo="Eliminar fotografía" cerrar={() => setRetirar(undefined)}>
        <p>¿Quieres retirar esta fotografía de la ficha?</p>
        {error && <p role="alert">{error}</p>}
        <button type="button" className="button button-primary" disabled={ocupado}
          onClick={() => void operar(() => borrarFoto(acceso, retirar.id), 'Fotografía retirada.')}>Confirmar eliminación</button>
      </DialogoFicha>}
    </>}
  </section>
}
