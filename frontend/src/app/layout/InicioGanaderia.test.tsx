import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { listarAgenda, type ActividadSanitaria } from '../../features/calendario/agendaSanitariaApi'
import { consultarAnimal, listarAnimales } from '../../features/ganado/animalesApi'
import { consultarPesos } from '../../features/produccion/pesosApi'
import { consultarReporte, consultarResumen } from '../../features/reportes/reportesApi'
import { ErrorSolicitudPrivada } from '../../shared/api/solicitudPrivada'
import { InicioGanaderia } from './InicioGanaderia'

vi.mock('../../features/ganado/animalesApi', { spy: true })
vi.mock('../../features/calendario/agendaSanitariaApi', { spy: true })
vi.mock('../../features/reportes/reportesApi')
vi.mock('../../features/produccion/pesosApi')

const reporte = {
  sanidad: { total: 7, porTipo: [] },
  reproduccion: { montas: 3, inseminaciones: 0, evaluaciones: 5, confirmadas: 2,
    noConfirmadas: 3, indeterminadas: 0, partos: 1, crias: 1 },
  peso: { total: 0, ultimo: null, mediciones: [] },
}
const proxima: ActividadSanitaria = {
  actividadId: 'actividad-1', animalId: 'animal-1', eventoOrigenId: null, tipo: 'VACUNACION',
  fechaPrevista: '2026-11-25', descripcion: 'Vacunación programada', observaciones: null,
  estado: 'PENDIENTE', estadoVisible: 'PROXIMA', version: 1, creadoEn: '2026-11-21T10:00:00Z', completadoEn: null,
}
const animal = { animalId: 'animal-1', nombre: 'Luna', areteFrente: '01' }
const pesos = [
  { id: 'peso-1', fecha: '2026-11-01', kilos: 342, observaciones: null },
  { id: 'peso-2', fecha: '2026-11-21', kilos: 363, observaciones: null },
]
const props = {
  nombre: 'Ganadería de prueba', ganaderiaId: 'ganaderia-1', token: 'token-de-prueba', conectado: true,
  accesoVigente: true, puedeEscribir: true, navegar: vi.fn(), onSesionInvalida: vi.fn(),
}

describe('Tablero de la ganadería', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(consultarResumen).mockResolvedValue({
      totalBovinos: 52, activos: 48, vendidos: 4, categorias: [{ tipo: 'VACA', total: 50 }, { tipo: 'SIN_CATEGORIA', total: 2 }],
      tieneSanidad: true, animalConPeso: animal,
    })
    vi.mocked(consultarReporte).mockResolvedValue(reporte)
    vi.mocked(listarAnimales).mockResolvedValue({ items: [], siguienteCursor: null, consultadoEn: '' })
    vi.mocked(consultarAnimal).mockRejectedValue(new Error('Sin ficha adicional en este escenario'))
    vi.mocked(consultarPesos).mockResolvedValue({ mediciones: pesos, ultimo: pesos[1] })
    vi.mocked(listarAgenda).mockResolvedValue([
      { ...proxima, actividadId: 'actividad-2', estadoVisible: 'VENCIDA', descripcion: 'Actividad vencida' },
      proxima,
    ])
  })

  it('usa un agregado completo, un historial individual y un enlace a la actividad', async () => {
    render(<InicioGanaderia {...props}/>)
    expect(await screen.findByRole('button', { name: /Total histórico de bovinos.*52.*48 activos.*4 vendidos/ })).toBeVisible()
    expect(screen.getByRole('button', { name: /Eventos sanitarios 7/ })).toBeVisible()
    expect(screen.getByRole('button', { name: /Evaluaciones confirmadas 2.*últimos 30 días/ })).toBeVisible()
    expect(screen.getByRole('button', { name: /Actividades pendientes 2/ })).toBeVisible()
    expect(within(screen.getByRole('list', { name: 'Composición por categoría' })).getByText('50')).toBeVisible()
    expect(await screen.findByText('363 kg')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: /Actividad vencida/ }))
    expect(props.navegar).toHaveBeenCalledWith('calendario', { actividadId: 'actividad-2' })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar pesaje' }))
    expect(props.navegar).toHaveBeenCalledWith('produccion', { animalId: 'animal-1', formulario: 'formulario-peso' })
  })

  it('muestra los pasos confirmados de una ganadería nueva y respeta la lectura', async () => {
    vi.mocked(consultarResumen).mockResolvedValue({ totalBovinos: 0, activos: 0, vendidos: 0, categorias: [], tieneSanidad: false, animalConPeso: null })
    vi.mocked(listarAgenda).mockResolvedValue([])
    render(<InicioGanaderia {...props} puedeEscribir={false}/>)
    expect(await screen.findByText('Primeros pasos')).toBeVisible()
    expect(await screen.findByText('1 de 5 pasos confirmados')).toBeVisible()
    expect(screen.queryByRole('button', { name: /Registrar/ })).not.toBeInTheDocument()
    expect(consultarPesos).not.toHaveBeenCalled()
  })

  it('espera los permisos y elimina las cifras al quedar sin conexión', async () => {
    const { rerender } = render(<InicioGanaderia {...props} accesoVigente={false}/>)
    expect(consultarResumen).not.toHaveBeenCalled()
    rerender(<InicioGanaderia {...props}/>)
    expect(await screen.findByRole('button', { name: /Total histórico de bovinos 52/ })).toBeVisible()
    rerender(<InicioGanaderia {...props} conectado={false}/>)
    expect(screen.queryByRole('button', { name: /Total histórico de bovinos/ })).not.toBeInTheDocument()
    expect(screen.getByText(/Sin conexión/)).toBeVisible()
    expect(consultarResumen).toHaveBeenCalledTimes(1)
  })

  it('distingue fallos del vacío, permite reintentar y retira datos ante un 403', async () => {
    vi.mocked(consultarReporte).mockRejectedValueOnce(new Error('fallo temporal'))
    render(<InicioGanaderia {...props}/>)
    expect(await screen.findByRole('alert')).toHaveTextContent('no se pudieron cargar')
    expect(screen.getByRole('button', { name: /Eventos sanitarios —/ })).toBeVisible()
    expect(screen.getByText('Vacunación programada')).toBeVisible()
    vi.mocked(consultarResumen).mockRejectedValueOnce(new ErrorSolicitudPrivada(403))
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar resumen' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya no tienes acceso')
    expect(screen.queryByText('Vacunación programada')).not.toBeInTheDocument()
  })
})
