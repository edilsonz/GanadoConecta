import { rutaFicha } from '../ganado/gestionFichaApi'
import type { Genealogia } from './genealogiaApi'

function Nodo({ etiqueta, animal }: { etiqueta: string; animal?: { animalId: string; nombre: string | null } }) {
  return <div className="gc-nodo-parentesco" data-conocido={Boolean(animal)}>
    <span>{etiqueta}</span>
    {animal ? <a href={rutaFicha(animal.animalId)}>{animal.nombre || 'Animal sin nombre'}</a> : <strong>Sin registro</strong>}
  </div>
}

export function ArbolFamiliar({ datos, nombre }: { datos: Genealogia; nombre: string }) {
  const { animalId, ascendencia, descendencia } = datos
  const tipos = ['MADRE', 'PADRE'] as const
  function familiar(hijoId: string | undefined, nivel: number, relacion: typeof tipos[number]) {
    if (!hijoId) return undefined
    return ascendencia.find(a => (a.hijoId ?? (nivel === 1 ? animalId : undefined)) === hijoId
      && a.nivel === nivel && a.relacion === relacion)
  }

  return <section className="ficha-arbol" aria-label="Árbol de parentescos">
    <h5>Árbol familiar</h5>
    <div className="gc-arbol-marco" tabIndex={0} role="region" aria-label="Diagrama genealógico desplazable">
      <div className="gc-arbol-diagrama">
        <div className="gc-arbol-ramas">
          {tipos.map((tipo, indice) => {
            const padre = familiar(animalId, 1, tipo)
            return <div className="gc-arbol-rama" key={tipo}>
              <div className="gc-arbol-pareja">
                <Nodo etiqueta={indice === 0 ? 'Abuela materna' : 'Abuela paterna'} animal={familiar(padre?.animalId, 2, 'MADRE')}/>
                <Nodo etiqueta={indice === 0 ? 'Abuelo materno' : 'Abuelo paterno'} animal={familiar(padre?.animalId, 2, 'PADRE')}/>
              </div>
              <Nodo etiqueta={tipo === 'MADRE' ? 'Madre' : 'Padre'} animal={padre}/>
            </div>
          })}
        </div>
        <div className="gc-nodo-parentesco gc-arbol-centro" data-conocido="true">
          <span>Animal seleccionado</span><strong>{nombre}</strong>
        </div>
        <div className="gc-arbol-crias">
          {descendencia.length ? descendencia.map(d => <Nodo key={d.animalId} etiqueta="Cría directa" animal={d}/>)
            : <Nodo etiqueta="Descendencia directa"/>}
        </div>
      </div>
    </div>
  </section>
}
