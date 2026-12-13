import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { abrirChrome, campo, esperarElemento, hasta, pulsar } from './chrome.mjs'

// Origen dedicado al entorno aislado descrito en la evidencia SDD.
const origen = 'https://127.0.0.1:15179'
const capturas = fileURLToPath(new URL('../../.cache/etapa-1-ux-validacion/despues/', import.meta.url))
const tls = join(process.env.USERPROFILE, '.ganadoconecta', 'dev-secrets')
const cuenta = { correo: 'ux.' + randomUUID().slice(0, 8) + '@ensayo.invalid',
  contrasena: randomBytes(24).toString('base64url') }
const granja = 'Chiara · Prueba UX'
const segunda = 'Quinua · Prueba UX'

async function sembrar(cuentaPrueba, nombres) {
  let bearer
  async function post(ruta, datos) {
    const { token } = await fetch('/api/v1/auth/csrf').then(r => r.json())
    const headers = { 'X-CSRF-TOKEN': token }
    if (bearer) headers.Authorization = 'Bearer ' + bearer
    if (datos) headers['Content-Type'] = 'application/json'
    return fetch('/api/v1' + ruta, { method: 'POST', headers, body: JSON.stringify(datos) })
  }
  const login = await post('/auth/login', cuentaPrueba)
  if (login.status !== 200) return login.status
  bearer = (await login.json()).accessToken
  const ids = nombres.map(() => crypto.randomUUID())
  for (const [i, nombre] of nombres.entries()) {
    const creada = await post('/ganaderias', { id: ids[i], nombre })
    if (creada.status !== 201) return creada.status
  }
  const ruta = '/ganaderias/' + ids[0]
  const animalId = crypto.randomUUID()
  const animal = await post(ruta + '/animales', {
    animalId, operationId: crypto.randomUUID(), tipo: 'CREAR_ANIMAL', schemaVersion: 2,
    baseVersion: 0, sexo: 'HEMBRA', nombre: 'Killa de prueba', categoria: 'VACA', raza: 'Criollo andino',
  })
  const partes = new Intl.DateTimeFormat('en-CA',
    { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  const { year, month, day } = Object.fromEntries(partes.map(a => [a.type, a.value]))
  const hoy = year + '-' + month + '-' + day
  const fecha = dias => new Date(Date.parse(hoy + 'T00:00:00Z') + dias * 86400000).toISOString().slice(0, 10)
  const vacuna = await post(ruta + '/animales/' + animalId + '/vacunaciones', {
    operationId: crypto.randomUUID(), eventId: crypto.randomUUID(), schemaVersion: 1,
    nombreVacuna: 'Registro sanitario sintético', fechaAplicacion: hoy,
  })
  const actividad = (dias, descripcion) => post(ruta + '/agenda-sanitaria', {
    actividadId: crypto.randomUUID(), tipo: 'REVISION_VETERINARIA', fechaPrevista: fecha(dias), descripcion, animalId,
  })
  const pendiente = await actividad(0, 'Revisión sintética pendiente')
  const proxima = await actividad(3, 'Actividad sintética programada')
  const logout = await post('/auth/logout')
  return [animal.status, vacuna.status, pendiente.status, proxima.status, logout.status]
}

async function captura(p, ancho, nombre) {
  await hasta(() => p.evaluar("document.fonts.status==='loaded' && [...document.images].filter(i=>i.getClientRects().length).every(i=>i.complete && i.naturalWidth>0)"), 'Imágenes de ' + nombre)
  assert.equal(await p.evaluar('innerWidth'), ancho)
  assert(await p.evaluar('document.documentElement.scrollWidth <= innerWidth + 1'), nombre + ' desborda a ' + ancho)
  await p.evaluar("window.scrollTo({top:0,behavior:'instant'})")
  await p.captura(join(capturas, nombre + '-' + ancho + '.png'))
  if (nombre === 'dashboard') {
    await p.evaluar("document.querySelector('.producer-header').scrollIntoView({block:'start',behavior:'instant'})")
    await p.captura(join(capturas, 'resumen-' + ancho + '.png'))
  }
}

async function completarSesion(p, clave = cuenta.contrasena) {
  assert(await campo(p, '#login-correo', cuenta.correo))
  assert(await campo(p, '#login-contrasena', clave))
  await pulsar(p, 'button', 'Iniciar sesión', '#iniciar-sesion')
}

async function tecla(p, key, code, windowsVirtualKeyCode, text) {
  await p.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode, text })
  await p.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode })
}

