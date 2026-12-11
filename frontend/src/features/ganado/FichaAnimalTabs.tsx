import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

const etiquetas = {
  general: 'Resumen',
  sanidad: 'Sanidad',
  reproduccion: 'Reproducción',
  peso: 'Pesajes',
  genealogia: 'Genealogía',
  fotos: 'Fotografías',
  anuncios: 'Anuncios',
} as const

export type SeccionFicha = keyof typeof etiquetas

export function FichaAnimalTabs({ sugerida, contenido, alSeleccionar }: {
  sugerida: SeccionFicha
  contenido: Partial<Record<SeccionFicha, ReactNode>>
  alSeleccionar?: (seccion: SeccionFicha) => void
}) {
  const id = useId()
  const [seleccion, setSeleccion] = useState({ sugerida, activa: sugerida })
  const [visitadas, setVisitadas] = useState<SeccionFicha[]>([])
  const opciones = (Object.keys(etiquetas) as SeccionFicha[]).filter(clave => contenido[clave] !== undefined)
  const candidata = seleccion.sugerida === sugerida ? seleccion.activa : sugerida
  const activa = opciones.includes(candidata) ? candidata : 'general'

  const tira = useRef<HTMLDivElement>(null)
  const [borde, setBorde] = useState<'inicio' | 'medio' | 'fin' | null>(null)
  const medir = useCallback(() => {
    const barra = tira.current
    if (!barra) return
    const recorrido = barra.scrollWidth - barra.clientWidth
    setBorde(recorrido <= 1 ? null : barra.scrollLeft <= 1 ? 'inicio' : recorrido - barra.scrollLeft <= 1 ? 'fin' : 'medio')
  }, [])

  useEffect(() => {
    const barra = tira.current
    if (!barra) return
    medir()
    const observador = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(medir)
    observador?.observe(barra)
    for (const pestana of barra.children) observador?.observe(pestana)
    return () => observador?.disconnect()
  }, [medir, opciones.length])


  useEffect(() => {
    setVisitadas(previas => previas.includes(activa) ? previas : [...previas, activa])
    alSeleccionar?.(activa)
  }, [activa, alSeleccionar])

  function navegar(evento: KeyboardEvent<HTMLButtonElement>, posicion: number) {
    const siguiente = {
      ArrowLeft: (posicion + opciones.length - 1) % opciones.length,
      ArrowRight: (posicion + 1) % opciones.length,
      Home: 0,
      End: opciones.length - 1,
    }[evento.key]
    if (siguiente === undefined) return
    evento.preventDefault()
    const destino = opciones[siguiente]
    setSeleccion({ sugerida, activa: destino })
    document.getElementById(`${id}-tab-${destino}`)?.focus()
  }

  return (
    <>
      {borde && <p className="ficha-tabs-ayuda" aria-hidden="true">
        <span>{borde !== 'inicio' ? '←' : ''}</span>
        Desliza para ver más secciones
        <span>{borde !== 'fin' ? '→' : ''}</span>
      </p>}
      <div className="animal-tabs" role="tablist" aria-label="Secciones de la ficha" ref={tira} onScroll={medir}>
        {opciones.map((clave, i) => (
          <button type="button" role="tab" key={clave} id={`${id}-tab-${clave}`}
            aria-selected={clave === activa} aria-controls={`${id}-panel-${clave}`}
            tabIndex={clave === activa ? 0 : -1} data-modulo={clave}
            onClick={() => setSeleccion({ sugerida, activa: clave })}
            onKeyDown={e => navegar(e, i)}>{etiquetas[clave]}</button>
        ))}
      </div>
      {opciones.map(clave => (
        <div key={clave} role="tabpanel" id={`${id}-panel-${clave}`}
          aria-labelledby={`${id}-tab-${clave}`} hidden={clave !== activa} tabIndex={0}>
          {(clave === activa || visitadas.includes(clave)) && <div data-modulo={clave}>{contenido[clave]}</div>}
        </div>
      ))}
    </>
  )
}
