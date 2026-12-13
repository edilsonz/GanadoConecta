import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { ErrorSolicitudPrivada, solicitudPrivada } from '../../shared/api/solicitudPrivada'
import { ModeracionPanel } from './ModeracionPanel'

vi.mock('../../shared/api/solicitudPrivada', async importOriginal => ({
  ...await importOriginal<typeof import('../../shared/api/solicitudPrivada')>(),
  solicitudPrivada: vi.fn(),
}))

it('confirma la publicación y envía el retiro solo con la prueba emitida para ese reporte', async () => {
  const revision = '/api/v1/moderacion/reportes/reporte-1/revision'
  let retirada = false
  vi.mocked(solicitudPrivada).mockImplementation(async (ruta, _token, metodo) => {
    if (ruta.startsWith('/api/v1/moderacion/anuncios?')) {
      return { anuncios: [], siguienteCursor: null, reportesHabilitados: true }
    }
    if (ruta.endsWith('/reautenticacion')) {
      const intentos = vi.mocked(solicitudPrivada).mock.calls.filter(([url]) => url.endsWith('/reautenticacion')).length
      if (intentos === 1) throw new ErrorSolicitudPrivada(403, 'CLAVE_ACTUAL_INCORRECTA')
      return { autorizacion: 'prueba-sintetica' }
    }
    if (metodo === 'POST') { retirada = true; return }
    return [{ id: 'reporte-1', titulo: 'Anuncio sintético', motivo: 'Motivo de ensayo',
      estado: retirada ? 'RETIRADO' : 'PENDIENTE', estadoAnuncio: retirada ? 'RETIRADO' : 'PUBLICADO' }]
  })
  render(<ModeracionPanel token="sesion-de-prueba" onSesionInvalida={vi.fn()}/>)
  const detalle = (await screen.findByText('Moderación del catálogo')).closest('details')!
  detalle.open = true
  const abrir = await screen.findByRole('button', { name: 'Retirar publicación' })
  fireEvent.click(abrir)
  expect(await screen.findByRole('dialog', { name: 'Confirmar retiro de publicación' })).toHaveTextContent('Anuncio sintético')
  expect(solicitudPrivada).not.toHaveBeenCalledWith(revision, expect.anything(), expect.anything(), expect.anything())
  const contrasena = screen.getByLabelText('Contraseña actual')
  const confirmar = screen.getByRole('button', { name: 'Confirmar retiro' })
  fireEvent.change(contrasena, { target: { value: 'prueba incorrecta' } })
  fireEvent.click(confirmar)
  expect(await screen.findByRole('alert')).toHaveTextContent('La contraseña actual es incorrecta')
  expect(contrasena).toHaveValue('')
  expect(solicitudPrivada).not.toHaveBeenCalledWith(revision, expect.anything(), expect.anything(), expect.anything())
  fireEvent.change(contrasena, { target: { value: 'contraseña sintética' } })
  fireEvent.click(confirmar)
  await waitFor(() => expect(solicitudPrivada).toHaveBeenCalledWith(revision, 'sesion-de-prueba', 'POST',
    { decision: 'RETIRADO', autorizacion: 'prueba-sintetica' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})
