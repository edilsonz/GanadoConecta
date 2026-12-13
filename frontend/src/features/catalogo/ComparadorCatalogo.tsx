import { type AnuncioPublico, sol, urlFoto } from './catalogoApi'
import { FotoAnuncio } from './GaleriaAnuncio'
import { categoriaVisible, sexoVisible } from './PresentacionAnuncio'

const atributos: { nombre: string; valor: (a: AnuncioPublico) => string | undefined }[] = [
  { nombre: 'Precio', valor: a => sol.format(a.precioPen) },
  { nombre: 'Categoría', valor: a => categoriaVisible(a.categoria) },
  { nombre: 'Raza', valor: a => a.raza },
  { nombre: 'Sexo', valor: a => sexoVisible(a.sexo) },
  { nombre: 'Ubicación', valor: a => a.ubicacionGeneral },
  { nombre: 'Características', valor: a => a.caracteristicas },
]

export function ComparadorCatalogo({ anuncios, ids, detalle, quitar, limpiar }: {
  anuncios: (AnuncioPublico | null)[]; ids: string[]; detalle: (id: string) => string
  quitar: (id: string) => void; limpiar: () => void
}) {
  if (anuncios.length === 0) return <p className="market-message">Selecciona anuncios en el catálogo para compararlos.</p>
  return <div className="market-comparison">
    <div className="market-compare-toolbar">
      <p className="market-scroll-hint" id="comparacion-desplazamiento">Desliza la tabla para ver todos los animales.</p>
      <button type="button" className="button button-outline" onClick={limpiar}>Limpiar comparación</button>
    </div>
    <div className="market-compare" role="region" aria-label="Tabla comparativa deslizante" tabIndex={0}>
      <table>
        <caption className="market-sr">Comparación de hasta tres anuncios</caption>
        <thead><tr><th scope="col">Anuncio</th>{anuncios.map((a, i) =>
          <th key={ids[i]} scope="col">
            {a && <FotoAnuncio src={a.fotos[0] ? urlFoto(a.id, a.fotos[0]) : undefined} alt="" />}
            {a ? <a href={detalle(a.id)}>{a.titulo}</a> : 'Anuncio no disponible'}
            <button className="button button-outline" type="button"
              aria-label={a ? `Quitar de comparación: ${a.titulo}` : `Quitar de comparación: anuncio ${i + 1}`}
              onClick={() => quitar(ids[i])}>Quitar</button>
          </th>)}</tr></thead>
        <tbody>{atributos.map(({ nombre, valor }) => <tr key={nombre}><th scope="row">{nombre}</th>
          {anuncios.map((a, i) => <td key={ids[i]}>{a ? valor(a) || 'Sin informar' : '—'}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
  </div>
}
