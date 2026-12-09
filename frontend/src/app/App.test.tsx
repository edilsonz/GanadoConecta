import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { useEstadoConexion } from '../pwa/PwaEstado'

vi.mock('../features/cuenta/AccesoCuenta', () => ({
  AccesoCuenta: () => <section aria-label="Acceso de cuenta" />,
}))

vi.mock('../features/ganaderias/GanaderiasPanel', () => ({
  GanaderiasPanel: () => <section aria-label="GanaderÃ­as" />,
}))

vi.mock('../pwa/PwaEstado', () => ({
  useEstadoConexion: vi.fn(() => true),
  PwaEstado: () => <aside aria-label="Estado PWA" />,
  AccesoOfflineSeguro: () => <section aria-label="Acceso offline seguro" />,
}))

vi.mock('../features/catalogo/CatalogoPanel', () => ({
  CatalogoPanel: () => <section aria-label="Catálogo público" />,
}))

function mockHealth(status = 'UP', ok = true) {
  const fetchMock = vi.fn().mockResolvedValue({ ok, json: async () => ({ status }) })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('Inicio de GanadoConecta', () => {
  beforeEach(() => {
    vi.mocked(useEstadoConexion).mockReturnValue(true)
    window.history.replaceState(null, '', '/')
  })
  afterEach(() => vi.unstubAllEnvs())

  it('muestra el inicio público y reserva el espacio de ganadería a una sesión', async () => {
    mockHealth()
    render(<App />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Todo conectado.')
    expect(screen.queryByRole('link', { name: 'Mi ganadería' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Catálogo público' })).toHaveAttribute('href', '#catalogo')
    expect(screen.queryByRole('textbox', { name: 'Correo electrónico' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'GanadoConecta, inicio' })).toHaveAttribute('href', '#inicio')
    expect(screen.getByRole('img', { name: 'Ilustración de ganado vacuno en un pastizal andino' }))
      .toHaveAttribute('srcset', expect.stringMatching(/ganado-andino-640\.webp 640w.*ganado-andino-1280\.webp 1280w/))
    expect(screen.queryByRole('link', { name: 'Fotografía de Karsten Würth' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Crear mi cuenta' })).toHaveAttribute('href', '#crear-cuenta')
    expect(await screen.findByText('Conexión con el servicio disponible')).toBeInTheDocument()
  })

  it('muestra acceso y registro en rutas independientes y enfoca el contenido', () => {
    mockHealth()
    render(<App />)
    const abrir = (hash: string) => act(() => {
      window.history.replaceState(null, '', hash)
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    abrir('#iniciar-sesion')
    expect(screen.getByRole('region', { name: 'Acceso de cuenta' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Crear cuenta' })).not.toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveFocus()
    abrir('#crear-cuenta')
    expect(screen.getByRole('heading', { name: 'Crear cuenta' })).toBeVisible()
    expect(screen.getByRole('textbox', { name: 'Correo electrónico' })).toBeVisible()
    expect(screen.queryByRole('region', { name: 'Acceso de cuenta' })).not.toBeInTheDocument()
  })

  it('respeta la vista de registro deshabilitado incluso con un enlace directo', () => {
    vi.stubEnv('VITE_REGISTRO_PUBLICO', 'false')
    window.history.replaceState(null, '', '#crear-cuenta')
    mockHealth()
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Registro cerrado' })).toBeVisible()
    expect(screen.queryByRole('textbox', { name: 'Correo electrónico' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Crear cuenta' })).not.toBeInTheDocument()
  })

  it('separa el catálogo del inicio y la cuenta', async () => {
    mockHealth()
    render(<App />)
    act(() => {
      window.history.replaceState(null, '', '#catalogo')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(await screen.findByRole('region', { name: 'Catálogo público' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Crear cuenta' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Catálogo público' })).toHaveAttribute('aria-current', 'page')
  })

  it('representa un fallo de red sin inventar conexión y permite comprobar otra vez', async () => {
    const comprobarSalud = vi.fn().mockRejectedValueOnce(new Error('Red no disponible'))
      .mockResolvedValue({ ok: true, json: async () => ({ status: 'UP' }) })
    const fetchMock = vi.fn((url: string) => url.endsWith('/api/health')
      ? comprobarSalud()
      : Promise.resolve({ ok: true, json: async () => ({ cuentas: false, registro: true }) }))
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)
    expect(await screen.findByText('No se pudo comprobar la conexión')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Comprobar de nuevo/ }))
    expect(await screen.findByText('Conexión con el servicio disponible')).toBeInTheDocument()
    expect(comprobarSalud).toHaveBeenCalledTimes(2)
  })

  it('no trata un HTTP fallido como conexión disponible', async () => {
    mockHealth('UP', false)
    render(<App />)
    expect(await screen.findByText('No se pudo comprobar la conexión')).toBeInTheDocument()
  })

  it('no trata un servicio DOWN como disponible', async () => {
    mockHealth('DOWN')
    render(<App />)
    expect(await screen.findByText('No se pudo comprobar la conexión')).toBeInTheDocument()
  })

  it('rechaza una respuesta de salud inesperada', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ detalle: 'sin estado' }) }))
    render(<App />)
    expect(await screen.findByText('No se pudo comprobar la conexión')).toBeInTheDocument()
  })

  it('sin conexión y sin sesión muestra la barrera segura y oculta flujos privados', () => {
    vi.mocked(useEstadoConexion).mockReturnValue(false)
    mockHealth()

    render(<App />)

    expect(screen.getByRole('region', { name: 'Acceso offline seguro' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Acceso de cuenta' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Crear cuenta' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Crear mi cuenta' })).not.toBeInTheDocument()
  })
})
