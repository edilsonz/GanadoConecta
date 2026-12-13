import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { setTimeout as esperar } from 'node:timers/promises'
import { abrirChrome, campo, esperarElemento, hasta, literal, pulsar } from './chrome.mjs'

const aislado = process.argv.includes('--aislado')
const origen = aislado ? 'https://127.0.0.1:15188' : 'https://127.0.0.1:15185'
const base = aislado ? 'ganadoconecta_etapa2_pruebas' : 'ganadoconecta_etapa2'
const mail = 'http://127.0.0.1:18025'
const chrome = await abrirChrome(process.env.CHROME_EXE, process.env.DEV_HTTPS_CERT_PATH)
const sufijo = randomUUID()
const correo = `revision-${sufijo}@example.invalid`
const correoNuevo = `revisionmovil${sufijo}@correo-sintetico-para-validar-direcciones-largas.example.invalid`
const nombrePerfil = 'Productora sintética <b>Ensayo</b>'
const clave = randomUUID()
const recuperada = randomUUID()
const cambiada = randomUUID()
const ganaderia = 'Ganadería sintética de Etapa 2 ' + sufijo.slice(0, 7)
const galeria = process.env.ETAPA2_GALERIA
const capturas = []

async function dimension(p, ancho) {
  await p.cdp('Emulation.setDeviceMetricsOverride', {
    width: ancho, height: ancho < 600 ? 844 : 980, deviceScaleFactor: 1, mobile: ancho < 600,
    screenWidth: ancho, screenHeight: ancho < 600 ? 844 : 980,
  })
  assert.equal(await p.evaluar('document.documentElement.scrollWidth <= ' + (ancho + 1)), true,
    'Hay desbordamiento a ' + ancho + ' px')
}

async function evidencia(p, nombre, titulo) {
  if (!galeria) return
  await mkdir(galeria, { recursive: true })
  await p.evaluar('window.scrollTo(0, 0)')
  await p.captura(join(galeria, nombre + '.png'))
  capturas.push({ nombre, titulo })
}

async function mensajes(destinatario) {
  const respuesta = await fetch(mail + '/api/v1/search?query=' + encodeURIComponent('to:' + destinatario))
  assert.ok(respuesta.ok, 'La búsqueda local de Mailpit no está disponible')
  return (await respuesta.json()).messages ?? []
}

async function enlace(destinatario, ruta, reemplazado) {
  return hasta(async () => {
    for (const mensaje of await mensajes(destinatario)) {
      if (!mensaje.To.some(to => to.Address === destinatario)) continue
      const detalle = await (await fetch(mail + '/api/v1/message/' + mensaje.ID)).json()
      const url = detalle.Text?.split(/\s+/).find(texto => texto.startsWith(origen + '/#' + ruta + '?token='))
      if (url && url !== reemplazado) return url
    }
    return null
  }, 'No llegó el enlace esperado a Mailpit', 20000)
}

async function api(p, ruta, estado, { metodo = 'POST', datos, token, csrf = true } = {}) {
  async function enviar() { return p.evaluar(`(async () => {
    const headers = { Accept: 'application/json' };
    if (${csrf} && ${literal(metodo)} !== 'GET') {
      const r = await fetch('/api/v1/auth/csrf', {cache:'no-store'});
      headers['X-CSRF-TOKEN'] = (await r.json()).token;
    }
    if (${literal(Boolean(token))}) headers.Authorization = ${literal('Bearer ' + token)};
    if (${literal(Boolean(datos))}) headers['Content-Type'] = 'application/json';
    const r = await fetch('/api/v1' + ${literal(ruta)}, {method: ${literal(metodo)}, headers,
      body: ${literal(datos === undefined ? undefined : JSON.stringify(datos))}, cache: 'no-store'});
    return {estado: r.status, reintentar: Number(r.headers.get('Retry-After')),
      cuerpo: r.status === 204 || r.status === 202 ? null : await r.json().catch(() => null)};
  })()`) }
  let resultado = await enviar()
  if (csrf && resultado.estado === 403 && resultado.cuerpo?.codigo === 'CSRF_INVALIDO') {
    resultado = await enviar()
  }
  const esperados = Array.isArray(estado) ? estado : [estado]
  if (resultado.estado === 429 && !esperados.includes(429) && resultado.reintentar > 0 && resultado.reintentar <= 60) {
    console.log('Límite local activo. Se respetará Retry-After en ' + ruta)
    await esperar(resultado.reintentar * 1000)
    resultado = await enviar()
  }
  assert.ok(esperados.includes(resultado.estado), ruta + ' · HTTP ' + resultado.estado
    + ' · ' + (resultado.cuerpo?.codigo ?? ''))
  return Array.isArray(estado) ? resultado.estado : resultado.cuerpo
}

