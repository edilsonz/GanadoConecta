import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { CentroCuenta } from './CentroCuenta'
import type { PerfilCuenta } from './cuentasApi'

const perfil: PerfilCuenta = {
  usuarioId: 'usuario-sintetico',
  nombres: 'Rosa', apellidos: 'De prueba', telefono: null,
  correo: 'revision@example.invalid', correoVerificado: true,
  contrasenaLocal: true, googleVinculado: false, transicionHasta: null,
}

function centro(datos = perfil, claveInicialPorCorreo = false) {
  return render(<CentroCuenta perfil={datos} claveInicialPorCorreo={claveInicialPorCorreo} sesion={{
    usuarioId: perfil.usuarioId, correo: perfil.correo, estado: 'ACTIVO',
    accessToken: 'representacion-de-sesion', expiresAt: '2099-01-01T00:00:00Z',
  }} actualizar={vi.fn()} cerrar={vi.fn()}/>)
}

it('activa el guardado ante cambios y descarta los valores sin tocar el correo', () => {
  centro()
  const nombres = screen.getByRole('textbox', { name: 'Nombres' })
  const guardar = screen.getByRole('button', { name: 'Guardar perfil' })
  expect(guardar).toBeDisabled()
  fireEvent.change(nombres, { target: { value: 'Rosa Elena' } })
  expect(guardar).toBeEnabled()
  expect(screen.getByText(perfil.correo, { selector: '.centro-dato span' })).toBeVisible()
  expect(screen.queryByRole('textbox', { name: 'Correo electrónico' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios' }))
  expect(nombres).toHaveValue('Rosa')
  expect(guardar).toBeDisabled()
})

it('permite pedir el enlace de primera contraseña sin enviar un destinatario', async () => {
  const fetchApi = vi.fn(async (_ruta: string, _opciones?: RequestInit) => _ruta.endsWith('/csrf')
    ? Response.json({ token: 'csrf-de-prueba' }) : new Response(null, { status: 202 }))
  vi.stubGlobal('fetch', fetchApi)
  try {
    centro({ ...perfil, contrasenaLocal: false, googleVinculado: true }, true)
    fireEvent.click(screen.getByRole('button', { name: 'Seguridad' }))
    fireEvent.click(screen.getByRole('button', { name: 'Configurar contraseña' }))
    expect(screen.queryByLabelText('Contraseña nueva')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Enviar enlace a mi correo verificado' }))
    await screen.findByText(/Enlace solicitado/)
    const solicitud = fetchApi.mock.calls.find(([ruta]) => ruta.endsWith('/contrasena/establecer/autorizar'))
    expect(solicitud?.[1]?.method).toBe('POST')
    expect(solicitud?.[1]?.body).toBeUndefined()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('muestra el estado real de Google y lleva el foco al formulario solicitado', () => {
  centro()
  fireEvent.click(screen.getByRole('button', { name: 'Seguridad' }))
  expect(screen.getByText('No disponible en este entorno')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Gestionar Google' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar contraseña' }))
  expect(screen.getByRole('heading', { name: 'Cambiar contraseña' })).toHaveFocus()
  expect(screen.getByText('Usa entre 15 y 128 caracteres.')).toBeVisible()
})
