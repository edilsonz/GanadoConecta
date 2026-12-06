import { useEffect, useId, useRef, useState } from 'react'

const formato = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 3 })
const dia = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const diaCompleto = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const breve = (f: string) => dia.format(new Date(f + 'T00:00:00Z'))
const detalle = (m: { fecha: string; kilos: number }) =>
  diaCompleto.format(new Date(m.fecha + 'T00:00:00Z')) + ' · ' + formato.format(m.kilos) + ' kg'

function escalaPeso(bajo: number, alto: number) {
  const margen = Math.max(1, (alto - bajo) * .15)
  const intervalo = (alto - bajo + margen * 2) / 4
  const magnitud = 10 ** Math.floor(Math.log10(intervalo))
  const paso = Math.max(1, ([1, 2, 5, 10].find(n => n * magnitud >= intervalo) ?? 10) * magnitud)
  const min = Math.max(0, Math.floor((bajo - margen) / paso) * paso)
  const max = Math.ceil((alto + margen) / paso) * paso
  const ticks = Array.from({ length: Math.round((max - min) / paso) + 1 }, (_, i) => min + i * paso)
  return { min, max, ticks }
}

export function GraficoPeso({ mediciones }: { mediciones: { id: string; kilos: number; fecha: string }[] }) {
  const id = useId()
  const [activo, setActivo] = useState<string>()
  const [tablaAbierta, setTablaAbierta] = useState(false)
  const [ancho, setAncho] = useState(550)
  const area = useRef<HTMLDivElement>(null)
  const tieneDatos = mediciones.length > 0
  useEffect(() => {
    if (!area.current || typeof ResizeObserver === 'undefined') return
    const observador = new ResizeObserver(([entrada]) => {
      setAncho(Math.max(230, Math.min(1000, Math.floor(entrada.contentRect.width))))
    })
    observador.observe(area.current)
    return () => observador.disconnect()
  }, [tieneDatos])
  if (!mediciones.length) return null

  const datos = [...mediciones].sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(-20)
  const alto = Math.max(...datos.map(m => m.kilos))
  const bajo = Math.min(...datos.map(m => m.kilos))
  const { min, max, ticks } = escalaPeso(bajo, alto)
  const primerDia = Date.parse(datos[0].fecha)
  const duracion = Date.parse(datos[datos.length - 1].fecha) - primerDia
  const derecha = ancho - 19
  const altoGrafico = Math.max(170, Math.min(260, Math.round(ancho * .36)))
  const base = altoGrafico - 33
  const y = (kilos: number) => base - (base - 25) * (kilos - min) / (max - min)
  const puntos = datos.map(m => ({ ...m,
    x: duracion ? 59 + (derecha - 59) * (Date.parse(m.fecha) - primerDia) / duracion : (59 + derecha) / 2,
    y: y(m.kilos),
  }))
  const seleccionado = puntos.find(m => m.id === activo)
  const linea = puntos.map(p => p.x + ',' + p.y).join(' ')
  return <figure className="grafico-peso">
    <div className="grafico-peso-area" ref={area}>
      <svg viewBox={`0 0 ${ancho} ${altoGrafico}`} width="100%" role="img" aria-labelledby={id + '-titulo'}>
        <title id={id + '-titulo'}>Evolución del peso en kilogramos</title>
        <defs><linearGradient id={id + '-area'} x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".17"/><stop offset="1" stopColor="currentColor" stopOpacity=".02"/>
        </linearGradient></defs>
        {ticks.map(k => <g key={k} aria-hidden="true">
          <line x1="59" x2={derecha} y1={y(k)} y2={y(k)}/>
          <text x="53" y={y(k) + 4} textAnchor="end">{formato.format(k)}</text>
        </g>)}
        <text x="16" y="13" aria-hidden="true">kg</text>
        {puntos.length > 1 && <polygon points={`${puntos[0].x},${base} ${linea} ${puntos.at(-1)!.x},${base}`} fill={'url(#' + id + '-area)'}/>}
        <polyline points={linea} fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round"/>
        {puntos.map(m => <circle key={m.id} cx={m.x} cy={m.y} r={activo === m.id ? 7 : 4.5}
          fill="white" stroke="currentColor" strokeWidth="2" tabIndex={0}
          aria-label={detalle(m)}
          onPointerEnter={() => setActivo(m.id)} onPointerLeave={() => setActivo(undefined)}
          onFocus={() => setActivo(m.id)} onBlur={() => setActivo(undefined)}>
          <title>{detalle(m)}</title>
        </circle>)}
        <text x={puntos[0].x} y={altoGrafico - 12} textAnchor={duracion ? 'start' : 'middle'}>{breve(datos[0].fecha)}</text>
        {duracion > 0 && <text x={derecha} y={altoGrafico - 12} textAnchor="end">{breve(datos.at(-1)!.fecha)}</text>}
      </svg>
      {seleccionado && <span className="grafico-peso-tooltip"
        style={{ left: Math.min(80, Math.max(20, seleccionado.x * 100 / ancho)) + '%', top: Math.max(0, (seleccionado.y - 28) * 100 / altoGrafico) + '%' }}>
        {detalle(seleccionado)}
      </span>}
    </div>
    <figcaption>{datos.length} {datos.length === 1 ? 'medición' : 'mediciones'} · Último peso <strong>{formato.format(datos.at(-1)!.kilos)} kg</strong></figcaption>
    <details className="grafico-peso-datos" onToggle={e => setTablaAbierta(e.currentTarget.open)}><summary>Ver datos del gráfico</summary>
      {tablaAbierta && <table className="workspace-table"><thead><tr><th scope="col">Fecha</th><th scope="col">Peso en kg</th></tr></thead>
        <tbody>{datos.map(m => <tr key={m.id}><td>{m.fecha}</td><td>{formato.format(m.kilos)}</td></tr>)}</tbody>
      </table>}
    </details>
  </figure>
}
