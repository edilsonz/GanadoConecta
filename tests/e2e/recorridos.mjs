import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { abrirChrome, campo, elemento, esperarElemento, hasta, literal, pulsar } from './chrome.mjs'

const origen = process.env.GC_E2E_URL ?? 'https://127.0.0.1:15173'
const base = process.env.GC_E2E_DB ?? ''
const cert = process.env.GC_E2E_CERT
const chrome = process.env.GC_E2E_CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const solo = process.argv[2]
assert.ok(/^ganadoconecta_e2e_[a-z0-9]+$/.test(base), 'Indica la base aislada en GC_E2E_DB')
assert.ok(/^https:\/\/127\.0\.0\.1:(?!5173$)\d+$/.test(origen) && cert,
  'Usa un origen HTTPS aislado y su certificado de prueba')
assert.ok(!solo || ['07', '08', '09', 'ux', 'etapa3'].includes(solo), 'Filtro de prueba inválido')

const id = randomBytes(5).toString('hex')
const carpeta = solo === 'etapa3' ? resolve('.cache/etapa3-local/galeria-final') : resolve('.cache/e2e', id)
await mkdir(carpeta, { recursive: true })
const resultados = []
const farm = `Ganadería E2E ${id}`
const correo = `e2e-${id}@example.invalid`
const clave = randomBytes(24).toString('base64url')
const [primero, segundo] = ['PRUEBA-LOTE-01', 'PRUEBA-LOTE-02']
const privado = `Nota privada E2E ${id}`
const vacuna = `Vacuna sintética ${id}`
const zona = `Zona sintética ${id}`
const hoy = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
})

const navegador = await abrirChrome(chrome, cert)
const productor = await navegador.pagina()
const cuentaLista = p => esperarElemento(p, '#iniciar-sesion .session-email')
const boton = (p, texto, ambito) => pulsar(p, 'button', texto, ambito)
const texto = (p, valor, ambito) => esperarElemento(p, 'p,strong,dd,li', valor, ambito)
const captura = (p, nombre) => p.captura(join(carpeta, `${nombre}.png`))
const llenar = async (p, selector, valor, ambito) =>
  assert.ok(await campo(p, selector, valor, ambito), `No se pudo llenar ${selector}`)

function campoConEtiqueta(p, etiqueta, selector, valor, ambito = 'body') {
  return p.evaluar(`(() => {
    const control = (${elemento('label', etiqueta, ambito)})?.querySelector(${literal(selector)});
    if (!control || control.disabled) return false;
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(control),'value').set.call(control,${literal(valor)});
    control.dispatchEvent(new Event(control instanceof HTMLSelectElement ? 'change' : 'input', {bubbles:true}));
    return control.value === ${literal(valor)};
  })()`).then(ok => assert.ok(ok, `No se pudo llenar ${etiqueta}`))
}

// Observa el envío original y permite repetirlo sin volcar credenciales o sustituir respuestas.
await productor.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
  (() => {
    const enviar = window.fetch.bind(window);
    let autorizacion, cierre;
    window.fetch = (url, inicio) => {
      const credencial = new Headers(inicio?.headers).get('Authorization');
      if (credencial && String(url).startsWith('/api/v1/')) autorizacion = credencial;
      if (inicio?.method === 'POST' && String(url).endsWith('/completar')) cierre = [url,inicio];
      const respuesta = enviar(url,inicio);
      if (inicio?.method === 'POST' && String(url) === '/api/v1/auth/registro') {
        void respuesta.then(r => { window.gcE2eRegistroHttp = r.status; }, () => {});
      }
      return respuesta;
    };
    const tokenCsrf = async () => (await (await enviar('/api/v1/auth/csrf',
      {credentials:'same-origin',cache:'no-store'})).json()).token;
    window.gcE2eRepetirCierre = async () => {
      if (!cierre) return {estado:0};
      const [ruta, inicio] = cierre;
      const headers = new Headers(inicio.headers);
      headers.set('X-CSRF-TOKEN', await tokenCsrf());
      const r = await enviar(ruta,{...inicio,headers});
      return {estado:r.status,codigo:r.ok ? null : (await r.json()).codigo};
    };
    window.gcE2eSesionLista = () => Boolean(autorizacion);
    window.gcE2eApi = async (solicitudes) => {
      const respuestas = [];
      for (const {ruta, metodo, datos} of solicitudes) {
        if (ruta !== '/api/v1/ganaderias' && !ruta.startsWith('/api/v1/ganaderias/')) throw Error('Ruta de fixture inválida');
        const r = await enviar(ruta, {method:metodo ?? 'GET',credentials:'same-origin',cache:'no-store',
          headers:{Authorization:autorizacion,...(metodo ? {'X-CSRF-TOKEN':await tokenCsrf(),'Content-Type':'application/json'} : {})},
          ...(datos ? {body:JSON.stringify(datos)} : {})});
        respuestas.push({estado:r.status, cuerpo:await r.json()});
        if (!r.ok) break;
      }
      return respuestas;
    };
  })()
