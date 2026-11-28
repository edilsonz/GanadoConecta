import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { abrirChrome, campo, esperarElemento, hasta, pulsar } from './chrome.mjs'
import { cuentas, correo, evidencia, ganaderiaOffline, origen } from './demostracion-integral.mjs'

const datos = await cuentas()
const desde = new Date(Date.parse(datos.fecha) - 365 * 86400000).toISOString().slice(0, 10)
const inventario = JSON.parse(await readFile(evidencia + '/inventario.json', 'utf8'))
const lucero = inventario.find(x => x.nombre === 'Lucero')
const navegador = await abrirChrome(process.env.GC_E2E_CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  process.env.GC_E2E_CERT ?? '.cache/sprint2-tls/servido.pem')
const btn = (p, t, a) => pulsar(p, 'button', t, a)
const nav = (p, t) => btn(p, t, '.producer-sidebar')
const resultados = []
const txt = (p, s, t) => esperarElemento(p, s, t)

async function caso(nombre, tarea) {
  try {
    const detalle = await tarea()
    resultados.push({ nombre, estado: 'APROBADO', ...(detalle ? { detalle } : {}) })
    console.log('OK ' + nombre)
  } catch (error) {
    resultados.push({ nombre, estado: 'PENDIENTE', motivo: error.message.split('\n')[0] })
    console.error('PENDIENTE ' + nombre + ' · ' + error.message.split('\n')[0])
    process.exitCode = 1
  }
}

async function entrar(p, perfil) {
  await p.abrir(origen + '/#iniciar-sesion')
  assert.ok(await campo(p, '#login-correo', correo(perfil)))
  assert.ok(await campo(p, '#login-contrasena', datos.claves[perfil]))
  await btn(p, 'Iniciar sesión', '#iniciar-sesion')
  await txt(p, '#iniciar-sesion .session-email', correo(perfil))
}

