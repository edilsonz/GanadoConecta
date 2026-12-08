import assert from 'node:assert/strict'
import { abrirChrome, esperarElemento, hasta, pulsar } from './chrome.mjs'
import { setTimeout as esperar } from 'node:timers/promises'

const origen = 'https://127.0.0.1:15185'
const chrome = await abrirChrome(process.env.CHROME_EXE, process.env.DEV_HTTPS_CERT_PATH)
const boton = 'iframe[src^="https://accounts.google.com/gsi/button"]'

async function abrir(p, ruta) {
  await p.abrir(origen + ruta)
  const resultado = await hasta(() => p.evaluar(`document.querySelector(${JSON.stringify(boton)}) ? 'boton'
    : document.querySelector('.cuenta-google [role=alert]')?.textContent`), 'No apareció el botón ni un mensaje de Google')
  if (resultado.includes('límite temporal')) {
    await esperar(60000)
    await pulsar(p, '.cuenta-google button', 'Volver a intentar con Google')
  } else assert.equal(resultado, 'boton', 'No se pudo iniciar Google')
  await esperarElemento(p, boton)
  await hasta(async () => {
    const marcoGoogle = url => url.startsWith('https://accounts.google.com/gsi/button')
    const marcos = (await p.cdp('Page.getFrameTree')).frameTree.childFrames ?? []
    const objetivos = (await p.cdp('Target.getTargets')).targetInfos
    return marcos.some(({ frame }) => marcoGoogle(frame.url))
      || objetivos.some(target => target.type === 'iframe' && marcoGoogle(target.url))
  }, 'Chrome no cargó el iframe oficial de Google', 12000)
  assert.deepEqual(await p.evaluar('window.infraccionesGIS'), [], 'La política CSP bloqueó recursos del botón')
}

async function comprobarAcceso(p) {
  await abrir(p, '/#iniciar-sesion')
  const capacidades = await p.evaluar("fetch('/api/v1/auth/capacidades').then(r => r.json())")
  assert.ok(capacidades.googleClientId?.endsWith('.apps.googleusercontent.com'))
  assert.equal(capacidades.correoDePrueba, true)
  const cookies = (await p.cdp('Network.getCookies', { urls: [origen] })).cookies
  const correlacion = cookies.find(cookie => cookie.name === '__Host-GC-Google')
  assert.ok(correlacion?.secure && correlacion.httpOnly && correlacion.sameSite === 'Strict' && correlacion.path === '/')
  if (process.env.ETAPA2_GIS_CAPTURA) await p.captura(process.env.ETAPA2_GIS_CAPTURA)
  const punto = await hasta(() => p.evaluar(`(() => {
    const boton = document.querySelector(${JSON.stringify(boton)});
    boton.scrollIntoView({block:'center',behavior:'instant'});
    const r = boton.getBoundingClientRect();
    const x = r.left + Math.min(35, r.width / 2), y = r.top + r.height / 2;
    return document.elementFromPoint(x,y)?.closest('.cuenta-google') ? {x,y} : null;
  })()`), 'El botón oficial de Google no recibe el puntero', 6000)
  await p.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...punto, button: 'left', clickCount: 1 })
  await p.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...punto, button: 'left', clickCount: 1 })
  await hasta(async () => {
    const destinos = (await p.cdp('Target.getTargets')).targetInfos
    const ventana = destinos.find(target => target.type === 'page' && target.url.startsWith('https://accounts.google.com/'))
    if (!ventana) return null
    const url = new URL(ventana.url)
    assert.equal(url.pathname.includes('/error') || url.searchParams.has('error'), false,
      'Google respondió con un error de OAuth')
    return ventana
  }, 'Chrome no abrió la ventana HTTPS de Google', 15000).catch(async error => {
    const destinos = (await p.cdp('Target.getTargets')).targetInfos.map(target => {
      const url = new URL(target.url || 'about:blank')
      return target.type + ' ' + url.protocol + ' ' + url.hostname + ' ' + url.pathname
    })
    throw Error(error.message + ' · ' + destinos.join(', '))
  })
  console.log('Google real: iframe de acceso y ventana HTTPS abiertos; sin seleccionar una cuenta.')
}

try {
  const p = await chrome.pagina()
  await p.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.infraccionesGIS = [];
    document.addEventListener('securitypolicyviolation', evento => {
      if (evento.blockedURI.startsWith('https://accounts.google.com') || evento.blockedURI === 'inline') {
        const recurso = evento.blockedURI === 'inline' ? 'inline' : new URL(evento.blockedURI).pathname;
        window.infraccionesGIS.push(evento.effectiveDirective + ' · ' + recurso);
      }
    });
  ` })
  if (!process.argv.includes('--registro')) await comprobarAcceso(p)
  await abrir(p, '/#crear-cuenta')
  await esperarElemento(p, '.cuenta-nota', 'Mailpit')
  console.log('Google real: botón oficial en registro y aviso de Mailpit visibles.')
} finally {
  chrome.cerrar()
}
