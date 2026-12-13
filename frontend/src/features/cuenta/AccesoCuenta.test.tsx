import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AccesoCuenta } from './AccesoCuenta'
import {
  cerrarSesionRemota,
  ErrorSesion,
  iniciarSesion,
  renovarSesionControlada,
  type SesionActiva,
} from './sesionApi'
import { bloquearContextosOfflineUsuario } from '../../offline/registroAnimalesOffline'

vi.mock('./sesionApi', async importOriginal => {
  const original = await importOriginal<typeof import('./sesionApi')>()
  return {
    ...original,
    iniciarSesion: vi.fn(),
    renovarSesionControlada: vi.fn(),
    cerrarSesionRemota: vi.fn(),
  }
})

vi.mock('../../offline/registroAnimalesOffline', () => ({
  bloquearContextosOfflineUsuario: vi.fn(),
}))

const sesion = {
  usuarioId: 'usuario-1',
  correo: 'productora@ejemplo.com',
  estado: 'ACTIVO' as const,
  accessToken: 'jwt-solo-memoria',
  expiresAt: '2099-11-17T22:00:00Z',
}

function AccesoControlado() {
  const [sesionActual, setSesionActual] = useState<SesionActiva | null>(null)
  return <AccesoCuenta sesion={sesionActual} onSesionChange={setSesionActual} />
}

function renderAcceso() {
  return render(<AccesoControlado />)
}

async function esperarFormulario() {
  return screen.findByRole('textbox', { name: 'Correo electrónico' })
}

function completarFormulario() {
  fireEvent.change(screen.getByRole('textbox', { name: 'Correo electrónico' }), {
    target: { value: 'productora@ejemplo.com' },
  })
  fireEvent.change(screen.getByLabelText('Contraseña'), {
    target: { value: 'contraseña-sintética-segura' },
  })
}

