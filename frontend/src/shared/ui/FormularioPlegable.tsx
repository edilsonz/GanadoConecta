import type { ReactNode } from 'react'
import { Icono } from './Icono'

export function FormularioPlegable({ titulo, children }: { titulo: string; children: ReactNode }) {
  return <details className="gc-formulario-plegable">
    <summary><Icono nombre="mas"/>{titulo}</summary>
    {children}
  </details>
}