async function captura(p, nombre, selector) {
  if (selector) await p.evaluar(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({block:'start',behavior:'instant'})`)
  assert.equal(await p.evaluar('document.documentElement.scrollWidth > innerWidth'), false)
  await p.captura(evidencia + '/' + nombre + '.png')
}

async function abrirFicha(p, animal) {
  await pulsar(p, '.animal-option', animal)
  await txt(p, '.animal-detail-heading h4', animal)
}

const p = await navegador.pagina({ ancho: 1440, alto: 1000 })
const publicPage = await navegador.pagina({ ancho: 1440, alto: 1000 })
const admin = await navegador.pagina({ ancho: 1440, alto: 1000 })
const respuestas = []
try {
  await caso('Portada actualizada y catálogo de visitante', async () => {
    await publicPage.abrir(origen)
    await txt(publicPage, '.hero h1', 'Todo conectado.')
    await hasta(() => publicPage.evaluar(`document.querySelector('.hero-photo img')?.naturalWidth>0`), 'Imagen de portada no cargada')
    await captura(publicPage, '01-portada')
    await publicPage.abrir(origen + '/#catalogo')
    await pulsar(publicPage, 'summary', 'Ver anuncios de ganado', '#catalogo')
    await txt(publicPage, '#catalogo h3', 'Demo GanadoConecta')
    await captura(publicPage, '10-catalogo', '#catalogo article')
  })
  await entrar(p, 'propietario')
  await pulsar(p, '.farm-option', 'Ganadería Demo GanadoConecta')
  await caso('Dashboard y listado de 30 vacunos', async () => {
    await txt(p, '#producer-title', 'Ganadería Demo GanadoConecta')
    await txt(p, '.dashboard-metrics .workspace-metrics', 'Eventos sanitarios')
    await captura(p, '02-dashboard', '.producer-header')
    await nav(p, 'Mi ganado')
    await txt(p, '.animal-option', '')
    if (await p.evaluar(`document.querySelectorAll('.animal-option').length<30`)) await btn(p, 'Cargar más')
    await hasta(() => p.evaluar(`document.querySelectorAll('.animal-option').length===30`), 'Listado de 30 animales incompleto')
    const clip = await p.evaluar(`(() => {
      const filas=[...document.querySelectorAll('.animal-option')];
      const inicio=filas[0].getBoundingClientRect(), fin=filas.at(-1).getBoundingClientRect();
      return {x:inicio.left+scrollX-12,y:inicio.top+scrollY-8,width:inicio.width+24,
        height:fin.bottom-inicio.top+16,scale:1};
    })()`)
    const imagen = await p.cdp('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: true, clip })
    await writeFile(evidencia + '/03-listado.png', Buffer.from(imagen.data, 'base64'))
  })
  await caso('Ficha, sanidad, reproducción, peso y genealogía', async () => {
    await abrirFicha(p, 'Lucero')
    await captura(p, '04-ficha', '.animal-detail')
    await btn(p, 'Sanidad', '[role=tablist]')
    await txt(p, '.vaccinations-panel li', 'Vacunación demostrativa')
    await captura(p, '05-sanidad', '.animal-detail')
    await btn(p, 'Reproducción', '[role=tablist]')
    await txt(p, '.reproduction-panel li', 'Monta')
    await captura(p, '06-reproduccion', '.animal-detail')
    await btn(p, 'Genealogía', '[role=tablist]')
    await txt(p, '.genealogy-panel', 'Estrellita')
    await captura(p, '07-genealogia', '.animal-detail')
    await btn(p, 'Peso', '[role=tablist]')
    await txt(p, 'section[aria-label="Peso"] [role=img]', '')
    await captura(p, '08-peso', '.animal-detail')
    await btn(p, 'Cerrar', '.animal-detail-heading')
    await abrirFicha(p, 'Nube')
    await txt(p, '.animal-detail', 'Vendido')
    await btn(p, 'Anuncios', '[role=tablist]')
    const panelAnuncios = '.animal-detail [role=tabpanel]:not([hidden]) details.health-history'
    await txt(p, panelAnuncios + ' summary', 'Anuncios de este animal')
    await p.evaluar(`document.querySelector(${JSON.stringify(panelAnuncios)}).open=true`)
    await btn(p, 'Actualizar anuncios', panelAnuncios)
    await txt(p, panelAnuncios + ' article p', 'Cerrado por venta')
    await captura(p, '11-venta', '.animal-detail')
  })
  await caso('Calendario con campañas y acceso familiar', async () => {
    await nav(p, 'Calendario')
    assert.ok(await campo(p, '#agenda-sanitaria .animals-list-heading select', ''))
    await txt(p, '.agenda-item', 'Demo · Campaña')
    await captura(p, '09-agenda', '.agenda-item')
    await nav(p, 'Acceso familiar')
    await pulsar(p, 'summary', 'Acceso familiar')
    await txt(p, '.farm-family-panel', 'EDITOR')
    await txt(p, '.farm-family-panel', 'LECTOR')
    await captura(p, '12-familia', '.farm-family-panel')
  })
  await caso('Reportes calculados', async () => {
    await nav(p, 'Reportes')
    await txt(p, '#titulo-reportes', 'Reportes')
    assert.ok(await campo(p, '.reportes-panel input[type=date]', desde))
    await btn(p, 'Consultar reporte', '.reportes-panel')
    await txt(p, '#reporte-productivo', 'Reporte productivo')
    await captura(p, '13-reportes', '.reportes-panel')
  })
  await caso('Inferencia local con referencias de Lucero', async () => {
    await nav(p, 'Análisis y alertas')
    await hasta(() => p.evaluar(`document.querySelector('.analisis-filtros select')?.options.length>1`), 'Animales sin cargar')
    if (!await p.evaluar(`[...document.querySelectorAll('.analisis-filtros select option')].some(o=>o.textContent.includes('Lucero'))`)) {
      await btn(p, 'Cargar más animales', '.analisis-panel')
    }
    await hasta(() => p.evaluar(`[...document.querySelectorAll('.analisis-filtros select option')].some(o=>o.textContent.includes('Lucero'))`), 'Lucero no aparece en el selector')
    assert.ok(await campo(p, '.analisis-filtros input[type=date]', desde))
    assert.ok(await campo(p, '.analisis-filtros select', lucero.id))
    await btn(p, 'Consultar análisis', '.analisis-filtros')
    await txt(p, '.asistente-ambito', 'Lucero')
    const preguntas = [
      ['PESO', '¿Cuánto cambió el peso entre sus últimos pesajes?'],
      ['PESO', '¿Cuáles son los dos últimos pesos registrados de Lucero?'],
      ['SANIDAD', '¿Qué registros sanitarios constan para Lucero?'],
      ['REPRODUCCION', '¿Qué eventos reproductivos constan para Lucero?'],
    ]
    for (const [tema, pregunta] of preguntas) {
      assert.ok(await campo(p, '.asistente-formulario select', tema))
      assert.ok(await campo(p, '.asistente-formulario input', pregunta))
      await btn(p, 'Preguntar', '.asistente-formulario')
      const turno = await hasta(() => p.evaluar(`(() => {
        const a=[...document.querySelectorAll('.asistente-conversacion article')].at(-1);
        if(!a || a.querySelector('[role=status]')) return null;
        return { texto:a.querySelector('.asistente-respuesta')?.textContent ?? a.querySelector('[role=alert]')?.textContent,
          fechas:[...a.querySelectorAll('time')].map(t=>t.dateTime) };
      })()`), 'Inferencia sin respuesta',35000)
      respuestas.push({ tema, pregunta, ...turno })
      assert.ok(turno.fechas.length, 'La respuesta no identificó registros de origen')
    }
    assert.match(respuestas[0].texto, /\+?5\s*kg/)
    assert.match(respuestas[1].texto, /490/)
    assert.match(respuestas[1].texto, /495/)
    await captura(p, '14-asistente', '.asistente-panel')
  })
  await caso('Administración de plataforma sintética', async () => {
    await entrar(admin, 'admin')
    await pulsar(admin, 'a', 'Administración', '.site-header')
    await txt(admin, '.administracion-lista', correo('propietario'))
    await txt(admin, '.admin-stats', '')
    await captura(admin, '15-administracion', '.administracion')
  })
  await caso('Alta offline en ganadería separada y confirmación al reconectar', async () => {
    const offline = await navegador.pagina({ ancho: 1440, alto: 1000 })
    const animal = 'Ensayo offline sintético'
    try {
      await entrar(offline, 'propietario')
      await pulsar(offline, '.farm-option', ganaderiaOffline)
      await nav(offline, 'Mi ganado')
      await hasta(() => offline.evaluar(`Boolean(document.querySelector('#animal-sexo'))`), 'Registro no disponible')
      if (await offline.evaluar(`[...document.querySelectorAll('.animal-option')].some(x=>x.textContent.includes(${JSON.stringify(animal)}))`)) {
        assert.equal(await offline.evaluar(`[...document.querySelectorAll('.animal-option')].filter(x=>x.textContent.includes(${JSON.stringify(animal)})).length`), 1)
        await captura(offline, '17-offline-confirmado', '.animal-option')
        return 'Alta previa comprobada en una sesión independiente. Se mantuvo una sola copia.'
      }
      await btn(offline, 'Preparar trabajo sin conexión')
      await txt(offline, '[role=status]', 'Trabajo sin conexión preparado')
      await offline.cdp('Network.enable')
      const red = desconectado => offline.cdp('Network.emulateNetworkConditions', {
        offline: desconectado, latency: 0, downloadThroughput: desconectado ? 0 : -1, uploadThroughput: desconectado ? 0 : -1,
      })
      await red(true)
      try {
        await hasta(() => offline.evaluar('!navigator.onLine'), 'Chrome sigue en línea')
        assert.ok(await campo(offline, '#animal-sexo', 'HEMBRA'))
        assert.ok(await campo(offline, '#animal-nombre', animal))
        await btn(offline, 'Registrar animal', 'form.animal-form')
        await txt(offline, '.local-pending-list', animal)
        assert.equal(await offline.evaluar(`new Promise((resolve, reject)=>{
          const r=indexedDB.open('ganadoconecta-offline');
          r.onerror=()=>reject(r.error);
          r.onsuccess=()=>{const db=r.result; const q=db.transaction('operacionesPendientes').objectStore('operacionesPendientes').getAll();
           q.onsuccess=()=>{resolve(q.result.filter(x=>x.payload?.nombre===${JSON.stringify(animal)} && x.estado==='PENDIENTE').length);db.close()};
           q.onerror=()=>reject(q.error);
          };
        })`), 1)
        await captura(offline, '16-offline-pendiente', '.local-pending')
      } finally { await red(false) }
      await hasta(() => offline.evaluar('navigator.onLine'), 'Chrome no recuperó la conexión')
      await btn(offline, 'Sincronizar pendientes')
      await txt(offline, '.animal-option', animal)
      assert.equal(await offline.evaluar(`[...document.querySelectorAll('.animal-option')].filter(x=>x.textContent.includes(${JSON.stringify(animal)})).length`), 1)
      await captura(offline, '17-offline-confirmado', '.animal-option')
      return 'Pendiente verificado en IndexedDB y confirmado tras reconectar.'
    } finally { await offline.cerrar() }
  })
  await caso('Reapertura de la portada PWA sin red', async () => {
    await publicPage.abrir(origen)
    await hasta(() => publicPage.evaluar('navigator.serviceWorker.getRegistration().then(r=>Boolean(r?.active))'), 'Service Worker sin activar')
    await publicPage.abrir(origen + '/?control=1')
    assert.ok(await publicPage.evaluar('Boolean(navigator.serviceWorker.controller)'))
    await publicPage.cdp('Network.enable')
    try {
      await publicPage.cdp('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 })
      await publicPage.abrir(origen + '/?sin-red=1')
      await hasta(() => publicPage.evaluar(`!navigator.onLine && document.querySelector('.hero-photo img')?.naturalWidth>0`), 'Portada no disponible offline')
      await captura(publicPage, '18-pwa-sin-red')
    } finally {
      await publicPage.cdp('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
    }
  })
} finally {
  await writeFile(evidencia + '/chrome.json', JSON.stringify({ resultados, respuestas }, null, 2) + '\n')
  await navegador.cerrar()
}