describe('Acceso de cuenta', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    vi.mocked(renovarSesionControlada).mockRejectedValue(new ErrorSesion('sesion'))
    vi.mocked(cerrarSesionRemota).mockResolvedValue()
    vi.mocked(iniciarSesion).mockReset()
    vi.mocked(bloquearContextosOfflineUsuario).mockReset().mockResolvedValue(1)
  })

  it('muestra el formulario sin error cuando no existe una sesión que restaurar', async () => {
    renderAcceso()

    expect(await esperarFormulario()).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('no inventa el correo cuando me restaura únicamente id y estado', async () => {
    vi.mocked(renovarSesionControlada).mockResolvedValue({ ...sesion, correo: undefined })
    renderAcceso()

    expect(await screen.findByText('Cuenta verificada')).toBeInTheDocument()
    expect(screen.queryByText('productora@ejemplo.com')).not.toBeInTheDocument()
  })

  it('inicia sesión, muestra el correo y mantiene Mi ganado pendiente', async () => {
    vi.mocked(iniciarSesion).mockResolvedValue(sesion)
    renderAcceso()
    await esperarFormulario()
    completarFormulario()

    fireEvent.click(screen.getByRole('button', { name: /Iniciar sesión/ }))

    expect(await screen.findByText('productora@ejemplo.com')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Mi cuenta' })).toBeInTheDocument()
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
  })

  it('muestra el mismo error comprensible para credenciales inválidas', async () => {
    vi.mocked(iniciarSesion).mockRejectedValue(new ErrorSesion('credenciales'))
    renderAcceso()
    await esperarFormulario()
    completarFormulario()

    fireEvent.click(screen.getByRole('button', { name: /Iniciar sesión/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El correo o la contraseña no son válidos.',
    )
  })

  it('cierra la sesión local y remota', async () => {
    vi.mocked(renovarSesionControlada).mockResolvedValue(sesion)
    renderAcceso()
    expect(await screen.findByText('productora@ejemplo.com')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    await waitFor(() => expect(cerrarSesionRemota).toHaveBeenCalledOnce())
    expect(bloquearContextosOfflineUsuario).toHaveBeenCalledWith(sesion.usuarioId)
    expect(await esperarFormulario()).toBeInTheDocument()
    expect(localStorage.length).toBe(0)
  })

  it('descarta una renovación tardía después del cierre y un nuevo acceso', async () => {
    let entregar!: (resultado: SesionActiva) => void
    vi.mocked(renovarSesionControlada).mockClear()
      .mockResolvedValueOnce({ ...sesion, expiresAt: new Date().toISOString() })
      .mockReturnValueOnce(new Promise(resolve => { entregar = resolve }))
    const nueva = { ...sesion, usuarioId: 'usuario-2', correo: 'segunda@example.invalid' }
    vi.mocked(iniciarSesion).mockResolvedValue(nueva)
    renderAcceso()
    await screen.findByText(sesion.correo)
    await waitFor(() => expect(renovarSesionControlada).toHaveBeenCalledTimes(2))

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    await esperarFormulario()
    completarFormulario()
    fireEvent.click(screen.getByRole('button', { name: /Iniciar sesión/ }))
    await screen.findByText(nueva.correo)

    await act(async () => entregar(sesion))
    expect(screen.getByText(nueva.correo)).toBeInTheDocument()
    expect(screen.queryByText(sesion.correo)).not.toBeInTheDocument()
  })

  it('cierra el acceso local si una renovación corresponde a otra identidad', async () => {
    vi.mocked(renovarSesionControlada)
      .mockResolvedValueOnce({ ...sesion, expiresAt: new Date().toISOString() })
      .mockResolvedValueOnce({ ...sesion, usuarioId: 'usuario-2' })
    renderAcceso()
    expect(await esperarFormulario()).toBeInTheDocument()
    expect(bloquearContextosOfflineUsuario).toHaveBeenCalledWith(sesion.usuarioId)
    expect(screen.queryByText(sesion.correo)).not.toBeInTheDocument()
  })

  it('continúa el cierre al recargar aun cuando el bloqueo offline siga en curso', async () => {
    vi.mocked(renovarSesionControlada).mockResolvedValue(sesion)
    vi.mocked(bloquearContextosOfflineUsuario).mockReturnValueOnce(new Promise(() => {}))
    const vista = renderAcceso()
    await screen.findByText(sesion.correo)

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    expect(cerrarSesionRemota).not.toHaveBeenCalled()
    vista.unmount()
    renderAcceso()

    expect(await esperarFormulario()).toBeInTheDocument()
    expect(cerrarSesionRemota).toHaveBeenCalledOnce()
    expect(renovarSesionControlada).toHaveBeenCalledOnce()
    expect(localStorage.length).toBe(0)
  })

  it('bloquea localmente y conserva solo una marca no secreta si falla el cierre remoto', async () => {
    vi.mocked(renovarSesionControlada).mockResolvedValue(sesion)
    vi.mocked(cerrarSesionRemota).mockRejectedValue(new ErrorSesion('conexion'))
    renderAcceso()
    await screen.findByText('productora@ejemplo.com')

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Cierre remoto pendiente')
    expect(localStorage.getItem('ganadoconecta:salida-remota-pendiente')).toBe('1')
    expect(JSON.stringify(localStorage)).not.toContain('jwt-solo-memoria')
  })

  it('informa un error de conexión sin duplicar el envío', async () => {
    let rechazar: ((error: unknown) => void) | undefined
    vi.mocked(iniciarSesion).mockReturnValue(new Promise((_, reject) => { rechazar = reject }))
    renderAcceso()
    await esperarFormulario()
    completarFormulario()

    const boton = screen.getByRole('button', { name: /Iniciar sesión/ })
    fireEvent.click(boton)
    fireEvent.submit(boton.closest('form')!)
    expect(iniciarSesion).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: /Iniciando sesión/ })).toBeDisabled()

    rechazar?.(new ErrorSesion('conexion'))
    expect(await screen.findByRole('alert')).toHaveTextContent('No fue posible conectar')
  })
})
