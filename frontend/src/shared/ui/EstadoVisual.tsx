import type { ReactNode } from 'react'

type TipoEstado = 'carga' | 'error' | 'exito' | 'vacio' | 'info'

export function EstadoVisual({ tipo = 'info', children }: { tipo?: TipoEstado; children: ReactNode }) {
  return <div className="visual-state" data-tipo={tipo}
    role={tipo === 'error' ? 'alert' : tipo === 'vacio' ? undefined : 'status'}>
    {children}
  </div>
}
