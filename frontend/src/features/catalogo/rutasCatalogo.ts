const filtros = ['q', 'categoria', 'raza', 'sexo', 'ubicacion', 'minimo', 'maximo', 'orden'] as const

export function esRutaCatalogo(hash: string) {
  return /^#catalogo(?:[/?]|$)/.test(hash)
}

export function leerRutaCatalogo(hash: string) {
  const [ruta, consulta = ''] = hash.split('?')
  const ubicacion = ruta.slice('#catalogo'.length + 1)
  const params = new URLSearchParams(consulta)
  const valores: Record<string, string> = {}
  for (const campo of filtros) {
    const valor = params.get(campo)
    if (valor) valores[campo] = valor
  }
  const numero = Number(params.get('pagina'))
  return {
    favoritos: ubicacion === 'favoritos',
    comparar: ubicacion === 'comparar',
    anuncio: ubicacion && ubicacion !== 'favoritos' && ubicacion !== 'comparar' ? ubicacion : undefined,
    filtros: valores,
    pagina: Number.isInteger(numero) && numero >= 1 && numero <= 500 ? numero : 1,
  }
}

export function rutaCatalogoVista(valores: Record<string, string>, pagina = 1, vista?: string) {
  const params = new URLSearchParams()
  for (const [clave, valor] of Object.entries(valores)) if (valor.trim()) params.set(clave, valor.trim())
  if (pagina > 1) params.set('pagina', String(pagina))
  const query = params.toString()
  return `#catalogo${vista ? '/' + encodeURIComponent(vista) : ''}${query ? '?' + query : ''}`
}

export function urlCompartirCatalogo(id: string) {
  const url = new URL(window.location.href)
  url.hash = rutaCatalogoVista({}, 1, id)
  url.search = ''
  return url.toString()
}