async function confirmar(p, url, mensaje, nuevaClave) {
  await p.abrir(url)
  await esperarElemento(p, '.cuenta-flujo button[type=submit]')
  assert.equal(await p.evaluar("location.hash.includes('token=')"), false)
  if (nuevaClave) {
    await campo(p, '#confirmar-clave-cuenta', nuevaClave)
    await campo(p, '[name=confirmacion]', nuevaClave)
  }
  await pulsar(p, '.cuenta-flujo button[type=submit]')
  async function resultado() {
    return hasta(() => p.evaluar(`(() => {
      if (document.querySelector('.cuenta-flujo h1')?.textContent.includes(${literal(mensaje)})) return 'ok';
      return document.querySelector('.cuenta-flujo [role=alert]')?.textContent || null;
    })()`), 'No apareció el estado esperado del enlace')
  }
  let estado = await resultado()
  if (estado.includes('límite temporal')) {
    console.log('Límite local activo. Se respetará la ventana de reintento de confirmación.')
    await esperar(60000)
    await pulsar(p, '.cuenta-flujo button[type=submit]')
    estado = await resultado()
  }
  assert.equal(estado, 'ok', 'No se confirmó el estado ' + mensaje)
  await esperarElemento(p, '#root', mensaje)
}

async function entrar(p, email, password) {
  await p.abrir(origen + '/#iniciar-sesion')
  await esperarElemento(p, '#login-correo')
  await campo(p, '#login-correo', email)
  await campo(p, '#login-contrasena', password)
  await pulsar(p, 'button[type=submit]', 'Iniciar sesión')
  await esperarElemento(p, 'a', 'Mi cuenta')
}

async function comprobarPlantillas() {
  const alertas = [
    [correo, 'Verifica tu correo', 'Verificar mi correo'],
    [correo, 'Bienvenido a GanadoConecta', null],
    [correo, 'Recupera tu contraseña', 'Restablecer contraseña'],
    [correoNuevo, 'Tu contraseña cambió', null],
    [correo, 'Autoriza el cambio de correo', 'Autorizar cambio de correo'],
    [correoNuevo, 'Confirma tu nueva dirección', 'Confirmar nueva dirección'],
    [correoNuevo, 'Tu dirección de correo cambió', null],
  ]
  const p = await chrome.pagina()
  for (const [destinatario, asunto, accion] of alertas) {
    const mensaje = await hasta(async () => (await mensajes(destinatario)).find(m => m.Subject === asunto),
      'Falta el correo ' + asunto, 20000)
    const detalle = await (await fetch(mail + '/api/v1/message/' + mensaje.ID)).json()
    assert.ok(detalle.Text.includes(asunto) && detalle.HTML.includes('cid:logo-ganadoconecta'), 'Falta una alternativa MIME')
    if (accion) assert.ok(detalle.Text.includes(accion) && detalle.Text.includes('(hora de Lima)'))
    await p.abrir(mail + '/view/' + mensaje.ID + '.html')
    await esperarElemento(p, 'h1', asunto)
    await hasta(() => p.evaluar("document.images[0]?.naturalWidth > 0"), 'No se mostró el logo embebido')
    if (accion) await esperarElemento(p, 'a', accion)
    await dimension(p, 1440)
    if (asunto === 'Verifica tu correo') await evidencia(p, '08-mail-verificacion-escritorio', 'Mailpit · verificación · 1440 px')
    await dimension(p, 360)
    if (asunto === 'Recupera tu contraseña') await evidencia(p, '09-mail-recuperacion-movil', 'Mailpit · recuperación · 360 px')
  }
  console.log('Mailpit · siete plantillas HTML y texto, logo CID y dos tamaños')
}

