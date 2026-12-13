import type { ReactNode } from 'react'
import vacaYCria from '../../assets/marca/vaca-y-cria-960.webp'
import ganadoAtardecer from '../../assets/marca/ganado-atardecer-1280.webp'

export function VistaCuenta({ tipo, children }: { tipo: 'acceso' | 'registro'; children: ReactNode }) {
  const acceso = tipo === 'acceso'
  return <div className="account-page">
    <div className="account-page-content">{children}</div>
    <figure className="account-page-photo">
      <img src={acceso ? vacaYCria : ganadoAtardecer} alt={acceso
        ? 'Ilustración altoandina de una vaca junto a su cría'
        : 'Ilustración de una manada en los Andes al atardecer'} />
      <figcaption>Ganadería altoandina · Imagen generada con IA</figcaption>
    </figure>
  </div>
}
