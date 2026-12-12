import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { ErrorSolicitudPrivada } from '../../shared/api/solicitudPrivada'
import { preguntarAsistente, type RespuestaAsistente } from './analisisApi'
import { AsistentePanel } from './AsistentePanel'

vi.mock('./analisisApi', () => ({ preguntarAsistente: vi.fn() }))
const props = { ganaderiaId: 'sintetica', token: 'en-memoria', animal: 'Animal sintético',
  filtros: { desde: '2026-09-01', hasta: '2026-09-30', animalId: 'a' }, onSesionInvalida: vi.fn() }

beforeEach(() => vi.resetAllMocks())

function preguntar(texto: string) {
  fireEvent.change(screen.getByLabelText('Pregunta'), { target: { value: texto } })
  fireEvent.click(screen.getByRole('button', { name: 'Preguntar' }))
}

it('muestra la selección de registros, el ámbito y las referencias', async () => {
  vi.mocked(preguntarAsistente).mockResolvedValue({ estado: 'RESPUESTA', texto: 'Variación registrada: +15 kg.',
    pesaje: { anterior: { fecha: '2026-09-01', kilos: 120 }, ultimo: { fecha: '2026-09-30', kilos: 135 }, variacionKilos: 15 },
    fuentes: [{ registroId: '1', tipo: 'Pesaje', fecha: '2026-09-01' },
      { registroId: '2', tipo: 'Pesaje', fecha: '2026-09-30' }] })
  render(<AsistentePanel {...props} />)
  preguntar('¿Cuánto cambió su peso?')
  expect(await screen.findByText('Variación registrada: +15 kg.')).toBeVisible()
  expect(screen.getByText('Peso anterior')).toBeVisible()
  expect(screen.getByText('120 kg')).toBeVisible()
  expect(screen.getByText('135 kg')).toBeVisible()
  expect(screen.getByText('+15 kg')).toBeVisible()
  expect(within(screen.getByRole('list', { name: 'Registros de origen' })).getAllByRole('listitem')).toHaveLength(2)
  expect(preguntarAsistente).toHaveBeenCalledWith('sintetica', 'en-memoria', '¿Cuánto cambió su peso?', 'PESO', props.filtros,
    expect.objectContaining({ signal: expect.any(AbortSignal) }))
})

it('distingue datos insuficientes, servicio caído y revocación', async () => {
  vi.mocked(preguntarAsistente).mockResolvedValueOnce({ estado: 'INSUFICIENTE', texto: 'No hay información suficiente.', fuentes: [] })
    .mockRejectedValueOnce(new ErrorSolicitudPrivada(503)).mockRejectedValueOnce(new ErrorSolicitudPrivada(403))
  render(<AsistentePanel {...props} />)
  preguntar('¿Hay registros?')
  expect(await screen.findByText('No hay información suficiente.')).toBeVisible()
  preguntar('¿Y su peso?')
  expect(await screen.findByText(/El asistente no está disponible/)).toBeVisible()
  preguntar('¿Sigue disponible?')
  expect(await screen.findByText('No tienes acceso al ámbito de esta consulta.')).toBeVisible()
  expect(screen.queryByText('No hay información suficiente.')).toBeNull()
})

it('requiere animal para peso y permite consultar el calendario general', async () => {
  vi.mocked(preguntarAsistente).mockResolvedValue({ estado: 'INSUFICIENTE', texto: 'No hay actividades.', fuentes: [] })
  render(<AsistentePanel {...props} animal="" filtros={{ ...props.filtros, animalId: '' }} />)
  preguntar('¿Cuánto pesa?')
  expect(screen.getByRole('alert')).toHaveTextContent('Elige un animal')
  expect(preguntarAsistente).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Tema'), { target: { value: 'AGENDA' } })
  preguntar('¿Y el calendario?')
  expect(await screen.findByText('No hay actividades.')).toBeVisible()
})

it('usa solo la intención verificada para el seguimiento y la borra al reiniciar', async () => {
  vi.mocked(preguntarAsistente).mockResolvedValue({ estado: 'RESPUESTA', texto: 'Pesaje de 400 kg.',
    fuentes: [], seguimiento: 'PESAJE_CONFIRMADO' })
  render(<AsistentePanel {...props}/>)
  preguntar('¿Cuál fue el último peso?')
  expect(await screen.findByText('Pesaje de 400 kg.')).toBeVisible()
  preguntar('¿Cuánto aumentó respecto al anterior?')
  expect(preguntarAsistente).toHaveBeenLastCalledWith('sintetica', 'en-memoria',
    '¿Cuánto aumentó respecto al anterior?', 'PESO', props.filtros,
    expect.objectContaining({ seguimiento: 'PESAJE_CONFIRMADO' }))
  fireEvent.click(screen.getByRole('button', { name: 'Nueva conversación' }))
  expect(screen.queryByText('Pesaje de 400 kg.')).toBeNull()
})

it('aborta la espera y omite la respuesta tardía después de cancelar', async () => {
  let resolver!: (respuesta: RespuestaAsistente) => void
  vi.mocked(preguntarAsistente).mockImplementation(() => new Promise(resolve => { resolver = resolve }))
  render(<AsistentePanel {...props}/>)
  preguntar('¿Cuál fue el último pesaje?')
  const señal = vi.mocked(preguntarAsistente).mock.calls[0][5]?.signal
  fireEvent.click(screen.getByRole('button', { name: 'Detener consulta' }))
  expect(señal?.aborted).toBe(true)
  expect(screen.getByRole('status')).toHaveTextContent('Consulta cancelada.')
  await act(async () => resolver({ estado: 'RESPUESTA', texto: 'Respuesta tardía', fuentes: [] }))
  expect(screen.queryByText('Respuesta tardía')).not.toBeInTheDocument()
})
