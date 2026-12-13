import { useEffect, useState } from 'react'
import type { Animal } from '../ganado/animalesApi'
import { ErrorReproduccion } from './reproduccionApi'
import { ArbolFamiliar } from './ArbolFamiliar'
import { consultarGenealogia, corregirParentesco, type Genealogia, type TipoParentesco } from './genealogiaApi'

type Props = {
  ganaderiaId: string
  animal: Animal
  animales: Animal[]
  accessToken: string
  puedeEscribir: boolean
  onSesionInvalida: () => void
}

export function GenealogiaPanel({ ganaderiaId, animal, animales, accessToken, puedeEscribir, onSesionInvalida }: Props) {
  const [datos, setDatos] = useState<Genealogia>()
  const [estado, setEstado] = useState<'carga' | 'listo' | 'error'>('carga')
  const [mensaje, setMensaje] = useState('')
  const [enviando, setEnviando] = useState(false)
  const animalId = animal.animalId

  async function cargar() {
    setEstado('carga')
    try {
      setDatos(await consultarGenealogia(ganaderiaId, animalId, accessToken))
      setEstado('listo')
    } catch (error) {
      setEstado('error')
      if (error instanceof ErrorReproduccion && error.tipo === 'sesion') onSesionInvalida()
    }
  }

  useEffect(() => { void cargar() }, [ganaderiaId, animalId, accessToken])

  async function cambiar(tipo: TipoParentesco, id: string) {
    setEnviando(true)
    setMensaje('')
    try {
      await corregirParentesco(ganaderiaId, animalId, accessToken, tipo, id || null, crypto.randomUUID())
      setMensaje('Parentesco actualizado con trazabilidad.')
      await cargar()
    } catch (error) {
      const tipoError = error instanceof ErrorReproduccion ? error.tipo : 'temporal'
      setMensaje(tipoError === 'validacion' ? 'No es posible establecer ese parentesco.'
        : tipoError === 'permiso' ? 'No tienes permiso vigente.'
          : tipoError === 'conflicto' ? 'La corrección entra en conflicto.' : 'No se pudo confirmar la corrección.')
      if (tipoError === 'sesion') onSesionInvalida()
    } finally { setEnviando(false) }
  }

  const nombre = (id: string, guardado: string | null) =>
    guardado || animales.find(a => a.animalId === id)?.nombre || 'Animal sin nombre'

  function selector(tipo: TipoParentesco) {
    const hembra = tipo === 'MADRE'
    const actual = datos?.ascendencia.find(a => a.nivel === 1 && a.relacion === tipo)
    const opciones = animales.filter(a => a.animalId !== animalId && a.sexo === (hembra ? 'HEMBRA' : 'MACHO'))
    return <label className="form-field">{hembra ? 'Madre' : 'Padre'}
      <select disabled={enviando || estado !== 'listo'} value={actual?.animalId ?? ''} onChange={e => void cambiar(tipo, e.target.value)}>
        <option value="">No {hembra ? 'registrada' : 'registrado'}</option>
        {actual && !opciones.some(a => a.animalId === actual.animalId) &&
          <option value={actual.animalId}>{nombre(actual.animalId, actual.nombre)}</option>}
        {opciones.map(a => <option key={a.animalId} value={a.animalId}>{nombre(a.animalId, a.nombre)}</option>)}
      </select>
    </label>
  }

  return <section className="genealogy-panel" aria-label="Genealogía">
    <div className="animals-list-heading">
      <h4>Nacimiento y familia</h4>
      <button className="button button-outline" type="button" onClick={() => void cargar()}>Actualizar</button>
    </div>
    {estado === 'carga' && <p role="status">Consultando genealogía…</p>}
    {estado === 'error' && <p role="alert">No se pudo cargar la genealogía.</p>}
    {estado === 'listo' && datos && <>
      <ArbolFamiliar datos={datos} nombre={nombre(animalId, animal.nombre)} />
      <details><summary>Ver parentescos en lista</summary>
        <div className="genealogy-grid">
          <article><h5>Ascendencia</h5>
            {!datos.ascendencia.length ? <p>Progenitores no registrados.</p> : <ul>
              {datos.ascendencia.map((a, i) => <li key={a.animalId + '-' + i}>
                <strong>{a.nivel === 1 ? a.relacion === 'MADRE' ? 'Madre' : 'Padre' : 'Abuelo/a'}</strong>
                <span>{nombre(a.animalId, a.nombre)}</span>
              </li>)}
            </ul>}
          </article>
          <article><h5>Descendencia</h5>
            {!datos.descendencia.length ? <p>Sin descendencia registrada.</p> : <ul>
              {datos.descendencia.map(d => <li key={d.animalId}>
                <strong>Cría directa</strong><span>{nombre(d.animalId, d.nombre)}</span>
              </li>)}
            </ul>}
          </article>
        </div>
      </details>
    </>}
    {mensaje && <p role="status">{mensaje}</p>}
    {puedeEscribir && <div className="animal-form">
      <p>Selecciona progenitores conocidos.</p>
      <div className="animal-fields-grid">{selector('MADRE')}{selector('PADRE')}</div>
    </div>}
  </section>
}
