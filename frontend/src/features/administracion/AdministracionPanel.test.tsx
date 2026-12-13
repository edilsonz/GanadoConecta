import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { AdministracionPanel } from './AdministracionPanel'
import { cambiarCuenta, consultarEstadisticasPlataforma, listarUsuarios } from './administracionApi'
import { ErrorSolicitudPrivada } from '../../shared/api/solicitudPrivada'

vi.mock('./administracionApi', () => ({ consultarEstadisticasPlataforma: vi.fn(), listarUsuarios: vi.fn(), cambiarCuenta: vi.fn() }))
vi.mock('../catalogo/ModeracionPanel', () => ({ ModeracionPanel: () => <p>Acceso independiente a moderación</p> }))
const props = { token: 'sintetico', onSesionInvalida: vi.fn(), onPermisoPerdido: vi.fn() }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(consultarEstadisticasPlataforma).mockResolvedValue({ cuentas: 8, cuentasActivas: 7, ganaderias: 4, ganaderiasActivas: 3 })
  vi.mocked(listarUsuarios).mockResolvedValue({ items: [], siguienteCursor: null })
})

it('muestra conteos reales, filtro y estados vacíos', async () => {
  render(<AdministracionPanel {...props} />)
  expect(await screen.findByText('8')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Moderación' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Usuarios' }))
  expect(await screen.findByText('No se encontraron cuentas.')).toBeVisible()
  fireEvent.change(screen.getByLabelText('UUID o correo completo'), { target: { value: 'persona@e2e.invalid' } })
  fireEvent.change(screen.getByLabelText('Estado de cuenta'), { target: { value: 'INACTIVO' } })
  fireEvent.click(screen.getByRole('button', { name: 'Buscar cuentas' }))
  await waitFor(() => expect(listarUsuarios).toHaveBeenLastCalledWith('sintetico', { buscar: 'persona@e2e.invalid', estado: 'INACTIVO' }))
})

it('usa el cursor para cambiar de página', async () => {
  vi.mocked(listarUsuarios).mockResolvedValueOnce({ items: [{
    id: 'usuario', correo: 'persona@e2e.invalid', estado: 'ACTIVO', creadoEn: '2026-11-21T12:00Z',
  }], siguienteCursor: 'usuario' })
  render(<AdministracionPanel {...props} />)
  fireEvent.click(screen.getByRole('button', { name: 'Usuarios' }))
  await screen.findByText('persona@e2e.invalid')
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
  await waitFor(() => expect(listarUsuarios).toHaveBeenLastCalledWith('sintetico', { buscar: '', estado: '', cursor: 'usuario' }))
})

it('notifica pérdida de permiso sin seguir mostrando datos', async () => {
  vi.mocked(listarUsuarios).mockRejectedValueOnce(new ErrorSolicitudPrivada(403))
  render(<AdministracionPanel {...props} />)
  fireEvent.click(screen.getByRole('button', { name: 'Usuarios' }))
  await waitFor(() => expect(props.onPermisoPerdido).toHaveBeenCalledOnce())
  expect(screen.queryByRole('list', { name: 'Cuentas' })).not.toBeInTheDocument()
})

it('requiere confirmar la cuenta y el motivo antes de suspender', async () => {
  vi.mocked(listarUsuarios).mockResolvedValueOnce({ items: [{
    id: 'usuario', correo: 'persona@e2e.invalid', estado: 'ACTIVO', creadoEn: '2026-11-21T12:00Z',
  }], siguienteCursor: null })
  vi.mocked(cambiarCuenta).mockResolvedValue(undefined)
  render(<AdministracionPanel {...props} />)
  fireEvent.click(screen.getByRole('button', { name: 'Usuarios' }))
  const abrir = await screen.findByText('Gestionar cuenta')
  abrir.closest('details')!.open = true
  fireEvent.change(screen.getByLabelText('Acción'), { target: { value: 'SUSPENDER' } })
  fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Comprobación sintética' } })
  fireEvent.click(screen.getByRole('button', { name: 'Revisar acción' }))
  expect(cambiarCuenta).not.toHaveBeenCalled()
  expect(await screen.findByRole('dialog', { name: 'Confirmar cambio de cuenta' })).toHaveTextContent('persona@e2e.invalid')
  fireEvent.click(screen.getByRole('button', { name: /^Volver$/ }))
  expect(cambiarCuenta).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Revisar acción' }))
  const clave = screen.getByLabelText('Contraseña actual')
  expect(clave).toHaveAttribute('type', 'password')
  const confirmar = await screen.findByRole('button', { name: 'Confirmar acción' })
  vi.mocked(cambiarCuenta).mockRejectedValueOnce(new ErrorSolicitudPrivada(403, 'CLAVE_ACTUAL_INCORRECTA'))
  fireEvent.change(clave, { target: { value: 'prueba incorrecta' } })
  fireEvent.click(confirmar)
  expect(await screen.findByRole('alert')).toHaveTextContent('La contraseña actual es incorrecta')
  expect(clave).toHaveValue('')
  expect(props.onPermisoPerdido).not.toHaveBeenCalled()
  fireEvent.change(clave, { target: { value: 'contraseña sintética' } })
  fireEvent.click(confirmar)
  await waitFor(() => expect(cambiarCuenta).toHaveBeenLastCalledWith(
    'sintetico','usuario','SUSPENDER','Comprobación sintética','contraseña sintética',
  ))
})
