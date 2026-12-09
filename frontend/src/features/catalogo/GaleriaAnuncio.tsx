import { useRef, useState, type KeyboardEvent, type SyntheticEvent } from 'react'
import marca from '../../assets/marca/ganadoconecta-marca.png'
import { type AnuncioPublico } from './catalogoApi'

function FotoDecodificada({ src, alt, diferida, alFallar }: {
  src: string; alt: string; diferida?: boolean; alFallar: () => void
}) {
  const [lista, setLista] = useState(false)
  async function revelar(e: SyntheticEvent<HTMLImageElement>) {
    const imagen = e.currentTarget
    try {
      if (imagen.decode) await imagen.decode()
      if (imagen.naturalWidth > 0) setLista(true)
      else alFallar()
    } catch { alFallar() }
  }
  return <img src={src} alt={alt} loading={diferida ? 'lazy' : undefined} decoding="async"
    data-lista={lista} onLoad={revelar} onError={alFallar} />
}

export function FotoAnuncio({ src, alt, diferida = false, pendiente = false, anunciada = false }:
  { src?: string; alt: string; diferida?: boolean; pendiente?: boolean; anunciada?: boolean }) {
  const [fallida, setFallida] = useState(false)
  return <div className="market-photo">
    {src && !fallida ? <>
      <span className="market-loading-photo" aria-hidden="true">Cargando foto…</span>
      <FotoDecodificada src={src} alt={alt} diferida={diferida} alFallar={() => setFallida(true)} />
    </> : <div className="market-photo-placeholder">
      <img src={marca} alt="" /><span>{pendiente ? 'Cargando foto…' : fallida || anunciada ? 'Foto no disponible' : 'Sin fotografía del animal'}</span>
    </div>}
  </div>
}

function Miniatura({ src, numero }: { src?: string; numero: number }) {
  const [fallida, setFallida] = useState(false)
  return <>
    <span aria-hidden="true">{fallida ? '—' : numero}</span>
    {src && !fallida && <FotoDecodificada src={src} alt="" alFallar={() => setFallida(true)} />}
  </>
}

export function GaleriaAnuncio({ anuncio, url, cargando = false }: {
  anuncio: AnuncioPublico; url: (id: string) => string | undefined; cargando?: boolean
}) {
  const [indice, setIndice] = useState(0)
  const [ampliada, setAmpliada] = useState(false)
  const ventana = useRef<HTMLDialogElement>(null)
  const ampliar = useRef<HTMLButtonElement>(null)
  const inicio = useRef<{ x: number; y: number } | null>(null)
  const cantidad = anuncio.fotos.length
  const foto = anuncio.fotos[indice]
  const src = foto && url(foto)
  const alt = `${anuncio.titulo}, foto ${indice + 1} de ${cantidad}`
  const desplazar = (paso: number) => {
    if (cantidad > 1) setIndice(i => (i + paso + cantidad) % cantidad)
  }
  function teclado(evento: KeyboardEvent) {
    if (evento.key !== 'ArrowLeft' && evento.key !== 'ArrowRight') return
    if (cantidad < 2) return
    evento.preventDefault()
    desplazar(evento.key === 'ArrowLeft' ? -1 : 1)
  }

  const controles = () => cantidad > 1 && <div className="market-gallery-controls">
    <button type="button" className="button button-outline" aria-label="Foto anterior" onClick={() => desplazar(-1)}>←</button>
    <span aria-live="polite">{indice + 1} de {cantidad}</span>
    <button type="button" className="button button-outline" aria-label="Foto siguiente" onClick={() => desplazar(1)}>→</button>
  </div>

  return <section className="market-gallery" aria-label="Galería del anuncio" onKeyDown={teclado}>
    <div className="market-gallery-main" onTouchStart={e => {
      const toque = e.changedTouches[0]
      inicio.current = toque ? { x: toque.clientX, y: toque.clientY } : null
    }} onTouchCancel={() => { inicio.current = null }} onTouchEnd={e => {
      const anterior = inicio.current
      inicio.current = null
      const toque = e.changedTouches[0]
      if (!anterior || !toque) return
      const dx = toque.clientX - anterior.x
      if (Math.abs(dx) >= 44 && Math.abs(dx) > Math.abs(toque.clientY - anterior.y)) desplazar(dx < 0 ? 1 : -1)
    }}>
      <FotoAnuncio key={src} src={src} alt={alt} pendiente={cargando && Boolean(foto)} anunciada={Boolean(foto)} />
      {src && <button type="button" className="button button-secondary market-zoom" ref={ampliar}
        onClick={() => { ventana.current?.showModal(); setAmpliada(true) }}>Ampliar foto</button>}
    </div>
    {cantidad > 1 && <div className="market-gallery-bar">
      <div className="market-thumbs" role="group" aria-label="Miniaturas">{anuncio.fotos.map((id, i) => {
        const urlFoto = url(id)
        return <button key={id} type="button" aria-label={`Ver foto ${i + 1}`} aria-pressed={indice === i} onClick={() => setIndice(i)}>
          <Miniatura key={urlFoto} src={urlFoto} numero={i + 1} />
        </button>
      })}</div>
      {controles()}
    </div>}
    <dialog className="market-dialog" ref={ventana} aria-label="Foto ampliada"
      onClose={() => { setAmpliada(false); ampliar.current?.focus() }} onKeyDown={e => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          ventana.current?.close()
        }
      }}>
      <button className="button button-outline" type="button" onClick={() => ventana.current?.close()}>Cerrar ampliación</button>
      {ampliada && <FotoAnuncio key={src} src={src} alt={alt} anunciada />}
      {controles()}
    </dialog>
  </section>
}
