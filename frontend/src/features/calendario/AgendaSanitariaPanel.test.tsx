import { cleanup,fireEvent,render,screen,waitFor,within } from '@testing-library/react';import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';import { AgendaSanitariaPanel } from './AgendaSanitariaPanel';import { cambiarActividad,completarActividad,consultarRecordatorio,guardarRecordatorio,listarAgenda,programarActividad, type ActividadSanitaria } from './agendaSanitariaApi';
vi.mock('./agendaSanitariaApi',async o=>({...await o<typeof import('./agendaSanitariaApi')>(),listarAgenda:vi.fn(),programarActividad:vi.fn(),completarActividad:vi.fn(),consultarRecordatorio:vi.fn(),guardarRecordatorio:vi.fn(),cambiarActividad:vi.fn()}));
const animal={animalId:'a',ganaderiaId:'g',sexo:'HEMBRA' as const,nombre:'Fiona',areteFrente:null,areteReverso:null,coloresIdentificacionTextil:null,ubicacionIdentificacionTextil:null,raza:null,fechaNacimiento:null,nacimientoEstimado:null,categoria:null,observaciones:null,estado:'ACTIVO' as const,version:1,creadoEn:new Date().toISOString()};const p={ganaderiaId:'g',animales:[animal],accessToken:'t',puedeEscribir:true,onSesionInvalida:vi.fn()};
beforeEach(()=>{vi.resetAllMocks();vi.mocked(consultarRecordatorio).mockResolvedValue({dias:0});vi.mocked(listarAgenda).mockResolvedValue([]);vi.mocked(programarActividad).mockResolvedValue({} as never);vi.mocked(completarActividad).mockResolvedValue({} as never)});afterEach(cleanup)
describe('Agenda sanitaria',()=>{
 it('cambia de semana y mes y guarda avisos personales', async () => {
   vi.mocked(guardarRecordatorio).mockResolvedValue({ dias: 5 })
   render(<AgendaSanitariaPanel {...p} />)
   const dias = await screen.findByLabelText('Días de anticipación')
   fireEvent.change(dias, { target: { value: '5' } })
   const detalles = dias.closest('details')!
   detalles.open = true
   fireEvent.click(screen.getByRole('button', { name: 'Guardar aviso' }))
   await waitFor(() => expect(guardarRecordatorio).toHaveBeenCalledWith('g', 't', 5))
   fireEvent.click(screen.getByRole('button', { name: 'Semana' }))
   expect(screen.getByRole('region', { name: 'Calendario semanal' })).toBeVisible()
   await waitFor(() => expect(listarAgenda).toHaveBeenCalledWith('g', 't',
     { desde: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), hasta: expect.any(String) }))
   fireEvent.click(screen.getByRole('button', { name: 'Mes' }))
   expect(screen.getByRole('region', { name: 'Calendario mensual' })).toBeVisible()
 })

 it('envía la versión leída cuando edita una actividad', async () => {
   const item: ActividadSanitaria = { actividadId: 'agenda', animalId: 'a', eventoOrigenId: null,
     tipo: 'REVISION_VETERINARIA', fechaPrevista: '2099-12-01', descripcion: 'Actividad',
     observaciones: null, estado: 'PENDIENTE', estadoVisible: 'PROXIMA', version: 3,
     creadoEn: new Date().toISOString(), completadoEn: null }
   vi.mocked(listarAgenda).mockResolvedValue([item])
   vi.mocked(cambiarActividad).mockResolvedValue(item)
   render(<AgendaSanitariaPanel {...p} />)
   fireEvent.click(await screen.findByRole('button', { name: 'Editar actividad' }))
   fireEvent.change(screen.getByLabelText('Descripción de la actividad'), { target: { value: 'Nueva descripción' } })
   fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
   await waitFor(() => expect(cambiarActividad).toHaveBeenCalledWith('g', 'agenda', 't',
     { version: 3, fechaPrevista: '2099-12-01', descripcion: 'Nueva descripción', observaciones: '' }))
 })

 it('permite elegir campaña desde vacunación colectiva y reintentar solo la atención confirmada', async () => {
   const animales = [
     { ...animal, nombre: 'PRUEBA-LOTE-01' },
     { ...animal, animalId: 'b', nombre: 'PRUEBA-LOTE-02' },
   ]
   const campana: ActividadSanitaria = { actividadId: 'c', animalId: null, eventoOrigenId: null,
     tipo: 'CAMPANA_VACUNACION', fechaPrevista: '2099-12-01', descripcion: 'Campaña sintética',
     observaciones: null, estado: 'PENDIENTE', estadoVisible: 'PROXIMA', version: 1,
     creadoEn: new Date().toISOString(), completadoEn: null, participantes: ['a', 'b'] }
   vi.mocked(listarAgenda).mockResolvedValueOnce([]).mockResolvedValueOnce([campana])
   vi.mocked(completarActividad).mockRejectedValueOnce(new Error('Respuesta perdida'))
   render(<AgendaSanitariaPanel {...p} animales={animales} />)
   await screen.findByText('No hay actividades con este filtro.')
   fireEvent.click(screen.getByRole('checkbox', { name: 'Actividad colectiva' }))
   const participantes = within(screen.getByRole('group', { name: 'Animales participantes' }))
   fireEvent.click(participantes.getByRole('checkbox', { name: 'PRUEBA-LOTE-01' }))
   fireEvent.click(participantes.getByRole('checkbox', { name: 'PRUEBA-LOTE-02' }))
   fireEvent.click(screen.getByRole('button', { name: 'Usar campaña de vacunación' }))
   expect(screen.getByLabelText('Tipo *')).toHaveValue('CAMPANA_VACUNACION')
   fireEvent.change(screen.getByLabelText('Fecha prevista *'), { target: { value: campana.fechaPrevista } })
   fireEvent.change(screen.getByLabelText('Descripción *'), { target: { value: campana.descripcion } })
   fireEvent.click(screen.getByRole('button', { name: 'Programar actividad' }))
   expect(programarActividad).toHaveBeenCalledExactlyOnceWith('g', 't', expect.objectContaining({
     tipo: 'CAMPANA_VACUNACION', participantes: ['a', 'b'],
   }))
   fireEvent.click(await screen.findByRole('button', { name: 'Seleccionar atendidos' }))
   expect(completarActividad).not.toHaveBeenCalled()
   const atenciones = within(screen.getByRole('group', { name: 'Atenciones realmente realizadas' }))
   const primero = atenciones.getByRole('checkbox', { name: 'PRUEBA-LOTE-01' })
   const segundo = atenciones.getByRole('checkbox', { name: 'PRUEBA-LOTE-02' })
   expect(primero).not.toBeChecked()
   expect(segundo).not.toBeChecked()
   fireEvent.click(primero)
   fireEvent.change(atenciones.getByLabelText('Nombre de la vacuna'), { target: { value: 'Vacuna sintética' } })
   const fechaAtencion = (atenciones.getByLabelText('Fecha de atención') as HTMLInputElement).value
   const cierre: ActividadSanitaria = { ...campana, estado: 'COMPLETADA', estadoVisible: 'COMPLETADA',
     version: 2, atendidos: ['a'], fechaAtencion }
   vi.mocked(listarAgenda).mockResolvedValue([cierre])
   const confirmar = atenciones.getByRole('button', { name: 'Confirmar atenciones' })
   fireEvent.click(confirmar)
   await screen.findByText('No se confirmó la operación. Puedes reintentar.')
   expect(segundo).not.toBeChecked()
   fireEvent.click(confirmar)
   await screen.findByText('Campaña realizada. Se registraron las atenciones confirmadas.')
   expect(completarActividad).toHaveBeenCalledTimes(2)
   expect(vi.mocked(completarActividad).mock.calls).toEqual([
     ['g', 'c', 't', { atendidos: ['a'], fechaAtencion, nombreVacuna: 'Vacuna sintética' }],
     ['g', 'c', 't', { atendidos: ['a'], fechaAtencion, nombreVacuna: 'Vacuna sintética' }],
   ])
   expect(await screen.findByText('Sin atención confirmada: PRUEBA-LOTE-02.')).toBeInTheDocument()
 })
 it('avisa de una campaña pendiente y confirma solo el animal seleccionado', async () => {
   vi.mocked(listarAgenda).mockResolvedValue([{ actividadId:'c', animalId:null, eventoOrigenId:null,
     tipo:'CAMPANA_BANO', fechaPrevista:'2026-11-21', descripcion:'Campaña sintética', observaciones:null,
     estado:'PENDIENTE', estadoVisible:'PENDIENTE', version:1, creadoEn:new Date().toISOString(),
     completadoEn:null, participantes:['a','b'] }])
   render(<AgendaSanitariaPanel {...p} animales={[animal,{...animal,animalId:'b',nombre:'Otra'}]} />)
   expect(await screen.findByLabelText('Recordatorios internos')).toHaveTextContent('Campaña sintética')
   fireEvent.click(screen.getByRole('button',{name:'Seleccionar atendidos'}))
   expect(screen.getByRole('button',{name:'Confirmar atenciones'})).toBeDisabled()
   fireEvent.click(screen.getByRole('checkbox',{name:'Fiona'}))
   fireEvent.click(screen.getByRole('button',{name:'Confirmar atenciones'}))
   await waitFor(() => expect(completarActividad).toHaveBeenCalledWith('g','c','t',
     expect.objectContaining({atendidos:['a']})))
 })
 it('muestra vacío real y error',async()=>{render(<AgendaSanitariaPanel {...p}/>);expect(await screen.findByText('No hay actividades con este filtro.')).toBeInTheDocument();cleanup();vi.mocked(listarAgenda).mockRejectedValueOnce(new Error());render(<AgendaSanitariaPanel {...p}/>);expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar')})
 it('programa conservando identidad en reintento',async()=>{vi.mocked(programarActividad).mockRejectedValueOnce(new Error());render(<AgendaSanitariaPanel {...p}/>);await screen.findByText('No hay actividades con este filtro.');fireEvent.change(screen.getByLabelText('Animal *'),{target:{value:'a'}});fireEvent.change(screen.getByLabelText('Fecha prevista *'),{target:{value:'2099-12-01'}});fireEvent.change(screen.getByLabelText('Descripción *'),{target:{value:'Control futuro'}});fireEvent.click(screen.getByRole('button',{name:'Programar actividad'}));fireEvent.click(await screen.findByRole('button',{name:'Reintentar misma actividad'}));await waitFor(()=>expect(programarActividad).toHaveBeenCalledTimes(2));expect(vi.mocked(programarActividad).mock.calls[0]).toEqual(vi.mocked(programarActividad).mock.calls[1])})
 it('marca realizada sin afirmar evento clínico',async()=>{vi.mocked(listarAgenda).mockResolvedValue([{actividadId:'x',animalId:'a',eventoOrigenId:null,tipo:'VACUNACION',fechaPrevista:'2099-12-01',descripcion:'Control',observaciones:null,estado:'PENDIENTE',estadoVisible:'PROXIMA',version:1,creadoEn:new Date().toISOString(),completadoEn:null}]);render(<AgendaSanitariaPanel {...p}/>);fireEvent.click(await screen.findByText('Marcar realizada'));expect(await screen.findByText('Actividad marcada como completada. No se creó un evento clínico.')).toBeInTheDocument()})
 it('lector solo consulta',async()=>{render(<AgendaSanitariaPanel {...p} puedeEscribir={false}/>);await screen.findByText('No hay actividades con este filtro.');expect(screen.queryByText('Programar actividad')).not.toBeInTheDocument()})
 it('consulta el filtro inicial y carga avisos independientes del filtro', async () => {
   render(<AgendaSanitariaPanel {...p} animalInicialId="a" />)
   await screen.findByText('No hay actividades con este filtro.')
   expect(listarAgenda).toHaveBeenCalledWith('g', 't', { animalId: 'a' })
   expect(listarAgenda).toHaveBeenCalledWith('g', 't', { estado: 'PENDIENTE' })
   expect(screen.getByLabelText('Animal *')).toHaveValue('a')
   fireEvent.change(screen.getByLabelText('Filtrar por animal'), { target: { value: '' } })
   await waitFor(() => expect(listarAgenda).toHaveBeenLastCalledWith('g', 't', {}))
 })
})