async function comprobarVencimiento(p) {
  const direccion = 'vencimiento-' + sufijo + '@example.invalid'
  await api(p, '/auth/registro', 201, { datos: { correo: direccion, contrasena: randomUUID() } })
  const verificacion = await enlace(direccion, 'verificar-correo')
  // Acorta la vigencia únicamente para el comprobante sintético de esta ejecución.
  const actualizado = execFileSync('docker', ['exec', 'gc-etapa2-pg', 'psql', '-U', 'etapa2',
    '-d', base, '-Atc',
    "UPDATE identidad.prueba_cuenta AS p SET vence_en = p.creado_en + interval '1 millisecond' "
      + "FROM identidad.usuario AS u WHERE p.usuario_id=u.id AND p.finalidad='VERIFICAR' "
      + "AND p.consumido_en IS NULL AND u.email_normalizado='" + direccion + "'"], { encoding: 'utf8' })
  assert.equal(actualizado.trim(), 'UPDATE 1')
  await confirmar(p, verificacion, 'Enlace no disponible')
  await esperarElemento(p, '.cuenta-flujo', 'venció o ya fue utilizado')
}


async function comprobarReenvio() {
  const p = await chrome.pagina()
  await p.abrir(origen + '/#verificacion-pendiente')
  await esperarElemento(p, '#root', 'Verifica tu dirección')
  await api(p, '/auth/registro', 201, { datos: { correo, contrasena: clave } })
  const primero = await enlace(correo, 'verificar-correo')
  await api(p, '/auth/correo/verificacion/solicitar', 202, { datos: { correo } })
  const segundo = await hasta(async () => {
    await api(p, '/auth/correo/verificacion/solicitar', 202, { datos: { correo } })
    return enlace(correo, 'verificar-correo', primero).catch(() => null)
  }, 'El servidor no emitió el enlace nuevo tras el enfriamiento', 85000)
  const payload = url => ({ datos: { token: new URLSearchParams(url.split('?')[1]).get('token') } })
  await api(p, '/auth/correo/verificacion/confirmar', 400, payload(primero))
  await api(p, '/auth/correo/verificacion/confirmar', 204, payload(segundo))
  console.log('Reenvío · el enlace anterior pierde vigencia y el nuevo verifica el correo')
}

async function comprobarDestinatariosMailpit() {
  const autorizada = process.env.ETAPA2_MAILPIT_AUTORIZADA ?? ''
  assert.match(autorizada, /^alta-prueba-[\da-f-]+@example\.com$/,
    'Usa solo el destinatario reservado para este ensayo')
  const p = await chrome.pagina()
  await p.abrir(origen + '/#crear-cuenta')
  await esperarElemento(p, '#registro-correo')
  const ajena = 'sin-autorizar-' + sufijo + '@example.net'
  const rechazo = await api(p, '/auth/registro', 422, { datos: { correo: ajena, contrasena: clave } })
  assert.equal(rechazo.codigo, 'CORREO_ENTORNO_PRUEBA')

  for (const direccion of [correo, autorizada]) {
    await api(p, '/auth/registro', 201, { datos: { correo: direccion, contrasena: clave } })
    const verificacion = await enlace(direccion, 'verificar-correo')
    const correoEnOtraPestana = await chrome.pagina()
    try {
      await confirmar(correoEnOtraPestana, verificacion, 'Correo verificado')
    } finally {
      await correoEnOtraPestana.cerrar()
    }
  }
  assert.equal((await mensajes(ajena)).length, 0)
  console.log('Mailpit local recibió la dirección .invalid y la dirección de ensayo autorizada. La dirección ajena fue rechazada.')
}

