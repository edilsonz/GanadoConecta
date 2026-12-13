import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cuentaApi } from './cuentasApi'
import { RutasCuenta } from './RutasCuenta'

vi.mock('./cuentasApi', async importar => ({
  ...await importar<typeof import('./cuentasApi')>(),
  cuentaApi: vi.fn(),
}))

function navegar(hash: string) {
  window.history.replaceState(null, '', hash)
  window.dispatchEvent(new Event('hashchange'))
}

describe('confirmación de correo', () => {
  afterEach(() => {
    navegar('#inicio')
    vi.mocked(cuentaApi).mockReset()
  })

  it('elige Mi cuenta al verificar con una sesión vigente', async () => {
    navegar('#verificar-correo?token=' + 'a'.repeat(43))
    vi.mocked(cuentaApi).mockResolvedValue(undefined)
    render(<RutasCuenta ruta="#verificar-correo" tokenSesion="acceso-sintetico" alRevocarSesiones={vi.fn()} />)

    expect(window.location.hash).toBe('#verificar-correo')
    fireEvent.click(screen.getByRole('button', { name: 'Verificar mi correo' }))
    expect(await screen.findByRole('link', { name: 'Ir a Mi cuenta' })).toHaveAttribute('href', '#mi-cuenta')
    expect(screen.queryByRole('link', { name: 'Iniciar sesión' })).not.toBeInTheDocument()
  })

  it('descarta el token retirado cuando el usuario abandona la ruta', () => {
    navegar('#verificar-correo?token=' + 'b'.repeat(43))
    navegar('#inicio')
    navegar('#verificar-correo')
    render(<RutasCuenta ruta="#verificar-correo" alRevocarSesiones={vi.fn()} />)

    expect(screen.getByRole('heading', { name: 'Enlace no disponible' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Verificar mi correo' })).not.toBeInTheDocument()
  })
})
