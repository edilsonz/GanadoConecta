import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { setTimeout as esperar } from 'node:timers/promises'
import { abrirChrome, campo, esperarElemento, hasta, pulsar } from './chrome.mjs'

const origen = 'https://127.0.0.1:15186'
const puertoMailpit = Number(process.env.ETAPA_MAILPIT_HTTP_PORT ?? '18025')
assert.ok(Number.isInteger(puertoMailpit) && puertoMailpit > 0 && puertoMailpit <= 65535)
const mailpit = 'http://127.0.0.1:' + puertoMailpit
const puerto = Number(process.argv[2])
assert.ok(Number.isInteger(puerto) && puerto > 0 && puerto <= 65535 && puerto !== 18091)
const entrada = []
for await (const parte of process.stdin) entrada.push(parte)
const { correo, nueva, sesionOriginal, otraSesion } = JSON.parse(Buffer.concat(entrada).toString('utf8'))
assert.ok(/^clave-inicial-[\da-f-]+@example\.invalid$/.test(correo), 'La cuenta debe ser sintética')

const frontend = fileURLToPath(new URL('../../frontend/', import.meta.url))
await readFile(new URL('../../frontend/dist/index.html', import.meta.url))
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview',
  '--host', '127.0.0.1', '--port', '15186', '--strictPort'], {
  cwd: frontend, stdio: 'ignore', windowsHide: true,
  env: { ...process.env, API_PROXY_TARGET: 'http://127.0.0.1:' + puerto },
})

async function abrirCuenta(chrome, renovacion) {
  const pagina = await chrome.pagina()
  await pagina.cdp('Network.enable')
  const cookie = await pagina.cdp('Network.setCookie', { name: '__Host-GC-Refresh',
    value: renovacion, url: origen, path: '/', secure: true, httpOnly: true, sameSite: 'Strict' })
  assert.ok(cookie.success, 'No se pudo preparar la sesión sintética de Chrome')
  await pagina.abrir(origen + '/#mi-cuenta')
  await esperarElemento(pagina, '.centro-cuenta h1', 'Mi cuenta')
  return pagina
}

async function correoDeAutorizacion() {
  return hasta(async () => {
    const respuesta = await fetch(mailpit + '/api/v1/search?query=' + encodeURIComponent('to:' + correo))
    assert.ok(respuesta.ok, 'Mailpit no respondió por loopback')
    const mensajes = (await respuesta.json()).messages ?? []
    for (const m of mensajes) {
      if (m.Subject !== 'Autoriza tu primera contraseña' || !m.To.some(t => t.Address === correo)) continue
      const detalle = await (await fetch(mailpit + '/api/v1/message/' + m.ID)).json()
      const enlace = detalle.Text?.split(/\s+/).find(t => t.startsWith(origen + '/#clave-inicial-correo?token='))
      if (enlace) return enlace
    }
    return null
  }, 'Mailpit no recibió el enlace de la cuenta sintética', 20000)
}

async function confirmar(pagina, enlace) {
  await pagina.abrir(enlace)
  await esperarElemento(pagina, '#confirmar-clave-cuenta')
  assert.equal(await pagina.evaluar("!location.hash.includes('token=')"), true)
  await campo(pagina, '#confirmar-clave-cuenta', nueva)
  await campo(pagina, '[name=confirmacion]', nueva)
  await pulsar(pagina, '.cuenta-flujo button[type=submit]')
}

async function esperarResultado(pagina, titulo) {
  const captura = () => pagina.evaluar(`(() => {
    const vista = document.querySelector('.cuenta-flujo')
    return { titulo: vista?.querySelector('h1')?.textContent,
      aviso: vista?.querySelector('[role=alert]')?.textContent }
  })()`)
  let estado = await hasta(async () => {
    const actual = await captura()
    return actual.titulo === titulo || actual.aviso ? actual : null
  }, 'Chrome no mostró el resultado de confirmar el enlace')
  const espera = Number(estado.aviso?.match(/Vuelve a intentarlo en (\d+) segundo/)?.[1])
  if (espera > 0 && espera <= 15) {
    await esperar(espera * 1000)
    await pulsar(pagina, '.cuenta-flujo button[type=submit]')
    await esperarElemento(pagina, '.cuenta-flujo h1', titulo)
    estado = await captura()
  }
  assert.equal(estado.titulo, titulo, estado.aviso)
}

let chrome
try {
  await hasta(async () => {
    if (vite.exitCode !== null) throw Error('El Vite Preview aislado no inició')
    const respuesta = await fetch(origen + '/api/v1/auth/capacidades').catch(() => null)
    return respuesta?.ok && (await respuesta.json()).claveInicialPorCorreo
  }, 'El HTTPS aislado no responde', 15000)
  chrome = await abrirChrome(process.env.CHROME_EXE, process.env.DEV_HTTPS_CERT_PATH)
  const original = await abrirCuenta(chrome, sesionOriginal)
  const otra = await abrirCuenta(chrome, otraSesion)
  await pulsar(original, '.centro-cuenta button', 'Seguridad')
  await pulsar(original, '.centro-cuenta button', 'Configurar contraseña')
  await pulsar(original, '.centro-cuenta button', 'Enviar enlace a mi correo verificado')
  await esperarElemento(original, '.centro-cuenta [role=status]', 'Enlace solicitado')
  const enlace = await correoDeAutorizacion()

  await confirmar(otra, enlace)
  await esperarResultado(otra, 'Enlace no disponible')
  await esperarElemento(otra, '.cuenta-flujo', 'pertenece a otra sesión')
  await confirmar(original, enlace)
  await esperarResultado(original, 'Contraseña actualizada')
  await pulsar(original, '.cuenta-flujo a', 'Iniciar sesión')
  await campo(original, '#login-correo', correo)
  await campo(original, '#login-contrasena', nueva)
  await pulsar(original, '#iniciar-sesion button[type=submit]')
  await hasta(() => original.evaluar("location.hash === '#mis-ganaderias'"), 'Chrome no inició sesión con la nueva contraseña')
  await original.abrir(origen + '/#mi-cuenta')
  await esperarElemento(original, '.centro-cuenta h1', 'Mi cuenta')
  assert.equal(await original.evaluar("document.querySelector('input[autocomplete=given-name]')?.value"), 'Titular')
  await pulsar(original, '.centro-cuenta button', 'Seguridad')
  await esperarElemento(original, '.centro-seguridad strong', 'Configurada')
  await esperarElemento(original, '.centro-seguridad strong', 'Vinculado')
  console.log('Chrome HTTPS: enlace de Mailpit, rechazo en otra sesión, primera contraseña, nuevo acceso y perfil conservado.')
} finally {
  chrome?.cerrar()
  vite.kill()
}