await mkdir(capturas, { recursive: true })
const chrome = await abrirChrome(
  process.env.CHROME_EXE || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  process.env.DEV_HTTPS_CERT_PATH || join(tls, 'vite-local.crt'),
)
try {
  const inicial = await chrome.pagina()
  await inicial.abrir(origen + '/#crear-cuenta')
  await esperarElemento(inicial, '#crear-cuenta h1', 'Crear cuenta')
  await pulsar(inicial, 'button', 'Crear mi cuenta', '#crear-cuenta')
  await esperarElemento(inicial, '#crear-cuenta [role=alert]', 'Revisa los datos')
  assert.equal(await inicial.evaluar('document.activeElement.id'), 'registro-correo')
  assert(await campo(inicial, '#registro-correo', cuenta.correo))
  assert(await campo(inicial, '#registro-contrasena', cuenta.contrasena))
  assert(await campo(inicial, '#registro-confirmacion', cuenta.contrasena))
  await pulsar(inicial, 'button', 'Crear mi cuenta', '#crear-cuenta')
  await esperarElemento(inicial, '#crear-cuenta [role=status]', 'Cuenta creada correctamente')
  const fixture = await inicial.evaluar('(' + sembrar.toString() + ')(' + JSON.stringify(cuenta) + ',' + JSON.stringify([granja, segunda]) + ')')
  assert.deepEqual(fixture, [201, 201, 201, 201, 204])
  await inicial.cerrar()

  for (const ancho of [390, 768, 1440]) {
    const p = await chrome.pagina({ ancho, alto: 900, movil: ancho === 390 })
    await p.abrir(origen + '/')
    await esperarElemento(p, 'h1', 'Todo conectado.')
    await captura(p, ancho, 'portada')
    await p.evaluar('document.querySelector(".skip-link").focus()')
    await tecla(p, 'Enter', 'Enter', 13, '\r')
    await hasta(() => p.evaluar('document.activeElement.id==="contenido"'), 'Enlace para saltar al contenido')
    await pulsar(p, '.hero-actions a', 'Crear mi cuenta')
    await esperarElemento(p, '#crear-cuenta h1', 'Crear cuenta')
    assert.equal(await p.evaluar('document.querySelector("#iniciar-sesion").getClientRects().length'), 0)
    await captura(p, ancho, 'registro')
    await pulsar(p, 'a', 'Iniciar sesión', '#crear-cuenta')
    await esperarElemento(p, '#login-correo')
    await captura(p, ancho, 'login')
    await p.evaluar('document.querySelector("[aria-controls=login-contrasena]").focus()')
    await tecla(p, ' ', 'Space', 32, ' ')
    await hasta(() => p.evaluar('document.querySelector("#login-contrasena").type==="text"'), 'Mostrar contraseña con teclado')
    await tecla(p, ' ', 'Space', 32, ' ')
    await hasta(() => p.evaluar('document.querySelector("#login-contrasena").type==="password"'), 'Ocultar contraseña con teclado')
    if (ancho === 390) {
      await completarSesion(p, 'clave deliberadamente incorrecta')
      await esperarElemento(p, '#iniciar-sesion [role=alert]', 'El correo o la contraseña no son válidos')
    }
    await completarSesion(p)
    await pulsar(p, '.farm-option', granja)
    await esperarElemento(p, '#producer-title', granja)
    await esperarElemento(p, '.hf-indicador[data-modulo=sanidad]', 'Eventos sanitarios')
    await esperarElemento(p, '.hf-actividades', 'Revisión sintética pendiente')
    await esperarElemento(p, '.hf-actividades', 'Actividad sintética programada')
    assert.equal(await p.evaluar('Number(document.querySelector(".hf-indicador[data-modulo=sanidad] strong").textContent)'), 1)
    const nav = ancho >= 768 ? '.producer-sidebar' : '.gc-abrir-menu'
    await esperarElemento(p, nav)
    if (await p.evaluar('Boolean([...document.querySelectorAll(".pwa-status button")].find(b=>b.textContent.trim()==="Entendido"))')) {
      await pulsar(p, 'button', 'Entendido', '.pwa-status')
    }
    await captura(p, ancho, 'dashboard')
    const ir = async modulo => {
      if (ancho < 768) await pulsar(p, '.gc-abrir-menu')
      await pulsar(p, 'button[data-modulo]', modulo, '.producer-sidebar')
    }
    if (ancho < 768) await pulsar(p, '.gc-abrir-menu')
    await pulsar(p, 'a[href="#catalogo"]', '', '.producer-sidebar')
    await esperarElemento(p, '#catalogo h1', 'Catálogo')
    await pulsar(p, 'a', 'Mi ganadería', '.site-header')
    await esperarElemento(p, '#producer-title', granja)
    await ir('Mi ganado')
    await esperarElemento(p, '#animals-title', 'Mis animales')
    await esperarElemento(p, '.animals-panel', 'Killa de prueba')
    const cambio = await p.evaluar('Array.from(document.querySelector(".producer-header select").options).find(o=>o.textContent===' + JSON.stringify(segunda) + ').value')
    assert(await campo(p, '.producer-header select', cambio))
    await esperarElemento(p, '#producer-title', segunda)
    await esperarElemento(p, '.hf-primeros-pasos', '1 de 5 pasos confirmados')
    await esperarElemento(p, '.hf-actividades', 'No hay actividades abiertas')
    assert.equal(await p.evaluar('document.querySelectorAll(".hf-anillo").length'), 0)
    if (ancho === 390) {
      await p.cdp('Network.enable')
      await p.cdp('Network.setBlockedURLs', { urls: ['*/reportes?*'] })
      await ir('Mi ganado')
      await esperarElemento(p, '#animals-title', 'Mis animales')
      await ir('Inicio')
      await esperarElemento(p, '.hf-error-resumen [role=alert]', 'no se pudieron cargar')
      await captura(p, ancho, 'error-resumen')
      await p.cdp('Network.setBlockedURLs', { urls: [] })
      await pulsar(p, 'button', 'Actualizar resumen', '.hf-error-resumen')
      await hasta(()=>p.evaluar('document.querySelector(".hf-indicador[data-modulo=sanidad] strong")?.textContent==="0"'), 'Indicador volvió a cargar')
    }
    await pulsar(p, 'a[href="#mi-cuenta"]', '', '.producer-header')
    await esperarElemento(p, '#iniciar-sesion .session-email', cuenta.correo)
    await p.cdp('Page.reload')
    await esperarElemento(p, '#iniciar-sesion .session-email', 'Cuenta verificada')
    await pulsar(p, 'button', 'Cerrar sesión', '#iniciar-sesion')
    await esperarElemento(p, '#login-correo')
    await p.cdp('Page.reload')
    await esperarElemento(p, '#login-correo')
    assert.equal(await p.evaluar('document.querySelector(".session-email")'), null)
    assert(await p.evaluar('isSecureContext && !!navigator.serviceWorker'))
    await hasta(() => p.evaluar('navigator.serviceWorker.getRegistration().then(reg=>Boolean(reg?.active))'), 'Service Worker activo')
    assert.deepEqual(p.excepciones, [])
    await p.cerrar()
    console.log(ancho + ' px: portada, acceso, registro, navegación, selección, datos autorizados y sesión verificados.')
  }
} finally {
  chrome.cerrar()
}
