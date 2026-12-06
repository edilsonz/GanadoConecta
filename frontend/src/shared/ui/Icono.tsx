import type { ReactNode } from 'react'

const dibujos = {
  inicio: <><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="3" y="14" width="8" height="7" rx="1.5"/><rect x="14" y="11" width="7" height="10" rx="1.5"/></>,
  ganado: <><path d="M7 9 3 6v4l3 2m11-3 4-3v4l-3 2M8 8 6 5m10 3 2-3M7 9a7 7 0 0 1 10 0l1 6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5z"/><path d="M9 12h.01M15 12h.01M9 16h.01M15 16h.01"/></>,
  sanidad: <><path d="M20 13c5-6-2-12-8-6-6-6-13 0-8 6l8 8z"/><path d="M8 12h2l1-2 2 5 1-3h2"/></>,
  reproduccion: <><circle cx="9" cy="15" r="5"/><circle cx="16" cy="8" r="5"/></>,
  produccion: <><path d="M8 7a4 4 0 1 1 8 0M5 8h14l2 13H3z"/><path d="m12 13 2-2"/></>,
  calendario: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-14 4h2m3 0h2m3 0h1M7 17h2m3 0h2"/></>,
  reportes: <><path d="M3 3v18h18M8 16v-4m5 4V7m5 9V4"/></>,
  analisis: <><path d="M12 2 9.5 9.5 2 12l7.5 2.5L12 22l2.5-7.5L22 12l-7.5-2.5z"/></>,
  anuncios: <><path d="m4 10 14-5v14L4 14zm0 4 2 6h3l-2-5M21 9v6"/></>,
  familia: <><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2m2-15a3 3 0 1 1 0 6m1 2a4 4 0 0 1 3 4v3"/></>,
  cuenta: <><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2"/></>,
  menu: <path d="M4 6h16M4 12h16M4 18h16"/>,
  plegar: <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m7-11-3 3 3 3"/></>,
  cerrar: <path d="m6 6 12 12M18 6 6 18"/>,
  salir: <><path d="M11 4H5v16h6m4-12 4 4-4 4m4-4H9"/></>,
  flecha: <path d="M4 12h15m-6-6 6 6-6 6"/>,
  mas: <path d="M12 5v14M5 12h14"/>,
  listo: <path d="m5 12 4 4L19 6"/>,
  nube: <><path d="M7 18a5 5 0 1 1 .2-10A5.5 5.5 0 0 1 18 9a4.5 4.5 0 1 1 .5 9z"/><path d="m9 14 2 2 4-4"/></>,
} satisfies Record<string, ReactNode>

export type NombreIcono = keyof typeof dibujos

export function Icono({ nombre }: { nombre: NombreIcono }) {
  return <svg className="gc-icono" width="24" height="24" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{dibujos[nombre]}</svg>
}
