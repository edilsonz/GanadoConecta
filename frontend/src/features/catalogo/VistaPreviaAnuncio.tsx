import { useEffect, useRef, useState } from 'react'
import { solicitudPrivada } from '../../shared/api/solicitudPrivada'
import { type AnuncioPublico } from './catalogoApi'
import { CuerpoAnuncio, TarjetaAnuncio } from './PresentacionAnuncio'

function useFotosPrivadas(ruta: string, token: string, anuncio?: AnuncioPublico) {
  const [fotos, setFotos] = useState<{ ruta: string; token: string; archivos: Record<string, string> }>()
  useEffect(() => {
    if (!anuncio) return
    const aborto = new AbortController()
    const archivos: Record<string, string> = {}
    void Promise.allSettled(anuncio.fotos.map(async id => {
      const respuesta = await fetch(`${ruta}/fotos/${id}`, { cache: 'no-store', signal: aborto.signal,
        headers: { Authorization: `Bearer ${token}` } })
      if (!respuesta.ok || respuesta.headers.get('Content-Type')?.split(';')[0] !== 'image/jpeg') return
      const blob = await respuesta.blob()
      if (!aborto.signal.aborted) archivos[id] = URL.createObjectURL(blob)
    })).then(() => {
      if (!aborto.signal.aborted) setFotos({ ruta, token, archivos })
    })
    return () => {
      aborto.abort()
      Object.values(archivos).forEach(url => URL.revokeObjectURL(url))
    }
  }, [ruta, token, anuncio])
  return fotos?.ruta === ruta && fotos.token === token ? fotos.archivos : undefined
}

export function VistaPreviaAnuncio({ ruta, token, modo, alCerrar }: {
  ruta: string; token: string; modo: 'tarjeta' | 'detalle'; alCerrar: () => void
}) {
  const dialogo = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialogo.current?.showModal() }, [])
  const [estado, setEstado] = useState<{ ruta: string; token: string; datos?: AnuncioPublico }>()
  const actual = estado?.ruta === ruta && estado.token === token ? estado : undefined
  const fotos = useFotosPrivadas(ruta, token, actual?.datos)
  useEffect(() => {
    let vigente = true
    void solicitudPrivada<AnuncioPublico>(`${ruta}/vista-previa`, token).then(datos => {
      if (vigente) setEstado({ ruta, token, datos })
    }).catch(() => { if (vigente) setEstado({ ruta, token }) })
    return () => { vigente = false }
  }, [ruta, token])

  return <dialog className="market-dialog market-preview" ref={dialogo} aria-labelledby="market-preview-title"
    onClose={alCerrar} onKeyDown={e => {
      if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); dialogo.current?.close() }
    }}>
    <header className="market-preview-header">
      <div><h2 id="market-preview-title">Vista previa privada</h2><p>El estado de publicación se conserva.</p></div>
      <button type="button" className="button button-outline" onClick={() => dialogo.current?.close()}>Cerrar vista previa</button>
    </header>
    {actual ? actual.datos ? (modo === 'tarjeta'
      ? <TarjetaAnuncio anuncio={actual.datos} src={fotos?.[actual.datos.fotos[0]]} />
      : <CuerpoAnuncio anuncio={actual.datos} foto={id => fotos?.[id]} previa cargandoFotos={!fotos} />)
      : <p role="alert">No se pudo consultar la vista previa. Comprueba tu acceso.</p>
      : <p role="status">Preparando vista previa…</p>}
  </dialog>
}
