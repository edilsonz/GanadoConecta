import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { EdicionFicha } from './FichaAvanzada'
import { ErrorAnimal, type Animal } from './animalesApi'
import { actualizarFicha, animalDeRuta, rutaFicha } from './gestionFichaApi'

vi.mock('./gestionFichaApi', async importar => ({
  ...await importar<typeof import('./gestionFichaApi')>(),
  actualizarFicha: vi.fn(),
}))

const animalId = '2320f763-b6f9-4b8b-8579-ea1de27aff9a'
const acceso = { ganaderiaId: 'g', animalId, token: 'token-sintetico-no-utilizable' }
const animal: Animal = { animalId, ganaderiaId: 'g', sexo: 'HEMBRA', nombre: 'Inti', categoria: 'VACA',
  areteFrente: null, areteReverso: null, coloresIdentificacionTextil: null, ubicacionIdentificacionTextil: null,
  raza: null, fechaNacimiento: null, nacimientoEstimado: null, observaciones: null,
  estado: 'ACTIVO', version: 3, creadoEn: '2026-01-01T00:00:00Z' }

it('conserva el borrador ante un conflicto y requiere revisión antes de guardar', async () => {
  vi.mocked(actualizarFicha).mockRejectedValueOnce(new ErrorAnimal('conflicto'))
  const confirmado = vi.fn()
  render(<EdicionFicha acceso={acceso} animal={animal} cerrar={vi.fn()} confirmado={confirmado} onError={vi.fn()} conectado />)
  const dialogo = within(screen.getByRole('dialog'))
  const nombre = dialogo.getByRole('textbox', { name: 'Nombre' })
  fireEvent.change(nombre, { target: { value: 'Inti de Ayacucho' } })
  fireEvent.click(dialogo.getByRole('button', { name: 'Guardar cambios' }))
  expect(await dialogo.findByRole('alert')).toHaveTextContent('Otra sesión cambió la ficha')
  expect(nombre).toHaveValue('Inti de Ayacucho')
  expect(dialogo.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()
  expect(actualizarFicha).toHaveBeenCalledWith(acceso, 3, expect.objectContaining({ nombre: 'Inti de Ayacucho' }))
  expect(confirmado).not.toHaveBeenCalled()
})

it('deja visible el formulario sin permitir guardar sin conexión', () => {
  render(<EdicionFicha acceso={acceso} animal={animal} cerrar={vi.fn()} confirmado={vi.fn()} onError={vi.fn()} conectado={false} />)
  expect(screen.getByRole('status')).toHaveTextContent('Necesitas conexión')
  expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()
})

it('acepta únicamente un identificador local opaco en la ruta de ficha', () => {
  expect(animalDeRuta(rutaFicha(animalId))).toBe(animalId)
  expect(animalDeRuta('#animal/' + animalId + '?access_token=valor')).toBeUndefined()
  expect(animalDeRuta('https://externo.invalid/#animal/' + animalId)).toBeUndefined()
})
