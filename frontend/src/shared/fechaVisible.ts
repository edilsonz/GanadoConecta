const formato = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

// Las fechas de negocio llegan como días calendario de Lima. No desplazar la fecha al formatearla.
export function fechaVisible(fecha: string) {
  const dia = new Date(fecha + 'T00:00:00Z')
  return Number.isNaN(dia.getTime()) ? fecha : formato.format(dia)
}