` })

async function api(...solicitudes) {
  const respuestas = await productor.evaluar(`window.gcE2eApi(${literal(solicitudes)})`)
  const fallo = respuestas.findIndex(r => r.estado >= 400)
  if (fallo >= 0) {
    const { estado, cuerpo } = respuestas[fallo]
    throw Error(`HTTP ${estado} (${cuerpo.codigo ?? 'sin código'}) en fixture ${fallo + 1}`)
  }
  return respuestas.map(r => r.cuerpo)
}

async function iniciar(p) {
  await p.abrir(origen + '/#iniciar-sesion')
  await esperarElemento(p, '#login-correo')
  await llenar(p, '#login-correo', correo)
  await llenar(p, '#login-contrasena', clave)
  await boton(p, 'Iniciar sesión', '#iniciar-sesion')
  await cuentaLista(p)
}

async function seleccionarFarm(p) {
  await pulsar(p, '.farm-option', farm)
  await esperarElemento(p, '#producer-title', farm)
}

async function navegar(p, vista, ancho = 1440) {
  const vistas = { inicio: 'Inicio', ganado: 'Mi ganado', sanidad: 'Sanidad', reproduccion: 'Reproducción',
    produccion: 'Producción', calendario: 'Calendario', anuncios: 'Anuncios', familia: 'Acceso familiar' }
  if (ancho < 768) await pulsar(p, '.gc-abrir-menu')
  await boton(p, vistas[vista], '.producer-sidebar')
  await esperarElemento(p, '.producer-content[aria-label="' + vistas[vista] + '"]')
}

async function ficha(p, nombre) {
  if (await p.evaluar(`Boolean(${elemento('.animal-detail-heading button', 'Volver al listado')})`)) {
    await boton(p, 'Volver al listado', '.animal-detail-heading')
  }
  await pulsar(p, '.animal-option', nombre)
  await esperarElemento(p, '.animal-detail-heading h4', nombre)
}

let rutaFarm, idPrimero, idSegundo
async function preparar() {
  await productor.abrir(origen + '/#crear-cuenta')
  await hasta(() => productor.evaluar(`(async () => {
    const r = await fetch('/api/health', {cache:'no-store'}); return r.ok && (await r.json()).status === 'UP';
  })()`), 'La API HTTPS no está saludable')
  await llenar(productor, '#registro-correo', correo)
  await llenar(productor, '#registro-contrasena', clave)
  await llenar(productor, '#registro-confirmacion', clave)
  await boton(productor, 'Crear mi cuenta', '#crear-cuenta')
  try {
    await esperarElemento(productor, '#register-title', 'Cuenta creada correctamente', '#crear-cuenta')
  } catch (error) {
    const estado = await productor.evaluar('window.gcE2eRegistroHttp ?? 0')
    throw Error(`No apareció la confirmación de registro. HTTP ${estado || 'sin respuesta'}`, { cause: error })
  }
  await iniciar(productor)
  if (solo === 'etapa3') {
    await hasta(() => productor.evaluar('window.gcE2eSesionLista?.()'), 'No hay sesión de fixture disponible')
    const farmId = randomUUID()
    await api({ ruta: '/api/v1/ganaderias', metodo: 'POST', datos: { id: farmId, nombre: farm } })
    rutaFarm = `/api/v1/ganaderias/${farmId}`
    const ejemplos = [
      [primero, 'HEMBRA', 'VAQUILLA', 'Brown Swiss'],
      [segundo, 'HEMBRA', 'VACA', 'Criolla'],
      ['Ternera sintética', 'HEMBRA', 'TERNERA', 'Cruce'],
      ['Toro sintético', 'MACHO', 'TORO', 'Simmental'],
    ]
    await api(...ejemplos.map(([nombre, sexo, categoria, raza]) => ({
      ruta: rutaFarm + '/animales', metodo: 'POST',
      datos: { animalId: randomUUID(), operationId: randomUUID(), tipo: 'CREAR_ANIMAL',
        schemaVersion: 2, baseVersion: 0, nombre, sexo, categoria, raza, observaciones: privado },
    })))
    const [pagina] = await api({ ruta: rutaFarm + '/animales' })
    idPrimero = pagina.items.find(a => a.nombre === primero).animalId
    idSegundo = pagina.items.find(a => a.nombre === segundo).animalId
    await productor.cdp('Page.reload')
    await cuentaLista(productor)
    await seleccionarFarm(productor)
    return
  }
  await llenar(productor, '#ganaderia-nombre', farm)
  await boton(productor, 'Crear ganadería')
  await esperarElemento(productor, '#producer-title', farm)
  const farmId = await productor.evaluar('document.querySelector(".producer-header select").value')
  assert.match(farmId, /^[0-9a-f-]{36}$/)
  rutaFarm = `/api/v1/ganaderias/${farmId}`
  await navegar(productor, 'ganado')
  await boton(productor, 'Nuevo bovino', '.gc-acciones-ganado')
  for (const nombre of [primero, segundo]) {
    await llenar(productor, '#animal-sexo', 'HEMBRA')
    await llenar(productor, '#animal-nombre', nombre)
    await llenar(productor, '#animal-categoria', 'VACA')
    await llenar(productor, '#animal-observaciones', privado)
    await boton(productor, 'Registrar animal', 'form.animal-form')
    await esperarElemento(productor, '.animal-option', nombre)
  }
  const [pagina] = await api({ ruta: rutaFarm + '/animales' })
  idPrimero = pagina.items.find(a => a.nombre === primero)?.animalId
  idSegundo = pagina.items.find(a => a.nombre === segundo)?.animalId
  assert.ok(idPrimero && idSegundo && idPrimero !== idSegundo)
}

async function campana(verificar = true) {
  const descripcion = `Campaña E2E ${id}`
  const agenda = '#agenda-sanitaria'
  await navegar(productor, 'calendario')
  await pulsar(productor, 'summary', 'Nueva actividad o campaña', agenda)
  await pulsar(productor, 'label.checkbox-field', 'Actividad colectiva', agenda)
  for (const nombre of [primero, segundo]) await pulsar(productor, 'label.checkbox-field', nombre, agenda)
  await boton(productor, 'Usar campaña de vacunación', agenda)
  await campoConEtiqueta(productor, 'Fecha prevista *', 'input', hoy.format(Date.now() + 86_400_000), agenda)
  await campoConEtiqueta(productor, 'Descripción *', 'textarea', descripcion, agenda)
  await boton(productor, 'Programar actividad', agenda)
  await texto(productor, 'Actividad programada.', agenda)
  await esperarElemento(productor, '.agenda-item .access-badge', 'Próxima')
  await boton(productor, 'Seleccionar atendidos', agenda)
  assert.equal(await productor.evaluar('document.querySelectorAll(".agenda-item form input:checked").length'), 0)
  await pulsar(productor, 'label.checkbox-field', primero, '.agenda-item form')
  await campoConEtiqueta(productor, 'Nombre de la vacuna', 'input', vacuna, '.agenda-item')
  await boton(productor, 'Confirmar atenciones', agenda)
  await texto(productor, `Sin atención confirmada: ${segundo}`, agenda)
  if (!verificar) return
  assert.deepEqual(await productor.evaluar('window.gcE2eRepetirCierre()'), { estado: 200, codigo: null },
    'El reintento debe ser idempotente')
  await captura(productor, '07-campana-realizada')
  await productor.abrir(origen)
  await cuentaLista(productor)
  await seleccionarFarm(productor)
  await navegar(productor, 'calendario')
  await texto(productor, `Sin atención confirmada: ${segundo}`, agenda)
  await navegar(productor, 'ganado')
  for (const nombre of [primero, segundo]) {
    await ficha(productor, nombre)
    await pulsar(productor, '[role=tab]', 'Sanidad')
    if (nombre === primero) await texto(productor, vacuna, '.vaccinations-panel')
    else await texto(productor, 'Aún no hay vacunaciones registradas.', '.vaccinations-panel')
  }
  const [a, b] = await api(...[idPrimero, idSegundo].map(animal => ({
    ruta: `${rutaFarm}/animales/${animal}/eventos-sanitarios`,
  })))
  assert.equal(a.length, 1, 'La campaña debe dejar exactamente un evento tras repetir el cierre')
  assert.equal(a[0].tipo, 'VACUNACION')
  assert.equal(b.length, 0, 'El participante sin atención no debe tener eventos')
}

const anuncioRuta = animal => `${rutaFarm}/animales/${animal}/anuncios`
async function abrirAnuncios(nombre) {
  await navegar(productor, 'ganado')
  await ficha(productor, nombre)
  await pulsar(productor, '[role=tab]', 'Anuncios')
  await pulsar(productor, 'summary', 'Anuncios de este animal')
  await esperarElemento(productor, 'h4', 'Preparar un anuncio', '[role=tabpanel]')
}

const panelAnuncios = '[role=tabpanel]:not([hidden]) details'
function tarjeta(titulo, elem) {
  return `(() => {
    const a = (${elemento('article', titulo, panelAnuncios)});
    if (a) a.dataset.gcE2e = 'actual';
    return a?.querySelector(${literal(elem)}) != null;
  })()`
}
async function guardarAnuncio(titulo, ubicacion, fotos = [], publicar = true, descripcion = 'Descripción sintética autorizada') {
  await campoConEtiqueta(productor, 'Título', 'input', titulo, panelAnuncios)
  await campoConEtiqueta(productor, 'Ubicación general', 'input', ubicacion, panelAnuncios)
  await campoConEtiqueta(productor, 'Precio solicitado en PEN', 'input', '100', panelAnuncios)
  await campoConEtiqueta(productor, 'Características públicas', 'textarea', descripcion, panelAnuncios)
  await boton(productor, 'Guardar anuncio', panelAnuncios)
  await hasta(() => productor.evaluar(tarjeta(titulo, 'input[type=file]')), 'No se creó el anuncio')
  for (const [i, foto] of fotos.entries()) {
    await esperarElemento(productor, 'article[data-gc-e2e=actual] input[type=file]:enabled')
    const { root } = await productor.cdp('DOM.getDocument')
    const { nodeId } = await productor.cdp('DOM.querySelector', {
      nodeId: root.nodeId, selector: 'article[data-gc-e2e=actual] input[type=file]',
    })
    await productor.cdp('DOM.setFileInputFiles', { nodeId, files: [foto] })
    await esperarElemento(productor, 'article[data-gc-e2e=actual] > p', `${i+1} fotos`)
  }
  if (publicar) {
    await boton(productor, 'Publicar', 'article[data-gc-e2e=actual]')
    await esperarElemento(productor, 'article[data-gc-e2e=actual] p', 'Publicado')
  }
  await productor.evaluar('document.querySelector("article[data-gc-e2e=actual]")?.removeAttribute("data-gc-e2e")')
}

async function catalogoPublico(p, ubicacion) {
  const destino = origen + '/#catalogo?' + new URLSearchParams({ ubicacion })
  if (await p.evaluar(`location.href === ${literal(destino)}`)) await p.abrir('about:blank')
  await p.abrir(destino)
}

async function catalogo() {
  await abrirAnuncios(segundo)
  const titulo = `Anuncio con foto ${id}`
  const png = join(carpeta, 'foto-sintetica.png')
  const base64 = await productor.evaluar(`(() => {
    const c=document.createElement('canvas'); c.width=240; c.height=120;
    const g=c.getContext('2d'); g.fillStyle='#315d47'; g.fillRect(0,0,240,120);
    g.fillStyle='#fffdf7'; g.font='18px sans-serif'; g.fillText('FOTO DE PRUEBA',32,64);
    return c.toDataURL('image/png').split(',')[1];
  })()`)
  await writeFile(png, Buffer.from(base64, 'base64'))
  await guardarAnuncio(titulo, zona, [png])
  const ruta = anuncioRuta(idSegundo)
  // Volumen para paginar mediante los mismos endpoints privados sobre PostgreSQL.
  const ids = await productor.evaluar('Array.from({length:20}, () => crypto.randomUUID())')
  const extras = ids.flatMap((anuncio, i) => [
    { ruta, metodo: 'POST', datos: { id: anuncio, version: 0, titulo: `Página E2E ${i + 1}`,
      caracteristicas: 'Ficha sintética', ubicacionGeneral: zona, precioPen: 101,
      autorizaContacto: false, genealogiaAutorizada: false } },
    { ruta: `${ruta}/${anuncio}/estado`, metodo: 'POST', datos: { accion: 'PUBLICAR', version: 1 } },
  ])
  await api(...extras)
  const publico = await navegador.pagina()
  try {
    await catalogoPublico(publico, zona)
    await pulsar(publico, 'a', 'Siguiente', '#catalogo .market-pagination')
    await esperarElemento(publico, 'span', 'Página 2', '#catalogo')
    await esperarElemento(publico, 'h3', titulo, '#catalogo')
    await hasta(() => publico.evaluar(`(() => {
      const img=document.querySelector('#catalogo img');
      img?.scrollIntoView({block:'center',behavior:'instant'});
      return img?.complete && img.naturalWidth===240;
    })()`), 'No se pudo cargar la foto pública real')
    const verificacion = await publico.evaluar(`(async () => {
      const datos = await (await fetch('/api/v1/catalogo?pagina=2&ubicacion='+encodeURIComponent(${literal(zona)}),
        {credentials:'omit',cache:'no-store'})).json();
      const anuncio = datos.items[0];
      const historial = await fetch(${literal(`${rutaFarm}/animales/${idSegundo}/eventos-sanitarios`)}, {credentials:'omit'});
      return { titulo:anuncio.titulo, invisible:!JSON.stringify(anuncio).includes(${literal(privado)}),
        sinCamposPrivados:!['animalId','ganaderiaId','observaciones','historial','contacto'].some(c=>anuncio[c]!=null),
        historial:historial.status };
    })()`)
    assert.deepEqual(verificacion, { titulo, invisible: true, sinCamposPrivados: true, historial: 401 })
    await captura(publico, '08-catalogo-pagina-2')
    await pulsar(publico, 'a', 'Anterior', '#catalogo .market-pagination')
    await esperarElemento(publico, 'span', 'Página 1', '#catalogo')
    if (await publico.evaluar('innerWidth < 864')) await boton(publico, 'Filtros', '#catalogo')
    await campoConEtiqueta(publico, 'Sexo', 'select', 'MACHO', '#catalogo')
    await boton(publico, 'Aplicar filtros', '#market-filters-panel')
    await texto(publico, 'No se encontraron anuncios', '#catalogo')
    await hasta(() => productor.evaluar(tarjeta(titulo, 'button')), 'No se encontró la tarjeta para pausar')
    await boton(productor, 'Pausar', 'article[data-gc-e2e=actual]')
    await esperarElemento(productor, 'article[data-gc-e2e=actual] p', 'Pausado')
    const sinFoto = await publico.evaluar(`(async () => {
      const r=await fetch('/api/v1/catalogo?pagina=2&ubicacion='+encodeURIComponent(${literal(zona)}),
        {credentials:'omit',cache:'no-store'});
      return r.ok && (await r.json()).items.length===0;
    })()`)
    assert.equal(sinFoto, true)
    await catalogoPublico(publico, zona)
    await esperarElemento(publico, '#catalogo article h3', 'Página E2E')
    assert.equal(await publico.evaluar(`Boolean(${elemento('a', 'Siguiente', '#catalogo .market-pagination')})`), false)
  } finally { await publico.cerrar() }
}

async function venta() {
  await abrirAnuncios(primero)
  const ubicacion = `Venta sintética ${id}`
  for (const n of [1, 2]) await guardarAnuncio(`Venta E2E ${n} ${id}`, ubicacion)
  const publico = await navegador.pagina()
  try {
    await catalogoPublico(publico, ubicacion)
    await esperarElemento(publico, 'h3', `Venta E2E 1 ${id}`, '#catalogo')
    await esperarElemento(publico, 'h3', `Venta E2E 2 ${id}`, '#catalogo')
    await boton(productor, 'Registrar como vendido', '[role=tabpanel]:not([hidden])')
    await pulsar(productor, '[role=tab]', 'General')
    await texto(productor, 'Vendido', '.animal-detail')
    await pulsar(productor, '[role=tab]', 'Anuncios')
    await pulsar(productor, 'summary', 'Anuncios de este animal')
    await esperarElemento(productor, 'article p', 'Cerrado por venta', panelAnuncios)
    assert.equal(await productor.evaluar(`[...document.querySelectorAll(${literal(panelAnuncios + ' article p')})]
      .filter(e=>e.innerText.includes('Cerrado por venta')).length`), 2)
    await captura(productor, '09-anuncios-cerrados')
    await catalogoPublico(publico, ubicacion)
    await texto(publico, 'No se encontraron anuncios', '#catalogo')
    assert.equal(await publico.evaluar(`(async () => {
      const r=await fetch('/api/v1/catalogo/reportes-disponibles',{credentials:'omit'});
      return r.ok && (await r.json()).recepcionExperimental===false;
    })()`), true, 'Los reportes deben seguir desactivados')
    assert.equal(await productor.evaluar(`Boolean(${elemento('summary', 'Moderación del catálogo')})`), false)
    await pulsar(productor, '[role=tab]', 'Sanidad')
    await texto(productor, vacuna, '.vaccinations-panel')
    await pulsar(productor, '[role=tab]', 'General')
    await texto(productor, privado, '.animal-detail')
  } finally { await publico.cerrar() }
}

async function interfaz() {
  const anuncio = `Anuncio responsivo ${id}`
  const ubicacion = `Zona responsiva ${id}`
  await abrirAnuncios(segundo)
  await guardarAnuncio(anuncio, ubicacion)
  for (const ancho of [1440, 768, 360]) {
    const opciones = { ancho, alto: ancho === 360 ? 800 : 980, movil: ancho === 360 }
    const p = await navegador.pagina(opciones)
    const comprobarAncho = async pagina => {
      const vista = await pagina.evaluar(`({ancho:innerWidth, util:document.documentElement.clientWidth,
        desplazamiento:document.documentElement.scrollWidth})`)
      assert.equal(vista.ancho, ancho, 'Viewport distinto del esperado')
      assert.ok(vista.desplazamiento <= vista.util, `Desborde a ${ancho} px: ${vista.desplazamiento} > ${vista.util}`)
    }
    try {
      await iniciar(p)
      await seleccionarFarm(p)
      await navegar(p, 'ganado', ancho)
      await esperarElemento(p, 'h3', 'Mis animales')
      await boton(p, 'Nuevo bovino', '.gc-acciones-ganado')
      for (const selector of ['#animal-sexo', '#animal-nombre', '#animal-observaciones']) await esperarElemento(p, selector)
      await comprobarAncho(p)
      await boton(p, 'Volver al listado', '.animal-entry')
      await ficha(p, primero)
      for (const tab of ['General', 'Sanidad', 'Reproducción', 'Peso', 'Genealogía', 'Anuncios']) {
        await pulsar(p, '[role=tab]', tab)
        await esperarElemento(p, '[role=tab][aria-selected=true]', tab)
        await comprobarAncho(p)
      }
      await pulsar(p, '[role=tab]', 'General')
      await p.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowRight', code: 'ArrowRight' })
      await p.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight' })
      await esperarElemento(p, '[role=tab][aria-selected=true]:focus', 'Sanidad')
      assert.ok(await p.evaluar(`[...document.querySelectorAll('[role=tab]')].every(tab =>
        tab.id && document.getElementById(tab.getAttribute('aria-controls'))?.getAttribute('aria-labelledby')===tab.id)`))
      await captura(p, `ux-${ancho}-ficha`)
      for (const destino of ['sanidad', 'reproduccion', 'produccion', 'calendario', 'anuncios', 'familia', 'inicio']) {
        await navegar(p, destino, ancho)
        await comprobarAncho(p)
        assert.equal(await p.evaluar(`Boolean(${elemento('[role=alert]', '')})`), false, `Alerta visible en ${destino}`)
      }
      assert.equal(p.excepciones.length, 0, `Excepciones JavaScript a ${ancho} px`)
    } finally { await p.cerrar() }
    const visita = await navegador.pagina(opciones)
    try {
      await catalogoPublico(visita, ubicacion)
      await esperarElemento(visita, '#catalogo article', anuncio)
      await comprobarAncho(visita)
      await captura(visita, `ux-${ancho}-catalogo`)
    } finally { await visita.cerrar() }
  }
}

async function etapa3() {
  const titulo = 'Vaca criolla · Muestra de Ayacucho'
  const descripcion = 'Anuncio sintético de demostración. Imágenes ilustrativas generadas para la marca.'
  const recursos = ['ganado-andino.png', 'vaca-y-cria.png', 'ganado-atardecer.png']
    .map(nombre => resolve('img/marca', nombre))
  const vertical = join(carpeta, '..', 'muestra-vertical.png')
  const datosVertical = await productor.evaluar(`(() => {
    const lienzo = document.createElement('canvas'); lienzo.width = 240; lienzo.height = 360;
    const dibujo = lienzo.getContext('2d'); dibujo.fillStyle='#123d2b'; dibujo.fillRect(0,0,240,360);
    dibujo.strokeStyle='#d6e2da'; dibujo.lineWidth=4; dibujo.strokeRect(8,8,224,344);
    dibujo.fillStyle='#fff'; dibujo.font='16px sans-serif'; dibujo.fillText('Muestra vertical · E2E',42,180);
    return lienzo.toDataURL().split(',')[1];
  })()`)
  await writeFile(vertical, Buffer.from(datosVertical, 'base64'))
  await abrirAnuncios(segundo)
  await guardarAnuncio(titulo, zona, [recursos[0], vertical, recursos[2], recursos[1], recursos[0]], false, descripcion)
  const ruta = anuncioRuta(idSegundo)
  let [[borrador]] = await api({ ruta })
  assert.equal(borrador.fotos.length, 5)
  const alcance = 'article[data-gc-e2e=actual]'
  const marcar = () => hasta(() => productor.evaluar(tarjeta(titulo, 'button')), 'Anuncio de prueba no disponible')
  await marcar()
  await boton(productor, 'Editar anuncio', alcance)
  await campoConEtiqueta(productor, 'Precio solicitado en PEN', 'input', '2400', panelAnuncios)
  await boton(productor, 'Guardar anuncio', panelAnuncios)
  await texto(productor, 'Anuncio guardado.', panelAnuncios)
  ;[[borrador]] = await api({ ruta })
  assert.equal(borrador.datos.precioPen, 2400)
  const publicoUrl = '/api/v1/catalogo/' + borrador.id
  await marcar()
  await boton(productor, 'Vista previa de tarjeta', alcance)
  await esperarElemento(productor, '.market-preview .market-card h3', titulo)
  await boton(productor, 'Cerrar vista previa', '.market-preview')
  await esperarElemento(productor, 'button:focus', 'Vista previa de tarjeta', alcance)
  await boton(productor, 'Vista previa de la ficha', alcance)
  await esperarElemento(productor, '.market-preview .market-detail h3', titulo)
  await hasta(() => productor.evaluar('document.querySelector(".market-preview img[src^=blob]")?.naturalWidth > 0'),
    'La foto privada no cargó')
  await capturarCatalogo(productor, '01-gestion-y-previa-1440')
  await cambiarAncho(productor, 390)
  await comprobarAncho(productor, 390)
  await productor.evaluar('document.querySelector(".market-preview")?.scrollIntoView({block:"start"})')
  await capturarCatalogo(productor, '09-gestion-y-previa-390')
  await cambiarAncho(productor, 1440)
  await boton(productor, 'Cerrar vista previa', '.market-preview')
  const publicado = await navegador.pagina()
  const verificarNoPublico = async p => {
    const rutaFoto = publicoUrl + '/fotos/' + borrador.fotos[0]
    const estado = await p.evaluar(`Promise.all([${literal(publicoUrl)}, ${literal(rutaFoto)}].map(async u =>
      (await fetch(u,{cache:'no-store',credentials:'omit'})).status))`)
    assert.deepEqual(estado, [404, 404], 'PDP o foto no públicas expuestas')
  }
  const filtro = { q: 'Ayacucho', ubicacion: zona, sexo: 'HEMBRA', orden: 'PRECIO_ASC' }
  const hash = '#catalogo?' + new URLSearchParams(filtro)
  const urlFicha = origen + '/#catalogo/' + borrador.id
  try {
    await publicado.abrir(origen + '/#catalogo')
    await esperarElemento(publicado, '#catalogo h1', 'Catálogo público')
    await verificarNoPublico(publicado)
    await boton(productor, 'Publicar', alcance)
    await esperarElemento(productor, alcance + ' p', 'Publicado')
    await abrirAnuncios(primero)
    await guardarAnuncio('Vaquilla sintética · Ayacucho', zona, [recursos[1]], true, descripcion)
    await abrirAnuncios('Ternera sintética')
    await guardarAnuncio('Animal sin fotografía · Ayacucho', zona, [], true, descripcion)
    await abrirAnuncios('Toro sintético')
    await guardarAnuncio('Toro Simmental · Ayacucho', zona, [recursos[2]], true, descripcion)
    await publicado.abrir('about:blank')
    await publicado.abrir(origen + '/' + hash)
    await esperarTotal(publicado, 3)
    await esperarElemento(publicado, '.market-filters h2', 'Filtros')
    await comprobarAlineacion(publicado)
    await esperarElemento(publicado, '.market-photo-placeholder', 'Sin fotografía del animal')
    await capturarCatalogo(publicado, '02-catalogo-1440')
    await pulsar(publicado, 'a', titulo, '.market-card h3')
    await esperarElemento(publicado, '.market-detail h1', titulo)
    await hasta(() => publicado.evaluar('document.querySelector(".market-gallery-main img")?.naturalWidth > 0'),
      'No cargó la fotografía principal')
    assert.equal(await publicado.evaluar('document.querySelectorAll(".market-thumbs button").length'), 5)
    await boton(publicado, 'Ampliar foto', '.market-gallery-main')
    await esperarElemento(publicado, '.market-dialog[open]')
    await publicado.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowRight', code: 'ArrowRight' })
    await publicado.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight' })
    await esperarElemento(publicado, '.market-dialog[open] span', '2 de 5')
    await hasta(() => publicado.evaluar(`(() => {const i=document.querySelector('.market-dialog[open] img[data-lista="true"]'); return i && i.naturalHeight>i.naturalWidth && getComputedStyle(i).objectFit==='contain'})()`), 'La foto vertical no se amplió completa')
    await capturarCatalogo(publicado, '12-galeria-ampliada-1440', '.market-dialog[open]')
    await publicado.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape' })
    await publicado.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' })
    await esperarElemento(publicado, '.market-zoom:focus', 'Ampliar foto')
    await capturarCatalogo(publicado, '03-ficha-1440')
    await pulsar(publicado, 'a', 'Volver al catálogo', '#catalogo')
    await esperarTotal(publicado, 3)
    const vuelta = await publicado.evaluar('location.hash')
    assert.deepEqual(Object.fromEntries(new URLSearchParams(vuelta.split('?')[1])), filtro)

    for (let i = 0; i < 2; i++) await pulsar(publicado, 'button[aria-pressed=false]', 'Comparar', '.market-card')
    await pulsar(publicado, 'a', 'Comparador (2)', '.market-navigation')
    await esperarElemento(publicado, '.market-compare thead a', 'Vaquilla sintética')
    assert.equal(await publicado.evaluar('document.querySelectorAll(".market-compare thead th").length'), 3)
    await pulsar(publicado, 'a', 'Catálogo', '.market-navigation')
    await pulsar(publicado, 'button[aria-pressed=false]', 'Comparar', '.market-card')
    await pulsar(publicado, 'a', 'Comparador (3)', '.market-navigation')
    await esperarElemento(publicado, '.market-compare thead a', titulo)
    assert.equal(await publicado.evaluar('document.querySelectorAll(".market-compare thead th").length'), 4)
    await capturarCatalogo(publicado, '04-comparador-1440')
    await cambiarAncho(publicado, 390)
    await comprobarAncho(publicado, 390)
    await capturarCatalogo(publicado, '10-comparador-390')
    assert.equal(await publicado.evaluar(`(() => {
      const tabla=document.querySelector('.market-compare')
      const etiqueta=tabla.querySelector('th')
      const inicial=etiqueta.getBoundingClientRect().left
      tabla.scrollLeft=tabla.scrollWidth
      return tabla.scrollLeft>0 && Math.abs(etiqueta.getBoundingClientRect().left-inicial)<2
    })()`), true, 'El scroll queda en la tabla y los atributos permanecen visibles')
    await cambiarAncho(publicado, 1440)
    await pulsar(publicado, 'button', 'Quitar', '.market-compare')
    await esperarElemento(publicado, '.market-navigation a', 'Comparador (2)')
    await boton(publicado, 'Limpiar comparación', '.market-comparison')
    await esperarElemento(publicado, '.market-message', 'Selecciona anuncios')

    await productor.abrir(urlFicha)
    await esperarElemento(productor, '.market-detail h1', titulo)
    await boton(productor, 'Guardar favorito', '.market-detail-actions')
    await esperarElemento(productor, 'button[aria-pressed=true]', 'Quitar favorito', '.market-detail-actions')
    await productor.cdp('Page.reload')
    await esperarElemento(productor, 'button[aria-pressed=true]', 'Quitar favorito', '.market-detail-actions')
    await pulsar(productor, 'a', 'Favoritos', '.market-navigation')
    await esperarElemento(productor, '.market-card h3', titulo)
    await capturarCatalogo(productor, '05-favoritos-1440')
    await cambiarAncho(productor, 390)
    await comprobarAncho(productor, 390)
    await capturarCatalogo(productor, '11-favoritos-390')
    await cambiarAncho(productor, 1440)
    await productor.abrir(origen+'/'+hash)
    const disponibles = '.market-card .market-actions'
    for (let n=2;n<=3;n++) {
      await pulsar(productor, 'button:not(:disabled)', 'Guardar favorito', disponibles)
      await hasta(() => productor.evaluar(`Array.from(document.querySelectorAll('.market-card [aria-pressed=true]')).filter(b=>b.textContent==='Quitar favorito').length===${n}`),
        'No se registró el favorito adicional')
    }
    await pulsar(productor, 'a', 'Favoritos', '.market-navigation')
    await esperarTotal(productor, 3)
    assert.equal(await productor.evaluar(`[...document.querySelectorAll('.market-favorites .market-card')].every(c=>c.getBoundingClientRect().width<520)`),true)
    await pulsar(productor, 'button', 'Quitar favorito', '.market-favorites')
    await hasta(() => productor.evaluar("document.querySelector('.market-total')?.textContent==='2 anuncios'"),'No se quitó el favorito')
    await pulsar(productor, 'button', 'Quitar favorito', '.market-favorites')
    await hasta(() => productor.evaluar("document.querySelector('.market-total')?.textContent==='1 anuncio'"),'No se quitó el favorito')
    await pulsar(productor, 'button', 'Quitar favorito', '.market-favorites')
    await esperarElemento(productor, '.market-message', 'Aún no tienes favoritos disponibles.')
    await productor.abrir(urlFicha)
    await boton(productor, 'Guardar favorito', '.market-detail-actions')
    await esperarElemento(productor, 'button[aria-pressed=true]', 'Quitar favorito', '.market-detail-actions')
    await publicado.abrir(origen + '/#catalogo/favoritos')
    await esperarElemento(publicado, '.market-message', 'Aún no tienes favoritos disponibles.')

    for (const ancho of [320, 390, 768, 1024, 1440, 1920]) {
      const p = await navegador.pagina({ ancho, alto: 940, movil: ancho < 768 })
      try {
        await p.abrir(origen + '/' + hash)
        await esperarTotal(p, 3)
        await comprobarAncho(p, ancho)
        if (ancho === 390) {
          const posicion = await p.evaluar("document.querySelector('.market-card').getBoundingClientRect().top")
          assert.ok(posicion < 570, 'Las tarjetas deben comenzar antes de 570 px en móvil')
          await capturarCatalogo(p, '06-catalogo-390')
          await boton(p, 'Filtros (2)', '#filtros-catalogo')
          await esperarElemento(p, '#market-filters-panel h2', 'Filtros')
          await capturarCatalogo(p, '13-filtros-390', '#filtros-catalogo')
          await p.evaluar("document.querySelector('#market-filters-panel select').focus()")
          await p.cdp('Input.dispatchKeyEvent', {type:'rawKeyDown',key:'Escape',code:'Escape'})
          await esperarElemento(p, '.market-filter-toggle:focus', 'Filtros')
          await boton(p, 'Menú', '.site-header')
          await esperarElemento(p, '#site-nav a', 'Iniciar sesión')
          await boton(p, 'Menú', '.site-header')
        }
        await p.abrir(urlFicha)
        await esperarElemento(p, '.market-detail h1', titulo)
        await comprobarAncho(p, ancho)
        if (ancho === 390 || ancho === 768) await capturarCatalogo(p, `0${ancho === 390 ? '7' : '8'}-ficha-${ancho}`)
        if (ancho === 390) {
          await p.cdp('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1})
          const punto=await p.evaluar(`(() => {
            const r=document.querySelector('.market-gallery-main').getBoundingClientRect()
            return {x:Math.round(r.left+r.width*.78),y:Math.round(r.top+r.height/2)}
          })()`)
          await p.cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[punto]})
          await p.cdp('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...punto,x:punto.x-110}]})
          await p.cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
          await esperarElemento(p, '.market-gallery-controls span', '2 de 5')
          await p.cdp('Network.enable')
          await p.cdp('Network.setCacheDisabled',{cacheDisabled:true})
          await p.cdp('Network.setBlockedURLs',{urls:[`*${publicoUrl}/fotos/${borrador.fotos[0]}`]})
          await p.abrir('about:blank')
          await p.abrir(urlFicha)
          await esperarElemento(p, '.market-gallery-main .market-photo-placeholder', 'Foto no disponible')
          await p.cdp('Network.setBlockedURLs',{urls:[]})
        }
        assert.equal(p.excepciones.length,0,`Errores JavaScript inesperados a ${ancho} px`)
      } finally { await p.cerrar() }
    }

    await volverAGanaderia()
    await abrirAnuncios(segundo)
    await marcar()
    await boton(productor, 'Pausar', alcance)
    await esperarElemento(productor, alcance + ' p', 'Pausado')
    await verificarNoPublico(publicado)
    await publicado.abrir(urlFicha)
    await esperarElemento(publicado, '[role=alert]', 'Este anuncio no está disponible.')
    await pulsar(productor, 'a', 'Catálogo público')
    await pulsar(productor, 'a', 'Favoritos', '.market-navigation')
    await esperarElemento(productor, '.market-message', 'Aún no tienes favoritos disponibles.')
    await volverAGanaderia()
    await abrirAnuncios(segundo)
    await marcar()
    await boton(productor, 'Reactivar', alcance)
    await esperarElemento(productor, alcance + ' p', 'Publicado')
    await publicado.abrir('about:blank')
    await publicado.abrir(urlFicha)
    await esperarElemento(publicado, '.market-detail h1', titulo)
    const almacenApi = await publicado.evaluar(`(async () =>
      (await Promise.all((await caches.keys()).map(async nombre =>
        (await (await caches.open(nombre)).keys()).some(req => new URL(req.url).pathname.startsWith('/api/'))
      ))).some(Boolean))()`)
    assert.equal(almacenApi, false)
    assert.equal(await publicado.evaluar(`Object.keys(localStorage).some(k=>/catalog|favorit|compar/i.test(k))`),false)
    await marcar()
    await boton(productor, 'Retirar', alcance)
    await esperarElemento(productor, alcance + ' p', 'Retirado')
    await verificarNoPublico(publicado)
    await comprobarPaginacionEtapa3(publicado, idSegundo)
    await comprobarVentaEtapa3(publicado)
    if (process.env.GC_E2E_GUARDAR_CUENTA === 'true' && process.platform === 'win32') {
      const proteger = spawnSync('powershell.exe', ['-NoProfile', '-Command',
        '$p=[Console]::In.ReadToEnd(); ConvertTo-SecureString $p -AsPlainText -Force | ConvertFrom-SecureString'],
        { input: clave, encoding: 'utf8', windowsHide: true })
      assert.equal(proteger.status, 0, 'No se pudo proteger la cuenta de revisión')
      await writeFile(resolve('.cache/etapa3-local/cuenta-revision.local.json'),
        JSON.stringify({ correo, claveDpapi: proteger.stdout.trim() }))
    }
  } finally { await publicado.cerrar() }
}

async function comprobarAlineacion(pagina) {
  const diferencia = await pagina.evaluar(`(() => {
    const tarjetas = [...document.querySelectorAll('.market-grid .market-card')]
    const alturas = tarjetas.map(t=>t.querySelector('.market-price').getBoundingClientRect().top)
    return Math.max(...alturas)-Math.min(...alturas)
  })()`)
  assert.ok(diferencia<=2,'Los precios de una fila deben compartir altura')
}

async function capturarCatalogo(pagina, nombre, ambito = 'body') {
  await hasta(() => pagina.evaluar(`[...document.querySelectorAll(${literal(ambito+' img[data-lista]')})]
    .filter(imagen=>{const r=imagen.getBoundingClientRect();return r.top<innerHeight && r.bottom>0 && r.width>0})
    .every(imagen=>imagen.complete && imagen.naturalWidth>0 && imagen.dataset.lista==='true')`),
    'Una imagen visible no terminó de decodificarse')
  await captura(pagina,nombre)
}

async function comprobarPaginacionEtapa3(publico, animal) {
  const ruta = anuncioRuta(animal)
  const ubicacion = 'Prueba de paginación ' + id
  const ids = Array.from({ length: 21 }, () => randomUUID())
  await api(...ids.flatMap((anuncio, i) => [
    { ruta, metodo: 'POST', datos: { id: anuncio, version: 0, titulo: `Paginación sintética ${i + 1}`,
      caracteristicas: 'Caso de prueba sin fotografía', ubicacionGeneral: ubicacion,
      precioPen: i < 20 ? 100 : 200, autorizaContacto: false, genealogiaAutorizada: false } },
    { ruta: `${ruta}/${anuncio}/estado`, metodo: 'POST', datos: { accion: 'PUBLICAR', version: 1 } },
  ]))
  await publico.abrir('about:blank')
  await publico.abrir(origen + '/#catalogo?' + new URLSearchParams({ ubicacion, orden: 'PRECIO_ASC' }))
  await esperarTotal(publico, 21)
  assert.equal(await publico.evaluar('document.querySelectorAll(".market-grid .market-card").length'), 20)
  await pulsar(publico, 'a', 'Siguiente', '.market-pagination')
  await esperarElemento(publico, '.market-pagination span', 'Página 2')
  await esperarElemento(publico, '.market-card h3', 'Paginación sintética 21')
  assert.equal(await publico.evaluar('document.querySelectorAll(".market-grid .market-card").length'), 1)
}

async function comprobarVentaEtapa3(publico) {
  await abrirAnuncios('Toro sintético')
  const nombre = 'Toro Simmental · Ayacucho'
  const [pagina] = await api({ ruta: rutaFarm + '/animales' })
  const toro = pagina.items.find(a => a.nombre === 'Toro sintético').animalId
  const [anuncios] = await api({ ruta: anuncioRuta(toro) })
  const anuncio = anuncios.find(a => a.datos.titulo === nombre)
  assert.equal(anuncio.estado, 'PUBLICADO')
  const rutaPublica = '/api/v1/catalogo/' + anuncio.id
  await boton(productor, 'Registrar como vendido', '[role=tabpanel]:not([hidden])')
  await pulsar(productor, '[role=tab]', 'General')
  await texto(productor, 'Vendido', '.animal-detail')
  await texto(productor, privado, '.animal-detail')
  const [cerrados] = await api({ ruta: anuncioRuta(toro) })
  assert.equal(cerrados.find(a => a.id === anuncio.id).estado, 'CERRADO_VENTA')
  const codigos = await publico.evaluar(`Promise.all([${literal(rutaPublica)},${literal(rutaPublica + '/fotos/' + anuncio.fotos[0])}]
    .map(async u => (await fetch(u,{cache:'no-store',credentials:'omit'})).status))`)
  assert.deepEqual(codigos, [404, 404])
}

async function volverAGanaderia() {
  await productor.abrir('about:blank')
  await productor.abrir(origen + '/#mis-ganaderias')
  await seleccionarFarm(productor)
}

async function esperarTotal(pagina, total) {
  const estado = await hasta(() => pagina.evaluar(`document.querySelector('.market-total, #catalogo [role=alert]')?.textContent || null`),
    'El catálogo no respondió al filtro')
  assert.equal(estado, total + ' anuncios', 'Total del catálogo filtrado')
}

async function cambiarAncho(pagina, ancho) {
  await pagina.cdp('Emulation.setDeviceMetricsOverride', {
    width: ancho, height: 980, deviceScaleFactor: 1, mobile: ancho < 768, screenWidth: ancho, screenHeight: 980,
  })
}

async function comprobarAncho(pagina, ancho) {
  const vista = await pagina.evaluar(`({ancho:innerWidth, util:document.documentElement.clientWidth,
    desplazamiento:document.documentElement.scrollWidth})`)
  assert.equal(vista.ancho, ancho, 'Viewport distinto del esperado')
  assert.ok(vista.desplazamiento <= vista.util, `Desborde a ${ancho} px: ${vista.desplazamiento} > ${vista.util}`)
}

async function ejecutar(prueba, accion) {
  try {
    await accion()
    resultados.push({ prueba, resultado: 'aprobada' })
    console.log(`OK    ${prueba}`)
  } catch (error) {
    resultados.push({ prueba, resultado: 'fallida', detalle: error.message })
    console.log(`FALLO ${prueba}: ${error.message}`)
  }
}

try {
  await ejecutar('Preparación por HTTPS', preparar)
  if (resultados[0].resultado === 'aprobada') {
    if (!solo || solo === '07') await ejecutar('SPEC-07', campana)
    if (!solo || solo === '08') await ejecutar('SPEC-08', catalogo)
    if (!solo || solo === '09') {
      if (solo === '09') await ejecutar('Preparación sanitaria de SPEC-09', () => campana(false))
      await ejecutar('SPEC-09', venta)
    }
    if (!solo || solo === 'ux') await ejecutar('UX/UI', interfaz)
    if (solo === 'etapa3') await ejecutar('Etapa 3 · catálogo, PDP y gestión', etapa3)
  }
} finally {
  navegador.cerrar()
  await writeFile(join(carpeta, 'resultado.json'), JSON.stringify({ origen, base, resultados }, null, 2) + '\n')
  console.log(`Evidencias: ${carpeta}`)
  process.exitCode = resultados.some(r => r.resultado === 'fallida') ? 1 : 0
}
