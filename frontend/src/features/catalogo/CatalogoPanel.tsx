import { useEffect, useRef, useState } from 'react'
import { buscarCatalogo, consultarDetalle, consultarFavoritos, consultarSeleccion, estadoFavoritos, rutaFavoritos, urlFoto,
  type AnuncioPublico, type Detalle, type Pagina } from './catalogoApi'
import { ErrorSolicitudPrivada, solicitudPrivada } from '../../shared/api/solicitudPrivada'
import { leerRutaCatalogo, rutaCatalogoVista, urlCompartirCatalogo } from './rutasCatalogo'
import { FiltrosCatalogo } from './FiltrosCatalogo'
import { CuerpoAnuncio, TarjetaAnuncio } from './PresentacionAnuncio'
import { ComparadorCatalogo } from './ComparadorCatalogo'
import { ReportarAnuncio } from './ReportarAnuncio'
import './catalogo.css'

type Resultado = { clave: string; pagina?: Pagina; detalle?: Detalle; comparados?: (AnuncioPublico | null)[];
  error?: 'ausente' | 'consulta' }

export function CatalogoPanel({ token, hash = '#catalogo', alExpirar }: {
  token?: string; hash?: string; alExpirar?: () => void
}) {
  const { anuncio, pagina, favoritos, comparar, filtros } = leerRutaCatalogo(hash)
  const [reintento, setReintento] = useState(0)
  const [resultado, setResultado] = useState<Resultado>()
  const [seleccion, setSeleccion] = useState<string[]>([])
  const [locales, setLocales] = useState<string[]>([])
  const [guardados, setGuardados] = useState<{ clave: string; ids: string[] }>()
  const [mensaje, setMensaje] = useState('')
  const [reportes, setReportes] = useState(false)
  const [ocupados, setOcupados] = useState<string[]>([])
  const enCurso = useRef(new Set<string>())
  const hrefLista = rutaCatalogoVista(filtros, pagina)
  const hrefDetalle = (id: string) => rutaCatalogoVista(filtros, pagina, id)
  const clave = JSON.stringify([hash, reintento, favoritos ? Boolean(token) : null,
    comparar ? seleccion : favoritos && !token ? locales : null])
  const actual = resultado?.clave === clave ? resultado : undefined
  const detalle = actual?.detalle
  const items = actual?.pagina?.items
  const visibles = JSON.stringify(detalle ? [detalle.anuncio.id, ...detalle.relacionados.map(a => a.id)] :
    items?.map(a => a.id) ?? [])

  useEffect(() => {
    const revalidar = () => {
      if (document.visibilityState === 'visible') setReintento(n => n + 1)
    }
    document.addEventListener('visibilitychange', revalidar)
    return () => document.removeEventListener('visibilitychange', revalidar)
  }, [])

  useEffect(() => {
    if (!token) return
    const aborto = new AbortController()
    void fetch('/api/v1/catalogo/reportes-disponibles', { cache: 'no-store', credentials: 'omit', signal: aborto.signal })
      .then(r => r.ok ? r.json() : null).then(datos => setReportes(datos?.recepcionExperimental === true))
      .catch(() => undefined)
    return () => aborto.abort()
  }, [token])

  useEffect(() => {
    const aborto = new AbortController()
    const finalizar = (datos: Omit<Resultado, 'clave'>) => {
      if (!aborto.signal.aborted) setResultado({ clave, ...datos })
    }
    async function consultar() {
      const ruta = leerRutaCatalogo(hash)
      if (ruta.anuncio) {
        if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(ruta.anuncio)) {
          finalizar({ error: 'ausente' })
          return
        }
        finalizar({ detalle: await consultarDetalle(ruta.anuncio, aborto.signal) })
      } else if (ruta.comparar || ruta.favoritos && !token) {
        const ids: string[] = JSON.parse(clave)[3]
        const proyecciones = await consultarSeleccion(ids, aborto.signal)
        const porId = new Map(proyecciones.map(a => [a.id, a]))
        if (ruta.comparar) finalizar({ comparados: ids.map(id => porId.get(id) ?? null) })
        else finalizar({ pagina: { items: proyecciones, total: proyecciones.length } })
      } else {
        finalizar({ pagina: ruta.favoritos && token
          ? await consultarFavoritos(token, ruta.pagina)
          : await buscarCatalogo(ruta.filtros, ruta.pagina, aborto.signal) })
      }
    }
    void consultar().catch(e => finalizar({ error: e instanceof ErrorSolicitudPrivada && e.estado === 404 ? 'ausente' : 'consulta' }))
    return () => aborto.abort()
  }, [hash, clave, token])

  useEffect(() => {
    const ids: string[] = JSON.parse(visibles)
    if (!token || !ids.length) return
    let vigente = true
    void estadoFavoritos(token, ids).then(resultado => {
      if (vigente) setGuardados({ clave: visibles, ids: resultado })
    }).catch(e => {
      if (vigente && e instanceof ErrorSolicitudPrivada && e.estado === 401) alExpirar?.()
    })
    return () => { vigente = false }
  }, [visibles, token, alExpirar, reintento])

  const ir = (valores: Record<string, string>, p = 1, vista?: string) => {
    const destino = rutaCatalogoVista(valores, p, vista)
    if (destino === hash) setReintento(n => n + 1)
    else window.location.hash = destino
  }
  function elegirComparacion(id: string) {
    setMensaje('')
    if (seleccion.includes(id)) setSeleccion(anteriores => anteriores.filter(x => x !== id))
    else if (seleccion.length < 3) setSeleccion(anteriores => [...anteriores, id])
    else setMensaje('Puedes comparar hasta tres anuncios. Quita uno para agregar otro.')
  }
  async function guardar(id: string, marcado: boolean) {
    setMensaje('')
    if (!token) {
      if (!marcado && locales.length >= 20) {
        setMensaje('Puedes guardar hasta 20 anuncios durante esta visita.')
        return
      }
      setLocales(ids => marcado ? ids.filter(x => x !== id) : [...ids, id])
      return
    }
    if (enCurso.current.has(id)) return
    enCurso.current.add(id)
    setOcupados(ids => [...ids, id])
    try {
      await solicitudPrivada(`${rutaFavoritos}/${id}`, token, marcado ? 'DELETE' : 'PUT')
      setGuardados(previo => {
        const ids = previo?.clave === visibles ? previo.ids.filter(x => x !== id) : []
        return { clave: visibles, ids: marcado ? ids : [...ids, id] }
      })
      if (favoritos) setReintento(n => n + 1)
    } catch (e) {
      if (e instanceof ErrorSolicitudPrivada && e.estado === 401) alExpirar?.()
      setMensaje('No se pudo cambiar el favorito. Actualiza para comprobar si el anuncio sigue disponible.')
    } finally {
      enCurso.current.delete(id)
      setOcupados(ids => ids.filter(x => x !== id))
    }
  }
  function acciones(a: AnuncioPublico) {
    const favoritoListo = !token || guardados?.clave === visibles
    const marcado = (token ? guardados?.ids : locales)?.includes(a.id) ?? false
    const seleccionado = seleccion.includes(a.id)
    return <>
      <button type="button" className="button button-outline" aria-pressed={marcado}
        disabled={!favoritoListo || ocupados.includes(a.id)} onClick={() => void guardar(a.id, marcado)}>
        {marcado ? 'Quitar favorito' : 'Guardar favorito'}</button>
      <button type="button" className="button button-outline" aria-pressed={seleccionado} onClick={() => elegirComparacion(a.id)}>
        {seleccionado ? 'Quitar de comparación' : 'Comparar'}</button>
    </>
  }
  const tarjeta = (a: AnuncioPublico) => <TarjetaAnuncio key={a.id} anuncio={a}
    href={hrefDetalle(a.id)} acciones={acciones(a)} />

  return <section id="catalogo" className="marketplace" aria-label="Catálogo público de ganado">
    <nav className="market-navigation" aria-label="Navegación del catálogo">
      <a href={hrefLista} aria-current={!anuncio && !favoritos && !comparar ? 'page' : undefined}>Catálogo</a>
      <a href={rutaCatalogoVista(filtros, 1, 'favoritos')} aria-current={favoritos ? 'page' : undefined}>Favoritos</a>
      <a href={rutaCatalogoVista(filtros, pagina, 'comparar')} aria-current={comparar ? 'page' : undefined}>
        Comparador ({seleccion.length})</a>
    </nav>
    {!anuncio && <header className="market-header"><h1>{favoritos ? 'Anuncios favoritos' : comparar
      ? 'Comparar bovinos' : 'Catálogo público'}</h1>
      <p>{favoritos ? token ? 'Tus publicaciones guardadas que siguen disponibles.' : 'Tus favoritos se conservan durante esta visita.'
        : comparar ? 'Revisa las características publicadas en hasta tres anuncios.' : 'Encuentra ganado y contacta directamente con quien lo ofrece.'}</p>
    </header>}
    {anuncio && <a className="market-back" href={hrefLista}>← Volver al catálogo</a>}
    <div className={!favoritos && !anuncio && !comparar ? 'market-workspace' : undefined}>
    {!favoritos && !anuncio && !comparar && <FiltrosCatalogo key={JSON.stringify(filtros)} aplicados={filtros} consultar={ir} />}
    <div className="market-content">
    {mensaje && <p className="market-message" role="status">{mensaje}</p>}
    {!actual && <p className="market-message" role="status" aria-busy="true">Consultando anuncios…</p>}
    {actual?.error && <div className="market-message" role="alert">{actual.error === 'ausente'
      ? 'Este anuncio no está disponible.' : 'No se pudo consultar el catálogo. Revisa los filtros o vuelve a intentar.'}
      {actual.error === 'consulta' && <button className="button button-outline" onClick={() => setReintento(n => n + 1)}>Reintentar</button>}
    </div>}
    {actual?.pagina && <>
      <p className="market-total" role="status">{actual.pagina.total} {actual.pagina.total === 1 ? 'anuncio' : 'anuncios'}</p>
      {items?.length ? <div className={favoritos ? "market-grid market-favorites" : "market-grid"}>{items.map(tarjeta)}</div> :
        <p className="market-message">{favoritos ? 'Aún no tienes favoritos disponibles.' : 'No se encontraron anuncios en esta página.'}</p>}
      {(pagina > 1 || actual.pagina.siguientePagina) && <nav className="market-pagination" aria-label="Páginas del catálogo">
        {pagina > 1 && <a className="button button-outline" href={rutaCatalogoVista(filtros, pagina - 1, favoritos ? 'favoritos' : undefined)}>Anterior</a>}
        <span>Página {pagina}</span>
        {actual.pagina.siguientePagina && <a className="button button-outline"
          href={rutaCatalogoVista(filtros, actual.pagina.siguientePagina, favoritos ? 'favoritos' : undefined)}>Siguiente</a>}
      </nav>}
    </>}
    {detalle && <><CuerpoAnuncio anuncio={detalle.anuncio} foto={id => urlFoto(detalle.anuncio.id, id)} acciones={<>
      {acciones(detalle.anuncio)}
      <button type="button" className="button button-outline" onClick={async () => {
        const url = urlCompartirCatalogo(detalle.anuncio.id)
        try {
          if (navigator.share) await navigator.share({ url, title: detalle.anuncio.titulo })
          else {
            await navigator.clipboard.writeText(url)
            setMensaje('Enlace público copiado.')
          }
        } catch (e) {
          if (!(e instanceof DOMException && e.name === 'AbortError')) setMensaje(`Enlace para compartir: ${url}`)
        }
      }}>Compartir</button>
    </>} />
      {reportes && token && <ReportarAnuncio id={detalle.anuncio.id} token={token} />}
      {detalle.relacionados.length > 0 && <section className="market-related">
        <h2>También en esta categoría</h2><div className="market-grid">{detalle.relacionados.map(tarjeta)}</div>
      </section>}
    </>}
    {actual?.comparados && <ComparadorCatalogo anuncios={actual.comparados} ids={seleccion} detalle={hrefDetalle}
      quitar={elegirComparacion} limpiar={() => { setSeleccion([]); setMensaje('') }} />}
    </div></div>
  </section>
}
