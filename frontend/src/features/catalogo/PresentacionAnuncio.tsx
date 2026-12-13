import { type ReactNode } from 'react'
import { GaleriaAnuncio, FotoAnuncio } from './GaleriaAnuncio'
import { sol, urlFoto, type AnuncioPublico } from './catalogoApi'

export const sexoVisible = (sexo?: string) => sexo === 'HEMBRA' ? 'Hembra' : sexo === 'MACHO' ? 'Macho' : undefined
export const categoriaVisible = (valor?: string) => valor && valor.charAt(0) + valor.slice(1).toLowerCase()

export function TarjetaAnuncio({ anuncio: a, href, acciones, src }: {
  anuncio: AnuncioPublico; href?: string; acciones?: ReactNode; src?: string
}) {
  const imagen = src || (href && a.fotos[0] ? urlFoto(a.id, a.fotos[0]) : undefined)
  const foto = <FotoAnuncio key={imagen} src={imagen} alt={`Foto principal de ${a.titulo}`} diferida />
  return <article className="market-card">
    {href ? <a href={href} aria-label={`Ver ficha de ${a.titulo}`}>{foto}</a> : foto}
    <div className="market-card-body">
      <div className="market-chips">{[categoriaVisible(a.categoria), a.raza, sexoVisible(a.sexo)]
        .filter(Boolean).map((valor, i) => <span key={i}>{valor}</span>)}</div>
      <h3 title={a.titulo}>{href ? <a href={href}>{a.titulo}</a> : a.titulo}</h3>
      <p className="market-location">{a.ubicacionGeneral}</p>
      <p className="market-card-description">{a.caracteristicas}</p>
      <div className="market-card-footer">
        <strong className="market-price">{sol.format(a.precioPen)}</strong>
        {acciones && <div className="market-actions">{acciones}</div>}
      </div>
    </div>
  </article>
}

function telefonoPublico(valor: string) {
  const numero = valor.trim().replace(/[ ()-]/g, '')
  if (/^\+[1-9]\d{7,14}$/.test(numero)) return numero
  return /^9\d{8}$/.test(numero) ? `+51${numero}` : undefined
}

export function CuerpoAnuncio({ anuncio: a, acciones, foto, previa = false, cargandoFotos }: {
  anuncio: AnuncioPublico; acciones?: ReactNode; foto: (id: string) => string | undefined; previa?: boolean; cargandoFotos?: boolean
}) {
  const numero = a.contacto ? telefonoPublico(a.contacto) : undefined
  return <>
    <div className="market-detail">
      <div className="market-detail-summary">
        <div className="market-chips">{[categoriaVisible(a.categoria), a.raza, sexoVisible(a.sexo)].filter(Boolean)
          .map((valor, i) => <span key={i}>{valor}</span>)}</div>
        {previa ? <h3>{a.titulo}</h3> : <h1>{a.titulo}</h1>}
        <p className="market-location">{a.ubicacionGeneral}</p>
        <p className="market-price">{sol.format(a.precioPen)}</p>
      </div>
      <GaleriaAnuncio key={a.id} anuncio={a} url={foto} cargando={cargandoFotos} />
      <div className="market-detail-contact">
        {acciones && <div className="market-actions market-detail-actions">{acciones}</div>}
        <aside className="market-contact" aria-label="Contacto del anuncio">
          <strong>Contacto del anuncio</strong>
          <p>{a.contacto || 'Este anuncio no publica datos de contacto.'}</p>
          {numero && !previa && <div className="market-actions">
            <a className="button button-primary" href={`tel:${numero}`}>Llamar</a>
            <a className="button button-outline" href={`https://wa.me/${numero.slice(1)}`}>WhatsApp</a>
          </div>}
          <small>GanadoConecta facilita el contacto. El pago y las condiciones se acuerdan fuera de la plataforma.</small>
        </aside>
      </div>
    </div>
    <div className="market-detail-notes">
      <section><h2>Sobre el animal</h2><p className="market-description">{a.caracteristicas}</p>
        <p className="market-location">Información declarada por el responsable del anuncio.</p></section>
      <section><h2>Características públicas</h2>
        <dl>{[['Categoría', categoriaVisible(a.categoria)], ['Raza', a.raza], ['Sexo', sexoVisible(a.sexo)],
          ['Ubicación general', a.ubicacionGeneral]].map(([etiqueta, valor]) =>
          <div key={etiqueta}><dt>{etiqueta}</dt><dd>{valor || 'Sin informar'}</dd></div>)}</dl>
        {a.genealogia.length > 0 && <><h3>Genealogía autorizada</h3>
          <ul>{a.genealogia.map(g => <li key={g.relacion}>{g.relacion === 'MADRE' ? 'Madre' : 'Padre'} · {
            [categoriaVisible(g.categoria), g.raza].filter(Boolean).join(' · ')}</li>)}</ul></>}
      </section>
    </div>
  </>
}
