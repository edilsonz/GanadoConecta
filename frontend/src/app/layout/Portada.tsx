import ganadoAndino from '../../assets/marca/ganado-andino-1280.webp'
import ganadoAndinoMovil from '../../assets/marca/ganado-andino-640.webp'

const beneficios = [
  { simbolo: '≡', titulo: 'Organiza tus animales', descripcion: 'Consulta fichas, pesajes e historiales.' },
  { simbolo: '▦', titulo: 'Planifica sus cuidados', descripcion: 'Revisa actividades y campañas programadas.' },
  { simbolo: '↻', titulo: 'Trabaja con conexión intermitente', descripcion: 'Prepara tu dispositivo para guardar registros compatibles.' },
]

export function Portada({ puedeIngresar, puedeRegistrarse }: { puedeIngresar: boolean; puedeRegistrarse: boolean }) {
  return <>
    <section className="hero" id="inicio" aria-labelledby="hero-title">
      <div className="hero-copy">
        <p className="hero-tagline">Tu ganadería, siempre conectada</p>
        <h1 id="hero-title">Tu ganado.<br />{' '}Su cuidado.<br />{' '}<span>Todo conectado.</span></h1>
        <p className="hero-description">Organiza tus bovinos, consulta sus historiales y programa las actividades de tu ganadería en un solo lugar.</p>
        <div className="hero-actions">
          {puedeRegistrarse
            ? <a className="button button-primary" href="#crear-cuenta">Crear mi cuenta</a>
            : puedeIngresar && <a className="button button-primary" href="#iniciar-sesion">Iniciar sesión</a>}
          <a className="button button-outline" href="#catalogo">Explorar catálogo</a>
        </div>
      </div>
      <figure className="hero-photo">
        <img src={ganadoAndino} srcSet={ganadoAndinoMovil+' 640w, '+ganadoAndino+' 1280w'}
          sizes="(max-width: 680px) 94vw, 50vw" width="1280" height="720"
          alt="Ilustración de ganado vacuno en un pastizal andino" fetchPriority="high" />
        <figcaption>Ganadería altoandina · Imagen generada con IA</figcaption>
      </figure>
    </section>
    <ul className="home-benefits" aria-label="Beneficios de GanadoConecta">
      {beneficios.map(({ simbolo, titulo, descripcion }) => <li key={titulo}>
        <span aria-hidden="true">{simbolo}</span>
        <div><strong>{titulo}</strong><p>{descripcion}</p></div>
      </li>)}
    </ul>
  </>
}
