import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { abrirChrome, campo, esperarElemento, hasta, literal, pulsar } from './chrome.mjs'

assert.equal(process.env.GC_E2E_ETAPA7_LOCAL, 'true')
const origen = 'https://127.0.0.1:18446'
const certificado = process.env.GC_E2E_CERT
assert.ok(certificado, 'Indica solo el certificado público del ensayo OCI')
const carpeta = resolve('.cache/etapa7/navegador')
await mkdir(carpeta, { recursive: true })
const navegador = await abrirChrome(
  process.env.GC_E2E_CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', certificado,
  { sinProxy: true },
)
const pagina = await navegador.pagina({ ancho: 1440, alto: 960 })
const resultados = []
const nombre = 'Finca sintética de producción'
const finca = randomUUID()
const animal = randomUUID()
const correo = 'revision-' + randomBytes(8).toString('hex') + '@example.invalid'
const clave = randomBytes(24).toString('base64url')

async function api(ruta, cuerpo, estado, privada = true) {
  const salida = await pagina.evaluar(`window.pruebaEtapa7(...${literal([ruta, cuerpo, privada])})`)
  assert.equal(salida.estado, estado, ruta)
  return salida
}

try {
  await pagina.cdp('Page.addScriptToEvaluateOnNewDocument', { source: String.raw`
    (() => {
      let autorizacion;
      const red = window.fetch.bind(window);
      window.fetch = (url, opciones) => {
        const cabecera = new Headers(opciones?.headers).get('Authorization');
        if (cabecera && String(url).startsWith('/api/v1/')) autorizacion = cabecera;
        return red(url, opciones);
      };
      window.violacionesCsp = 0;
      addEventListener('securitypolicyviolation', () => { window.violacionesCsp++; });
      window.pruebaEtapa7 = async (ruta, cuerpo, privada) => {
        const headers = new Headers(privada && autorizacion ? {Authorization:autorizacion} : {});
        if (cuerpo !== null) {
          const csrf = await (await red('/api/v1/auth/csrf', {cache:'no-store'})).json();
          headers.set('X-CSRF-TOKEN', csrf.token);
          headers.set('Content-Type', 'application/json');
        }
        const respuesta = await red(ruta,{
          method:cuerpo === null ? 'GET' : 'POST', headers, cache:'no-store',
          body:cuerpo === null ? undefined : JSON.stringify(cuerpo),
        });
        return {estado:respuesta.status, cache:respuesta.headers.get('Cache-Control')};
      };
    })()
  ` })
  await pagina.abrir(origen + '/#crear-cuenta')
  await esperarElemento(pagina, '#registro-correo')
  await campo(pagina, '#registro-correo', correo)
  await campo(pagina, '#registro-contrasena', clave)
  await campo(pagina, '#registro-confirmacion', clave)
  await pulsar(pagina, 'button', 'Crear mi cuenta', '#crear-cuenta')
  await esperarElemento(pagina, '#register-title', 'Cuenta creada correctamente')
  await pagina.abrir(origen + '/#iniciar-sesion')
  await esperarElemento(pagina, '#login-correo')
  await campo(pagina, '#login-correo', correo)
  await campo(pagina, '#login-contrasena', clave)
  await pulsar(pagina, 'button', 'Iniciar sesión', '#iniciar-sesion')
  await esperarElemento(pagina, '#mis-ganaderias')
  await api('/api/v1/auth/csrf', null, 200)
  const { cookies } = await pagina.cdp('Network.getCookies', { urls: [origen] })
  for (const nombreCookie of ['__Host-GC-Refresh', '__Host-GC-CSRF']) {
    const cookie = cookies.find(c => c.name === nombreCookie)
    assert.ok(cookie?.secure && cookie.httpOnly && cookie.sameSite === 'Strict' && cookie.path === '/',
      'Atributos de seguridad ausentes para ' + nombreCookie)
  }

  const privado = '/api/v1/ganaderias/' + finca
  await api('/api/v1/ganaderias', { id: finca, nombre }, 201)
  await api(privado + '/animales', {
    operationId: randomUUID(), animalId: animal, tipo: 'CREAR_ANIMAL',
    schemaVersion: 2, baseVersion: 0, sexo: 'HEMBRA', nombre: 'Bovina sintética de revisión',
  }, 201)
  await pagina.cdp('Page.reload', {})
  await pulsar(pagina, '.farm-option', nombre)
  await esperarElemento(pagina, '.hf-indicadores[aria-busy=false]')
  await pulsar(pagina, 'button', 'Mi ganado', '.producer-sidebar')
  await esperarElemento(pagina, '.animal-list', 'Bovina sintética de revisión')
  await api(privado + '/animales/' + animal, null, 401, false)
  const respuestaPrivada = await api(privado + '/animales/' + animal, null, 200)
  assert.match(respuestaPrivada.cache ?? '', /no-store/)
  await api('/api/v1/ganaderias/' + randomUUID() + '/animales', null, 403)
  await api('/actuator/health', null, 404)
  await api('/interno/health', null, 404)
  await api('/v3/api-docs', null, 404)
  await api('/api/v1/catalogo', null, 200, false)
  resultados.push('Registro, login, cookies seguras, dashboard, listado, ficha privada, aislamiento, no-store y catálogo en Nginx HTTPS.')

  await hasta(() => pagina.evaluar("navigator.serviceWorker.getRegistration().then(r => r?.active?.state === 'activated')"),
    'El Service Worker no llegó al estado activo', 20000)
  assert.equal(await pagina.evaluar(`(async () => {
    for (const nombre of await caches.keys()) {
      const cache = await caches.open(nombre);
      if ((await cache.keys()).some(r => new URL(r.url).pathname.startsWith('/api/'))) return false;
    }
    return true;
  })()`), true, 'Cache Storage contiene respuestas privadas')
  for (const ancho of [320, 390, 768, 1024, 1440, 1920]) {
    await pagina.cdp('Emulation.setDeviceMetricsOverride', {
      width: ancho, height: 900, deviceScaleFactor: 1, mobile: ancho < 768,
    })
    await hasta(() => pagina.evaluar('innerWidth === ' + ancho), 'El viewport no coincide con ' + ancho)
    assert.equal(await pagina.evaluar('document.documentElement.scrollWidth <= innerWidth'), true, 'Desbordamiento a ' + ancho)
    if (ancho === 390 || ancho === 1440) await pagina.captura(join(carpeta, 'ganado-' + ancho + '.png'))
  }
  await pagina.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await pagina.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  assert.equal(await pagina.evaluar('document.activeElement !== document.body'), true, 'Tab no enfocó un control')
  assert.equal(await pagina.evaluar('window.violacionesCsp'), 0, 'La navegación registró violaciones CSP')
  resultados.push('PWA activa, Cache Storage sin API, cero violaciones CSP, teclado y layout sin desbordamiento a seis anchos emulados.')
} finally {
  await writeFile(join(carpeta, 'resultado.json'), JSON.stringify({ resultados }, null, 2))
  await navegador.cerrar()
}
console.log('Chrome HTTPS producción: ' + resultados.length + ' bloques verificados.')
