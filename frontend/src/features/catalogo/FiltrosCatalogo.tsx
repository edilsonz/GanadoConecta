import { useRef, useState } from 'react'
import { categoriasCatalogo } from './catalogoApi'

const campos = [['raza', 'Raza'], ['ubicacion', 'Ubicación general'], ['minimo', 'Precio mín. (S/)'],
  ['maximo', 'Precio máx. (S/)']] as const
const etiquetas: Record<string, string> = { categoria: 'Categoría', sexo: 'Sexo', q: 'Búsqueda',
  ...Object.fromEntries(campos) }

export function FiltrosCatalogo({ aplicados, consultar }: {
  aplicados: Record<string, string>; consultar: (valores: Record<string, string>) => void
}) {
  const [valores, setValores] = useState(aplicados)
  const [abierto, setAbierto] = useState(false)
  const [error, setError] = useState('')
  const botonFiltros = useRef<HTMLButtonElement>(null)
  const cambiar = (campo: string, valor: string) => {
    setValores(filtros => ({ ...filtros, [campo]: valor }))
    setError('')
  }
  const activos = Object.entries(aplicados).filter(([clave, valor]) => clave !== 'orden' && clave !== 'q' && valor)
  const cerrar = () => {
    setAbierto(false)
    botonFiltros.current?.focus()
  }

  return <form id="filtros-catalogo" className="market-filter-form" onSubmit={e => {
    e.preventDefault()
    if (valores.minimo && valores.maximo && Number(valores.minimo) > Number(valores.maximo)) {
      setAbierto(true)
      setError('El precio mínimo debe ser menor o igual al máximo.')
      return
    }
    setAbierto(false)
    consultar(valores)
  }}>
    <div className="market-search">
      <label htmlFor="market-query" className="market-sr">Buscar ganado</label>
      <input id="market-query" type="search" value={valores.q ?? ''} maxLength={120}
        placeholder="Buscar ganado" onChange={e => cambiar('q', e.target.value)} />
      <button type="submit" className="button button-primary">Buscar</button>
    </div>
    <div className="market-filter-toolbar">
      <button className="button button-outline market-filter-toggle" type="button" ref={botonFiltros}
        aria-expanded={abierto} aria-controls="market-filters-panel" onClick={() => setAbierto(!abierto)}>
        Filtros{activos.length > 0 ? ` (${activos.length})` : ''}
      </button>
      <label className="form-field market-sort"><span>Ordenar por</span><select value={valores.orden ?? 'RECIENTES'} onChange={e => {
        const orden = e.target.value
        cambiar('orden', orden)
        consultar({ ...aplicados, orden })
      }}>
        <option value="RECIENTES">Más recientes</option>
        <option value="PRECIO_ASC">Precio de menor a mayor</option>
        <option value="PRECIO_DESC">Precio de mayor a menor</option>
      </select></label>
    </div>
    <section className="market-filters" id="market-filters-panel" data-abierto={abierto} aria-labelledby="market-filters-title"
      onKeyDown={e => { if (abierto && e.key === 'Escape') { e.preventDefault(); cerrar() } }}>
      <h2 id="market-filters-title">Filtros</h2>
      {activos.length > 0 && <div className="market-actions market-active-filters" aria-label="Filtros activos">{activos.map(([clave, valor]) =>
        <button type="button" key={clave} className="market-chip-button" onClick={() => consultar({ ...aplicados, [clave]: '' })}
          aria-label={`Quitar ${etiquetas[clave]}: ${valor}`}>{etiquetas[clave]}: {valor} ×</button>)}
        <button type="button" className="button button-outline" onClick={() => consultar({ q: aplicados.q ?? '', orden: aplicados.orden ?? '' })}>
          Limpiar filtros</button>
      </div>}
      <div className="market-filter-fields">
        <label className="form-field">Categoría<select value={valores.categoria ?? ''} onChange={e => cambiar('categoria', e.target.value)}>
          <option value="">Todas</option>{categoriasCatalogo.map(c => <option key={c} value={c}>{c.charAt(0) + c.slice(1).toLowerCase()}</option>)}
        </select></label>
        <label className="form-field">Sexo<select value={valores.sexo ?? ''} onChange={e => cambiar('sexo', e.target.value)}>
          <option value="">Todos</option><option value="HEMBRA">Hembra</option><option value="MACHO">Macho</option>
        </select></label>
        {campos.map(([clave, etiqueta]) => {
          const precio = clave === 'minimo' || clave === 'maximo'
          return <label className="form-field" key={clave}>{etiqueta}<input value={valores[clave] ?? ''}
            type={precio ? 'number' : 'text'} min={precio ? 0 : undefined} step={precio ? '0.01' : undefined}
            max={precio ? '9999999999.99' : undefined} maxLength={100} onChange={e => cambiar(clave, e.target.value)} /></label>
        })}
        {error && <p role="alert">{error}</p>}
        <button className="button button-primary">Aplicar filtros</button>
        <button type="button" className="button button-outline market-filter-toggle" onClick={cerrar}>Cerrar filtros</button>
      </div>
    </section>
  </form>
}
