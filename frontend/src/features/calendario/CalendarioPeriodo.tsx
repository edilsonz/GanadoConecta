import type { KeyboardEvent } from 'react'
import { fechaVisible } from '../../shared/fechaVisible'
import type { ActividadSanitaria, TipoActividad } from './agendaSanitariaApi'

export type VistaAgenda = 'agenda' | 'semana' | 'mes'
const fechaMes = new Intl.DateTimeFormat('es-PE', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const diaSemana = new Intl.DateTimeFormat('es-PE', { weekday: 'short', timeZone: 'UTC' })
const tituloMes = (dia: Date) => {
  const titulo = fechaMes.format(dia)
  return titulo.charAt(0).toLocaleUpperCase('es-PE') + titulo.slice(1)
}
const fecha = (iso: string) => new Date(iso + 'T12:00:00Z')
const iso = (d: Date) => d.toISOString().slice(0, 10)
const inicioSemana = (dia: string) => moverDias(dia, -((fecha(dia).getUTCDay() + 6) % 7))

export const estadosAgenda = {
  PROXIMA: 'Programada', PENDIENTE: 'Para hoy', VENCIDA: 'Vencida', COMPLETADA: 'Realizada', CANCELADA: 'Cancelada',
}

export function claseActividad(tipo: TipoActividad) {
  if (tipo === 'REPRODUCTIVA') return 'reproduccion'
  if (tipo === 'PRODUCTIVA') return 'produccion'
  return 'sanidad'
}

const ambitos = { sanidad: 'Sanidad', reproduccion: 'Reproducción', produccion: 'Producción' }

export function moverDias(dia: string, dias: number) {
  const d = fecha(dia)
  d.setUTCDate(d.getUTCDate() + dias)
  return iso(d)
}

export function rangoAgenda(dia: string, vista: 'semana' | 'mes') {
  if (vista === 'semana') {
    const desde = inicioSemana(dia)
    return { desde, hasta: moverDias(desde, 6) }
  }
  const d = fecha(dia)
  d.setUTCDate(1)
  const desde = inicioSemana(iso(d))
  d.setUTCMonth(d.getUTCMonth() + 1, 0)
  return { desde, hasta: moverDias(inicioSemana(iso(d)), 6) }
}

export function moverPeriodo(dia: string, vista: 'semana' | 'mes', direccion: number) {
  if (vista === 'semana') return moverDias(dia, direccion * 7)
  const d = fecha(dia)
  d.setUTCMonth(d.getUTCMonth() + direccion, 1)
  return iso(d)
}

export function CalendarioPeriodo({ vista, dia, hoy, items, seleccionado, cambiar, elegir }: {
  vista: 'semana' | 'mes'; dia: string; hoy: string; items: ActividadSanitaria[]
  seleccionado: string; cambiar: (dia: string) => void; elegir: (dia: string) => void
}) {
  const { desde, hasta } = rangoAgenda(dia, vista)
  const cantidad = Math.round((fecha(hasta).getTime() - fecha(desde).getTime()) / 86_400_000) + 1
  const dias = Array.from({ length: cantidad }, (_, i) => moverDias(desde, i))
  const porDia = new Map<string, ActividadSanitaria[]>()
  for (const tarea of items) {
    const lista = porDia.get(tarea.fechaPrevista) ?? []
    lista.push(tarea)
    porDia.set(tarea.fechaPrevista, lista)
  }

  function moverFoco(e: KeyboardEvent<HTMLButtonElement>, indice: number) {
    const desplazamiento = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
    if (desplazamiento === undefined) return
    e.preventDefault()
    const grid = e.currentTarget.closest('.agenda-dias')
    grid?.querySelectorAll<HTMLButtonElement>('.agenda-dia')[indice + desplazamiento]?.focus()
  }

  return <section className={'agenda-periodo agenda-' + vista} aria-label={vista === 'mes' ? 'Calendario mensual' : 'Calendario semanal'}>
    <header className="agenda-periodo-nav">
      <button className="button button-outline" type="button" aria-label="Período anterior"
        onClick={() => cambiar(moverPeriodo(dia, vista, -1))}>‹</button>
      <h4 aria-live="polite">{vista === 'mes' ? tituloMes(fecha(dia)) : fechaVisible(desde) + ' – ' + fechaVisible(hasta)}</h4>
      <button className="button button-outline" type="button" aria-label="Período siguiente"
        onClick={() => cambiar(moverPeriodo(dia, vista, 1))}>›</button>
      <button className="button button-outline" type="button" onClick={() => { cambiar(hoy); elegir(hoy) }}>Hoy</button>
    </header>
    <ul className="agenda-leyenda" aria-label="Tipos de actividad">
      {Object.entries(ambitos).map(([tipo, texto]) => <li key={tipo} className={'agenda-etiqueta ' + tipo}>{texto}</li>)}
    </ul>
    <div className="agenda-dias">
      {dias.slice(0, 7).map(d => <span key={d} aria-hidden>{diaSemana.format(fecha(d))}</span>)}
      {dias.map((d, indice) => {
        const tareas = porDia.get(d) ?? []
        return <button className="agenda-dia" type="button" key={d} aria-current={d === hoy ? 'date' : undefined}
          data-otro-mes={vista === 'mes' && dia.slice(0, 7) !== d.slice(0, 7) || undefined}
          aria-pressed={d === seleccionado} aria-label={fechaVisible(d) + ', ' + tareas.length + (tareas.length === 1 ? ' actividad' : ' actividades')}
          onKeyDown={e => moverFoco(e, indice)} onClick={() => elegir(d)}>
          <span className="agenda-numero-dia">{Number(d.slice(-2))}{d === hoy && <span className="agenda-hoy"> Hoy</span>}</span>
          {tareas.length > 0 && <small className="agenda-contador">{tareas.length}</small>}
          {tareas.slice(0, 2).map(tarea => <span key={tarea.actividadId} title={tarea.descripcion + ' · ' + estadosAgenda[tarea.estadoVisible]}
            className={'agenda-etiqueta agenda-tarea ' + claseActividad(tarea.tipo)}>
            {ambitos[claseActividad(tarea.tipo)]} · {tarea.descripcion}
            {vista === 'semana' && <span> {estadosAgenda[tarea.estadoVisible]}</span>}
          </span>)}
          {tareas.length > 2 && <small className="agenda-mas">+{tareas.length - 2} más</small>}
        </button>
      })}
    </div>
  </section>
}
