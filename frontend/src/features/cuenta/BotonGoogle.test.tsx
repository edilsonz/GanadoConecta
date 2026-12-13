import { StrictMode } from 'react'
import { render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { BotonGoogle } from './BotonGoogle'

afterEach(() => vi.unstubAllGlobals())

it('muestra la espera del servidor y no repite el desafío al renderizar la vista', async () => {
  vi.stubGlobal('google', { accounts: { id: { initialize: vi.fn(), renderButton: vi.fn() } } })
  const fetchApi = vi.fn(async (ruta: string) => ruta === '/api/v1/auth/csrf'
    ? Response.json({ token: 'csrf-de-prueba' })
    : Response.json({ codigo: 'LIMITE_SOLICITUDES' }, { status: 429, headers: { 'Retry-After': '142' } }))
  vi.stubGlobal('fetch', fetchApi)
  const vista = () => <StrictMode>
    <BotonGoogle clientId="cliente-de-prueba" intencion="ACCESO" onResultado={() => undefined}/>
  </StrictMode>

  const componente = render(vista())
  expect(await screen.findByRole('alert')).toHaveTextContent('Vuelve a intentarlo en 142 segundos.')
  componente.rerender(vista())
  expect(fetchApi.mock.calls.filter(([ruta]) => ruta === '/api/v1/auth/google/desafio')).toHaveLength(1)
})