async function comprobarCuenta() {
  const p = await chrome.pagina({ ancho: 390, alto: 844, movil: true })
  await p.abrir(origen + '/#crear-cuenta')
  await esperarElemento(p, '#registro-correo')
  await dimension(p, 390)
  await evidencia(p, '02-registro-movil', 'Registro · 390 px')
  const institucional = await api(p, '/auth/registro', 422, {
    datos: { correo: 'institucional-' + sufijo + '@universidad.example', contrasena: clave },
  })
  assert.equal(institucional.codigo, 'CORREO_ENTORNO_PRUEBA')
  await campo(p, '#registro-correo', correo)
  await campo(p, '#registro-contrasena', clave)
  await campo(p, '#registro-confirmacion', clave)
  await pulsar(p, 'button[type=submit]', 'Crear mi cuenta')
  await esperarElemento(p, '#root', 'Verifica tu correo para continuar').catch(async (fallo) => {
    const error = await p.evaluar("document.querySelector('[role=alert]')?.textContent ?? ''")
    throw Error(fallo.message + (error ? ' · ' + error : ''))
  })
  assert.equal(await p.evaluar('document.documentElement.scrollWidth <= innerWidth'), true)
  assert.equal(await p.evaluar("document.querySelector('#registro-contrasena') === null"), true)
  await api(p, '/auth/login', 403, { datos: { correo, contrasena: clave } })
  const verificar = await enlace(correo, 'verificar-correo')
  const segundo = await chrome.pagina()
  await segundo.abrir(origen + '/#iniciar-sesion')
  await esperarElemento(segundo, '#login-correo')
  await dimension(segundo, 1440)
  await evidencia(segundo, '01-login-escritorio', 'Inicio de sesión · 1440 px')
  await segundo.evaluar("document.querySelector('#login-contrasena').focus()")
  await segundo.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await segundo.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  assert.equal(await segundo.evaluar("document.activeElement.getAttribute('aria-controls')"), 'login-contrasena')
  await confirmar(segundo, verificar, 'Correo verificado')
  await dimension(segundo, 390)
  await evidencia(segundo, '03-correo-verificado-movil', 'Correo verificado · 390 px')
  await dimension(segundo, 1440)
  await entrar(p, correo, clave)
  await esperarElemento(p, 'h2', 'Empieza con tu ganadería')
  await evidencia(p, '04-primera-ganaderia-movil', 'Primera entrada · 390 px')
  await pulsar(p, 'summary', 'Aceptar invitación familiar')
  await esperarElemento(p, 'label', 'Código de invitación')
  await campo(p, '#ganaderia-nombre', ganaderia)
  await pulsar(p, 'form.farm-create button[type=submit]', 'Crear ganadería')
  await esperarElemento(p, 'h1, h2', ganaderia)
  await pulsar(p, 'a[aria-label="Mi cuenta"]', '', '.producer-header')
  await esperarElemento(p, 'section[aria-label="Gestión de cuenta"]')
  await campo(p, '[autocomplete=given-name]', nombrePerfil)
  await campo(p, '[autocomplete=family-name]', 'De prueba')
  await campo(p, '[autocomplete=tel]', '+51 999000000')
  await pulsar(p, 'button', 'Guardar perfil')
  await esperarElemento(p, '[role=status]', 'Guardamos tus datos personales')
  await p.cdp('Page.reload')
  await esperarElemento(p, '.centro-identidad', nombrePerfil + ' De prueba')
  assert.equal(await p.evaluar("document.querySelector('.centro-identidad b') === null"), true)
  await dimension(p, 1440)
  await evidencia(p, '05-perfil-escritorio', 'Datos personales · 1440 px')
  await pulsar(p, 'button', 'Seguridad', '.centro-nav')
  await esperarElemento(p, '.centro-tarjeta', 'No disponible en este entorno')
  await dimension(p, 768)
  await dimension(p, 390)
  await evidencia(p, '06-seguridad-movil', 'Centro de seguridad · 390 px')
  console.log('Alta, verificación de uso único y acceso React aprobados')

  await api(segundo, '/auth/contrasena/recuperar', 403, { csrf: false, datos: { correo } })
  const loginA = await api(segundo, '/auth/login', 200, { datos: { correo, contrasena: clave } })
  const tercero = await chrome.pagina()
  await tercero.abrir(origen)
  await esperarElemento(tercero, '#root', 'GanadoConecta')
  const loginB = await api(tercero, '/auth/login', 200, { datos: { correo, contrasena: clave } })
  await api(segundo, '/auth/contrasena/recuperar', 202, { datos: { correo: 'sin-cuenta@example.invalid' } })
  await api(tercero, '/auth/contrasena/recuperar', 202, { datos: { correo } })
  const restablecer = await enlace(correo, 'nueva-contrasena')
  await confirmar(p, restablecer, 'Contraseña actualizada', recuperada)
  await api(segundo, '/auth/me', 401, { metodo: 'GET', token: loginA.accessToken })
  await api(tercero, '/auth/me', 401, { metodo: 'GET', token: loginB.accessToken })
  await api(segundo, '/auth/renovar', 401)
  await api(segundo, '/auth/login', 401, { datos: { correo, contrasena: clave } })
  const login = await api(segundo, '/auth/login', 200, { datos: { correo, contrasena: recuperada } })
  const token = login.accessToken
  assert.ok(token)
  console.log('Recuperación uniforme, CSRF y revocación de dos sesiones aprobados')

  const perfil = await api(segundo, '/cuenta/perfil', 200, { metodo: 'GET', token })
  assert.equal(perfil.nombres, nombrePerfil)
  const sesiones = await api(segundo, '/cuenta/sesiones', 200, { metodo: 'GET', token })
  assert.equal(sesiones.filter(s => s.actual).length, 1)
  await api(segundo, '/cuenta/correo/cambio', 202, { token, datos: { nuevoCorreo: correoNuevo, contrasenaActual: recuperada } })
  const anterior = await enlace(correo, 'confirmar-correo-anterior')
  const nuevo = await enlace(correoNuevo, 'confirmar-correo-nuevo')
  await confirmar(p, nuevo, 'Primera confirmación recibida')
  await esperarElemento(p, '.cuenta-flujo', 'Falta confirmar la dirección anterior')
  assert.equal((await api(segundo, '/cuenta/perfil', 200, { metodo: 'GET', token })).correo, correo)
  await confirmar(p, anterior, 'Correo actualizado')
  await api(segundo, '/auth/me', 401, { metodo: 'GET', token })
  await entrar(p, correoNuevo, recuperada)
  await esperarElemento(p, '.farm-list', ganaderia)
  await pulsar(p, 'a', 'Mi cuenta')
  await esperarElemento(p, '.centro-identidad', nombrePerfil + ' De prueba')
  for (const ancho of [320, 768, 1440]) await dimension(p, ancho)
  if (process.env.ETAPA2_CAPTURA_CIERRE) {
    await dimension(p, 320)
    await p.captura(process.env.ETAPA2_CAPTURA_CIERRE)
  }
  await dimension(p, 390)
  await pulsar(p, 'button', 'Seguridad', '.centro-nav')
  await pulsar(p, 'button', 'Cambiar contraseña')
  await campo(p, '#centro-clave-actual', recuperada)
  await campo(p, '#centro-clave-nueva', cambiada)
  await campo(p, '#centro-clave-repite', cambiada)
  await pulsar(p, 'button', 'Guardar contraseña')
  await esperarElemento(p, '#login-correo')
  await api(segundo, '/auth/login', 401, { datos: { correo: correoNuevo, contrasena: recuperada } })
  await api(segundo, '/auth/renovar', 401)
  const actual = await api(segundo, '/auth/login', 200,
    { datos: { correo: correoNuevo, contrasena: cambiada } })
  await entrar(p, correoNuevo, cambiada)
  await pulsar(p, 'a', 'Mi cuenta')
  await esperarElemento(p, '.centro-identidad')
  await pulsar(p, 'button', 'Sesiones', '.centro-nav')
  await esperarElemento(p, '#centro-contenido', '2 sesiones activas')
  await dimension(p, 1440)
  await evidencia(p, '07-sesiones-escritorio', 'Sesiones activas · 1440 px')
  await pulsar(p, 'button', 'Revocar sesión', '.centro-sesiones li:has([data-tono="azul"])')
  await esperarElemento(p, '#confirmar-revocacion', '¿Revocar esta sesión?')
  await pulsar(p, 'button', 'Confirmar cierre')
  await esperarElemento(p, '#centro-contenido', '1 sesión activa')
  await api(segundo, '/auth/me', 401, { metodo: 'GET', token: actual.accessToken })
  await pulsar(p, 'button', 'Cerrar todas las sesiones')
  await esperarElemento(p, '#confirmar-revocacion', '¿Cerrar todas las sesiones?')
  await pulsar(p, 'button', 'Confirmar cierre')
  await esperarElemento(p, '#login-correo')
  await api(p, '/auth/correo/verificacion/confirmar', 400,
    { datos: { token: new URLSearchParams(verificar.split('?')[1]).get('token') } })
  await comprobarVencimiento(p)
  await comprobarPlantillas()
  await hasta(() => p.evaluar("(async () => Boolean((await navigator.serviceWorker.getRegistration())?.active))()"),
    'El Service Worker HTTPS no se activó')
  const apiEnCache = await p.evaluar("(async () => (await Promise.all((await caches.keys()).map(async nombre => (await caches.open(nombre)).keys()))).flat().some(r => new URL(r.url).pathname.startsWith('/api/')))()")
  assert.equal(apiEnCache, false, 'El Service Worker almacenó una ruta API')
  for (const pagina of [p, segundo, tercero]) assert.deepEqual(pagina.excepciones, [])
  console.log('Perfil, cambio de correo doble, cambio de clave, enlaces vencidos/consumidos y revocación individual y global aprobados')
  console.log('Dirección larga a 320, 768 y 1440 px, perfil escapado, Service Worker sin API en caché y sin excepciones de JavaScript.')
}

try {
  if (process.argv.includes('--mailpit-autorizados')) await comprobarDestinatariosMailpit()
  else if (process.argv.includes('--reenvio')) await comprobarReenvio()
  else await comprobarCuenta()
  if (galeria && capturas.length) await writeFile(join(galeria, 'index.html'), `<!doctype html>
    <html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>GanadoConecta · Evidencias de Etapa 2</title>
    <style>body{margin:2rem auto;padding:0 1rem;max-width:72rem;font:16px system-ui;color:#123d2b;background:#f4f7f5}
    main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,295px),1fr));gap:1rem}
    figure{margin:0;padding:1rem;border-radius:14px;background:white}figcaption{margin-bottom:.75rem}
    img{display:block;max-width:100%;height:auto;margin:auto}</style><h1>GanadoConecta · Etapa 2</h1>
    <main>${capturas.sort((a, b) => a.nombre.localeCompare(b.nombre)).map(({ nombre, titulo }) =>
      `<figure><figcaption>${titulo}</figcaption><a href="${nombre}.png"><img src="${nombre}.png" alt="${titulo}"></a></figure>`).join('')}</main></html>`)
} finally {
  chrome.cerrar()
}
