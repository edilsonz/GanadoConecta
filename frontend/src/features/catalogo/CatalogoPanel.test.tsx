import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useSyncExternalStore } from 'react'
import { CatalogoPanel } from './CatalogoPanel'
import { buscarCatalogo, consultarDetalle, consultarSeleccion } from './catalogoApi'
import { ErrorSolicitudPrivada } from '../../shared/api/solicitudPrivada'

vi.mock(import('./catalogoApi'), async original => ({
  ...await original(), buscarCatalogo: vi.fn(), consultarDetalle: vi.fn(), consultarSeleccion: vi.fn(),
}))

const anuncio = { id:'d10fef16-38d6-48e8-af1f-cd44b35225c8', titulo:'Anuncio sintético',
  caracteristicas:'Descripción pública', ubicacionGeneral:'Lima', precioPen:120, sexo:'HEMBRA' as const,
  fotos:[], genealogia:[] }

function escuchar(cambio: () => void) {
  window.addEventListener('hashchange', cambio)
  return () => window.removeEventListener('hashchange', cambio)
}
function Vista() {
  return <CatalogoPanel hash={useSyncExternalStore(escuchar, () => window.location.hash)} />
}
function abrir(hash = '#catalogo') {
  window.history.replaceState(null, '', hash)
  render(<Vista />)
}
function seguir(enlace: HTMLElement) {
  window.location.hash = enlace.getAttribute('href') ?? '#catalogo'
}

it('filtra resultados públicos y conserva los filtros al abrir el detalle', async () => {
  vi.mocked(buscarCatalogo).mockResolvedValue({ items:[anuncio], siguientePagina:2, total:21 })
  vi.mocked(consultarDetalle).mockResolvedValue({ anuncio, relacionados:[] })
  abrir()
  expect(await screen.findByText('21 anuncios')).toBeInTheDocument()
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Lima' } })
  fireEvent.click(screen.getByRole('button', { name:'Buscar' }))
  await waitFor(() => expect(screen.getByRole('link', { name:'Siguiente' })).toHaveAttribute('href','#catalogo?q=Lima&pagina=2'))
  seguir(screen.getByRole('link', { name:'Siguiente' }))
  expect(await screen.findByText('Página 2')).toBeInTheDocument()
  seguir(screen.getByRole('link', { name:anuncio.titulo }))
  expect(await screen.findByRole('heading', { name:anuncio.titulo, level:1 })).toBeInTheDocument()
  expect(screen.getByRole('link',{name:/volver/i})).toHaveAttribute('href','#catalogo?q=Lima&pagina=2')
  expect(screen.getByText('Sin fotografía del animal')).toBeInTheDocument()
})

it('diferencia catálogo vacío, fallo de consulta y un detalle retirado', async () => {
  vi.mocked(buscarCatalogo).mockResolvedValueOnce({ items:[], total:0 })
    .mockRejectedValueOnce(new Error('Red no disponible'))
  vi.mocked(consultarDetalle).mockRejectedValue(new ErrorSolicitudPrivada(404))
  abrir()
  expect(await screen.findByText('0 anuncios')).toBeInTheDocument()
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Lima' } })
  fireEvent.click(screen.getByRole('button', { name:'Buscar' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo consultar el catálogo')
  window.location.hash = `#catalogo/${anuncio.id}`
  expect(await screen.findByText('Este anuncio no está disponible.')).toHaveAttribute('role','alert')
})

it('vuelve a comprobar la vigencia al comparar y permite quitar una publicación retirada', async () => {
  vi.mocked(buscarCatalogo).mockResolvedValue({ items:[anuncio], total:1 })
  vi.mocked(consultarSeleccion).mockResolvedValue([])
  abrir()
  fireEvent.click(await screen.findByRole('button',{name:'Comparar'}))
  seguir(screen.getByRole('link',{name:'Comparador (1)'}))
  await screen.findByRole('columnheader', { name:/Anuncio no disponible/ })
  const tarjeta = screen.getByRole('table')
  expect(within(tarjeta).queryByText(anuncio.titulo)).not.toBeInTheDocument()
  fireEvent.click(within(tarjeta).getByRole('button',{name:/Quitar de comparación/}))
  expect(await screen.findByText(/Selecciona anuncios/)).toBeInTheDocument()
})

it('compara tres anuncios por atributo, trata el texto como literal y limpia toda la selección', async () => {
  const items = [
    { ...anuncio, titulo: '<b>Luna</b>', caracteristicas: '<em>Texto de la ganadería</em>' },
    { ...anuncio, id: 'a4f23576-acd8-4bb4-8755-abe5c30278c2', titulo: 'Mora', raza: 'Simental' },
    { ...anuncio, id: 'a7b83ac4-c1ce-45f1-8c18-c5aa1ff11f3e', titulo: 'Nube', raza: 'Criollo' },
  ]
  vi.mocked(buscarCatalogo).mockResolvedValue({ items, total:3 })
  vi.mocked(consultarSeleccion).mockResolvedValue(items)
  abrir()
  await screen.findByText('<b>Luna</b>')
  expect(screen.queryByText('Luna', { exact: true })).not.toBeInTheDocument()
  for (const b of screen.getAllByRole('button', { name: 'Comparar' })) fireEvent.click(b)
  seguir(screen.getByRole('link', { name:'Comparador (3)' }))
  const tabla = await screen.findByRole('table', { name: /Comparación/ })
  expect(within(tabla).getAllByRole('columnheader')).toHaveLength(4)
  const raza = within(tabla).getByRole('row', { name:/Raza/ })
  expect(within(raza).getByRole('rowheader', { name:'Raza' })).toBeVisible()
  expect(within(tabla).getByText('<em>Texto de la ganadería</em>')).toBeVisible()
  expect(within(raza).getByRole('cell', { name:'Sin informar' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name:'Limpiar comparación' }))
  expect(await screen.findByText(/Selecciona anuncios/)).toBeInTheDocument()
})
