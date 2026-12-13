import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { FichaAnimalTabs } from './FichaAnimalTabs'

it('abre el panel sugerido, navega por teclado y conserva el borrador al volver', () => {
  render(<FichaAnimalTabs sugerida="sanidad" contenido={{
    general: <p>Identificación</p>,
    sanidad: <label>Observaciones<input /></label>,
    peso: <p>Pesos registrados</p>,
  }} />)

  const sanidad = screen.getByRole('tab', { name: 'Sanidad' })
  const peso = screen.getByRole('tab', { name: 'Pesajes' })
  expect(sanidad).toHaveAttribute('aria-selected', 'true')
  expect(screen.queryByText('Pesos registrados')).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Observaciones'), { target: { value: 'Borrador' } })
  fireEvent.keyDown(sanidad, { key: 'ArrowRight' })
  expect(peso).toHaveFocus()
  expect(screen.getByRole('tabpanel', { name: 'Pesajes' })).toHaveTextContent('Pesos registrados')
  expect(screen.queryByRole('textbox', { name: 'Observaciones' })).not.toBeInTheDocument()
  fireEvent.keyDown(peso, { key: 'ArrowLeft' })
  expect(screen.getByRole('textbox', { name: 'Observaciones' })).toHaveValue('Borrador')
  expect(screen.queryByRole('tab', { name: 'Anuncios' })).not.toBeInTheDocument()
})

it('indica el sentido de desplazamiento solo si quedan pestañas fuera de vista', () => {
  const { container } = render(<FichaAnimalTabs sugerida="general" contenido={{
    general: <p>Resumen del animal</p>,
    genealogia: <p>Árbol</p>,
  }} />)
  const tabs = screen.getByRole('tablist')
  Object.defineProperties(tabs, {
    clientWidth: { value: 200, configurable: true },
    scrollWidth: { value: 300, configurable: true },
  })
  fireEvent.scroll(tabs, { target: { scrollLeft: 0 } })
  const ayuda = () => container.querySelector('.ficha-tabs-ayuda')
  expect(ayuda()).toHaveTextContent('Desliza para ver más secciones')
  expect(ayuda()?.firstElementChild).toBeEmptyDOMElement()
  expect(ayuda()?.lastElementChild).toHaveTextContent('→')
  fireEvent.scroll(tabs, { target: { scrollLeft: 100 } })
  expect(ayuda()?.firstElementChild).toHaveTextContent('←')
  expect(ayuda()?.lastElementChild).toBeEmptyDOMElement()
  Object.defineProperty(tabs, 'scrollWidth', { value: 200, configurable: true })
  fireEvent.scroll(tabs)
  expect(container.querySelector('.ficha-tabs-ayuda')).toBeNull()
})
