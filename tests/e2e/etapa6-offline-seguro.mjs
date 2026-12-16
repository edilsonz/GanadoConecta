import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { abrirChrome, campo, esperarElemento, hasta, literal, pulsar } from './chrome.mjs'

assert.equal(process.env.GC_E2E_ETAPA6_AISLADO, 'true')
const origen = process.env.GC_E2E_ORIGEN_OFFLINE ?? 'https://127.0.0.1:15195'
assert.match(origen, /^https:\/\/127\.0\.0\.1:\d+$/)
const fichas30 = process.env.GC_E2E_FICHAS_30 === 'true'
const interrupcion = process.env.GC_E2E_ETAPA6_INTERRUPCION === 'true'
const final = process.env.GC_E2E_ETAPA6_FINAL === 'true'
const tardia = process.env.GC_E2E_ETAPA6_TARDIA === 'true'
const cuotaReal = process.env.GC_E2E_ETAPA6_CUOTA === 'true'
const rotacionConcurrente = process.env.GC_E2E_ETAPA6_ROTACION === 'true'
const destino = fichas30 ? resolve('.cache/offline-validacion-local')
  : resolve('.cache/etapa6-local', final || tardia || cuotaReal || rotacionConcurrente ? 'evidencia-validacion-final' : interrupcion ? 'evidencia-interrupcion' : 'evidencia-cierre')
await mkdir(destino, { recursive: true })
const perfil = await mkdtemp(join(tmpdir(), 'ganadoconecta-etapa6-seguro-'))
const certificado = process.env.GC_E2E_CERT
assert.ok(certificado)
const abrir = () => abrirChrome(process.env.GC_E2E_CHROME ??
  'C:/Program Files/Google/Chrome/Application/chrome.exe', certificado, { perfil })
let chrome = await abrir()
let p = await chrome.pagina({ ancho: 1440, alto: 960 })
const fecha = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', dateStyle: 'short' }).format()
const correo = 'cierre-offline-' + randomBytes(8).toString('hex') + '@example.invalid'
const clave = randomBytes(24).toString('base64url')
const palabraAleatoria = () => Array.from({ length: 6 }, () => randomBytes(4).toString('hex')).join(' ')
let frase
const fraseNueva = palabraAleatoria()
const ganaderiaId = randomUUID()
const ganaderia = 'Finca sintética de cierre ' + ganaderiaId.slice(0,8)
const animalId = randomUUID()
const ruta = '/api/v1/ganaderias/' + ganaderiaId
const fichas = ruta + '/animales'
const nombreConfirmado = 'Sisa sintética'
const nombreLegado = 'Pendiente legado sintético'
const nombreFrio = 'Alta cifrada tras reabrir'
const alta = (animalId, nombre) => ({ operationId: randomUUID(), animalId, tipo: 'CREAR_ANIMAL',
  schemaVersion: 2, baseVersion: 0, sexo: 'HEMBRA', nombre })
const legado = alta(randomUUID(), nombreLegado)
const resultados = []
const permisos = process.env.GC_E2E_ETAPA6_PERMISOS === 'true'
const compositor = process.env.GC_E2E_ETAPA6_COMPOSITOR === 'true'
const probarActualizacion = process.env.GC_E2E_ETAPA6_ENVIO_PWA === 'true'
const boton = (texto, selector) => pulsar(p, 'button', texto, selector)
const guardar = (nombre, selector) => campo(p, selector, nombre)

async function instrumentar() {
  await p.cdp('Page.addScriptToEvaluateOnNewDocument', { source: String.raw`
    (() => {
      const real = window.fetch.bind(window);
      let autorizado;
      window.renovaciones = [];
      window.fetch = (url, opciones) => {
        const bearer = new Headers(opciones?.headers).get('Authorization');
        if (bearer && String(url).startsWith('/api/v1/')) autorizado = bearer;
        const enviada = real(url, opciones);
        if (String(url)==='/api/v1/auth/renovar') {
          return enviada.then(async respuesta => {
            window.renovaciones.push(respuesta.status);
            if (window.comprobarRenovacionTardia && window.renovaciones.length===1 && respuesta.ok) {
              const cuerpo=await respuesta.json();
              return Response.json({...cuerpo,expiresAt:new Date(Date.now()+60500).toISOString()});
            }
            return respuesta;
          });
        }
        if (window.comprobarRenovacionTardia && String(url)==='/api/v1/auth/me' && window.renovaciones.length===2
          && !window.entregarIdentidadRenovada) {
          return enviada.then(respuesta=>new Promise(resolve=>{window.entregarIdentidadRenovada=()=>resolve(respuesta)}));
        }
        if (window.demorarListado && (!opciones?.method || opciones.method==='GET')
          && /\/ganaderias\/[^/]+\/animales(?:\?|$)/.test(String(url))) {
          window.demorarListado=false;
          return enviada.then(respuesta=>new Promise(resolve=>{ window.entregarListado=()=>{resolve(respuesta); return true}; }));
        }
        if (window.retenerAlta && opciones?.method === 'POST' && /\/ganaderias\/[^/]+\/animales$/.test(String(url))) {
          window.retenerAlta = false;
          return enviada.then(respuesta => {
            window.altaAplicada = respuesta.status;
            return new Promise((_, rechazar) => {
              window.perderRespuesta = () => rechazar(new TypeError('Respuesta perdida en la prueba sintética'));
              opciones.signal?.addEventListener('abort', () => rechazar(new DOMException('Abortada','AbortError')), { once:true });
            });
          });
        }
        return enviada;
      };
      window.solicitarPrueba = async (ruta, datos, metodo) => {
        const headers = new Headers();
        if (autorizado) headers.set('Authorization', autorizado);
        if (metodo !== 'GET') {
          const token = await (await real('/api/v1/auth/csrf', {cache:'no-store'})).json();
          headers.set('X-CSRF-TOKEN', token.token);
          headers.set('Content-Type', 'application/json');
        }
        const r = await real(ruta, {cache:'no-store', method:metodo, headers,
          body:datos===null?undefined:JSON.stringify(datos)});
        return { estado:r.status, reintentar:r.headers.get('Retry-After'),
          datos:r.headers.get('Content-Type')?.includes('json')?await r.json():null };
      };
    })();
  ` })
}

async function api(r, datos = null, estado = 200, metodo = datos === null ? 'GET' : 'POST') {
  const respuesta = await p.evaluar('window.solicitarPrueba(...' + literal([r, datos, metodo]) + ')')
  const reintentar = respuesta.estado === 429 && respuesta.reintentar
    ? ' (Retry-After ' + Number(respuesta.reintentar) + ' s)' : ''
  assert.equal(respuesta.estado, estado, 'Estado inesperado para ' + r + reintentar)
  return respuesta.datos
}

async function red(offline) {
  await p.cdp('Network.enable', {})
  await p.cdp('Network.emulateNetworkConditions', { offline, latency: 0,
    downloadThroughput: offline ? 0 : -1, uploadThroughput: offline ? 0 : -1 })
}

async function capturar(id, selector) {
  await p.evaluar(`(() => { document.querySelector(${literal(selector)})?.scrollIntoView({block:'nearest'});
    return true; })()`)
  assert.ok(await p.evaluar('document.documentElement.scrollWidth <= innerWidth'))
  await p.captura(join(destino, id + '.png'))
}

async function tabla(almacen) {
  return p.evaluar(`new Promise((resolve,reject) => {
    const o=indexedDB.open('ganadoconecta-offline');
    o.onerror=()=>reject(o.error);
    o.onsuccess=()=>{
      const db=o.result; const t=db.transaction(${literal(almacen)}); const r=t.objectStore(${literal(almacen)}).getAll();
      r.onerror=()=>reject(r.error);
      r.onsuccess=()=>resolve({version:db.version, filas:r.result.filter(x=>x.ganaderiaId===${literal(ganaderiaId)}).map(x=>({
        operationId:x.operationId, animalId:x.animalId, eventId:x.eventId, estado:x.estado, clase:x.clase,
        ...(${interrupcion} ? { leaseHasta:x.leaseHasta } : {}),
        claro:'payload' in x || 'confirmacion' in x, sobre:x.contenidoProtegido?.cifrado?.byteLength ?? 0,
        recibo:x.reciboProtegido?.cifrado?.byteLength ?? 0,
      }))});
      t.oncomplete=()=>db.close();
    }
  })`)
}

async function entrar(email = correo, password = clave) {
  await p.abrir(origen + '/#iniciar-sesion')
  await esperarElemento(p, '#login-correo')
  await guardar(email, '#login-correo')
  await guardar(password, '#login-contrasena')
  await boton('Iniciar sesión', '#iniciar-sesion')
  await esperarElemento(p, '#mis-ganaderias')
}

async function abrirGanado() {
  await pulsar(p, '.farm-option', ganaderia)
  await esperarElemento(p, '.hf-indicadores[aria-busy=false]')
  await boton('Mi ganado', '.producer-sidebar')
  await esperarElemento(p, '.animal-list', nombreConfirmado)
}

async function prepararEditor(nombre = nombreConfirmado) {
  if (!await p.evaluar("navigator.serviceWorker?.controller?.state === 'activated'")) {
    await hasta(() => p.evaluar("navigator.serviceWorker.getRegistration().then(r=>r?.active?.state==='activated')"), 'Service Worker sin activar', 25_000)
    await p.cdp('Page.reload',{})
    await abrirGanado()
  }
  await hasta(() => p.evaluar("navigator.serviceWorker?.controller?.state === 'activated'"), 'Service Worker sin control')
  await boton('Seleccionar fichas', '.gc-copia-offline')
  await pulsar(p, '.gc-copia-opcion', nombre)
  await pulsar(p, '.gc-copia-opcion', 'Este es un dispositivo de confianza')
  await aceptarCodigoGenerado()
  await boton('Guardar fichas sin conexión','.gc-copia-offline')
  await esperarElemento(p, '.gc-copia-offline', 'Copia privada preparada')
}

async function aceptarCodigoGenerado() {
  frase = await p.evaluar("document.querySelector('.gc-copia-offline code[aria-label]')?.textContent")
  assert.match(frase, /^[a-f0-9]{8}(?:-[a-f0-9]{8}){4}$/)
  await pulsar(p, '.gc-copia-opcion', 'Ya guardé el código local')
}

async function comprobarFichas30() {
  await api('/api/v1/ganaderias', { id: ganaderiaId, nombre: ganaderia }, 201)
  for (let i = 0; i < 30; i++) {
    await api(fichas, alta(randomUUID(), i === 0 ? nombreConfirmado : `Ficha sintética ${i}`), 201)
  }
  await p.cdp('Page.reload', {})
  await pulsar(p, '.farm-option', ganaderia)
  await boton('Mi ganado', '.producer-sidebar')
  await esperarElemento(p, '.animals-list-heading', '20 cargados')
  assert.equal(await p.evaluar("document.querySelector('.automatic-sync-toggle input').disabled"), true)
  await esperarElemento(p, '.automatic-sync-state', 'Prepara las fichas o desbloquea la cola privada')
  await guardar('Filtro sin coincidencias', '.ficha-filtros input[type=search]')
  await boton('Aplicar filtros', '.ficha-filtros')
  await esperarElemento(p, '.animals-empty')
  await hasta(() => p.evaluar("navigator.serviceWorker?.controller?.state === 'activated'"), 'Service Worker sin control')
  await boton('Seleccionar fichas', '.gc-copia-offline')
  await esperarElemento(p, '.gc-copia-offline legend', 'Fichas disponibles (30)')
  assert.equal(await p.evaluar("document.querySelector('.gc-copia-offline button[type=submit]').disabled"), true)
  await esperarElemento(p, '#requisitos-copia-offline', 'Selecciona al menos una ficha')
  await boton('Seleccionar todas', '.gc-copia-offline')
  await pulsar(p, '.gc-copia-opcion', 'Este es un dispositivo de confianza')
  await aceptarCodigoGenerado()
  await boton('Guardar fichas sin conexión', '.gc-copia-offline')
  await esperarElemento(p, '.gc-copia-offline', '30 fichas guardadas')
  await boton('Volver a preparar fichas', '.gc-copia-offline')
  await esperarElemento(p, '.gc-copia-offline', 'La copia está desbloqueada en esta pestaña.')
  await boton('Cancelar', '.gc-copia-offline')
  assert.equal(await p.evaluar("document.querySelector('.automatic-sync-toggle input').disabled"), false)
  await pulsar(p, '.automatic-sync-toggle', 'Sincronización automática')
  assert.equal(await p.evaluar("document.querySelector('.automatic-sync-toggle input').checked"), true)
  await red(true)
  await esperarElemento(p, '.gc-desbloqueo-offline h4', 'Fichas disponibles')
  await boton(nombreConfirmado, '.gc-copia-fichas')
  await esperarElemento(p, '.gc-desbloqueo-offline h5', nombreConfirmado)
  assert.equal(await p.evaluar("document.querySelectorAll('.gc-copia-fichas li').length"), 30)
  await pulsar(p, 'summary', 'Registrar bovino sin conexión', '.gc-desbloqueo-offline')
  const formulario = '[aria-label="Alta provisional tras desbloqueo"]'
  await campo(p, 'select', 'HEMBRA', formulario)
  await campo(p, 'input', nombreFrio, formulario)
  await boton('Guardar alta provisional', formulario)
  await esperarElemento(p, '[aria-label="Pendientes locales cifrados"]', nombreFrio)
  const [original] = (await tabla('operacionesPendientes')).filas
  assert.ok(original.estado === 'PENDIENTE' && original.sobre > 16 && !original.claro)
  await red(false)
  await hasta(async () => (await tabla('operacionesPendientes')).filas
    .some(r => r.operationId === original.operationId && r.animalId === original.animalId
      && r.estado === 'SINCRONIZADO' && r.recibo > 16 && !r.claro), 'No llegó el recibo del envío automático', 25_000)
  assert.equal((await api(fichas + '?limit=50')).items.filter(a => a.animalId === original.animalId).length, 1)
  await red(true)
  await esperarElemento(p, '.gc-desbloqueo-offline h4', 'Fichas disponibles')
  await pulsar(p, 'summary', 'Registrar bovino sin conexión', '.gc-desbloqueo-offline')
  await campo(p, 'select', 'MACHO', formulario)
  const altaPorEnviar = 'Alta conservada al cerrar Chrome'
  await campo(p, 'input', altaPorEnviar, formulario)
  await boton('Guardar alta provisional', formulario)
  await esperarElemento(p, '[aria-label="Pendientes locales cifrados"]', altaPorEnviar)
  const antesDeCerrar = (await tabla('operacionesPendientes')).filas.find(r => r.estado === 'PENDIENTE')
  assert.ok(antesDeCerrar && antesDeCerrar.sobre > 16 && !antesDeCerrar.claro)
  await chrome.cerrar()
  chrome = await abrir()
  p = await chrome.pagina({ ancho: 390, alto: 900, movil: true })
  await red(true)
  await p.abrir(origen + '/')
  await esperarElemento(p, '.gc-desbloqueo-offline input[type=password]')
  await guardar(frase, '.gc-desbloqueo-offline input[type=password]')
  await boton('Desbloquear fichas', '.gc-desbloqueo-offline')
  await esperarElemento(p, '.gc-desbloqueo-offline h4', 'Fichas disponibles')
  assert.equal(await p.evaluar("document.querySelectorAll('.gc-copia-fichas li').length"), 30)
  await esperarElemento(p, '[aria-label="Pendientes locales cifrados"]', altaPorEnviar)
  assert.deepEqual((await tabla('operacionesPendientes')).filas.find(r => r.estado === 'PENDIENTE'), antesDeCerrar)
  resultados.push('Chrome HTTPS con PostgreSQL: 30 fichas pese al filtro, preparación cifrada, consulta sin red, envío automático único con recibo cifrado y cierre y reapertura sin conexión con un pendiente intacto.')
}

async function comprobarPermisos() {
  const propietario = p
  const editorEmail = 'editor-etapa6-' + randomBytes(8).toString('hex') + '@example.invalid'
  const editorClave = randomBytes(24).toString('base64url')
  await api('/api/v1/ganaderias', { id:ganaderiaId, nombre:ganaderia }, 201)
  await api(fichas, alta(animalId, nombreConfirmado), 201)
  const invitacion = await api(ruta+'/familia/invitaciones',{correo:editorEmail,rol:'EDITOR'},201)
  assert.ok(invitacion.codigo)
  const chromeEditor = await abrirChrome(process.env.GC_E2E_CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    certificado, { perfil: await mkdtemp(join(tmpdir(),'ganadoconecta-etapa6-editor-')) })
  const editor = await chromeEditor.pagina({ ancho:1440, alto:960 })
  try {
    p = editor
    await instrumentar()
    await p.abrir(origen + '/')
    await hasta(() => p.evaluar("typeof window.solicitarPrueba === 'function'"), 'Falta el origen de pruebas')
    await api('/api/v1/auth/registro', { correo:editorEmail, contrasena:editorClave }, 201)
    await entrar(editorEmail,editorClave)
    const editorId = (await api('/api/v1/auth/me')).usuarioId
    assert.ok(editorId)
    await api('/api/v1/invitaciones/aceptar',{codigo:invitacion.codigo})
    await p.cdp('Page.reload',{})
    await abrirGanado()
    await prepararEditor()
    await red(true)
    await boton('Nuevo bovino')
    await guardar('HEMBRA','#animal-sexo')
    await guardar('Bovino provisional del editor','#animal-nombre')
    await boton('Registrar animal','#registro-animal')
    await esperarElemento(p,'.animals-notice','Pendiente de sincronización')
    const original = (await tabla('operacionesPendientes')).filas[0]
    assert.ok(original.sobre>16 && !original.claro)

    await boton('Cerrar sesión','.producer-sidebar')
    await esperarElemento(p,'.gc-desbloqueo-offline','Recupera la conexión')
    assert.deepEqual((await tabla('operacionesPendientes')).filas[0], original)
    resultados.push('Logout offline en Chrome: bloqueo y conservación del sobre cifrado')
    await red(false)
    await p.cdp('Page.reload',{})
    await entrar(editorEmail,editorClave)
    await abrirGanado()
    await prepararEditor()
    assert.deepEqual((await tabla('operacionesPendientes')).filas[0], original)

    p = propietario
    await api(ruta+'/familia/integrantes/'+editorId,{rol:'LECTOR'},204,'PUT')
    p = editor
    await api(fichas,alta(randomUUID(),'Denegado en prueba'),403)
    await boton('Actualizar','.animals-list-heading')
    await esperarElemento(p,'.reader-note','Acceso de lectura')
    assert.equal(await p.evaluar("document.body.innerText.includes('Bovino provisional del editor')"),false)
    assert.deepEqual((await tabla('operacionesPendientes')).filas[0], original)
    await capturar('06-rol-lector-protege-pendientes','.automatic-sync')
    resultados.push('Propietario de otra sesión cambia EDITOR a LECTOR. Backend rechaza el envío y Chrome oculta el contenido')

    p = propietario
    await api(ruta+'/membresias/'+editorId,null,204,'DELETE')
    p = editor
    await api(ruta+'/acceso',null,403)
    await boton('Actualizar','.animals-list-heading')
    await esperarElemento(p,'.animals-empty','No hay acceso vigente')
    assert.deepEqual((await tabla('operacionesPendientes')).filas[0], original)
    await capturar('07-membresia-revocada','.animals-empty')
    p = propietario
    assert.equal((await api(fichas)).items.length,1)
    resultados.push('Revocación real por API desde otra sesión. La ficha ajena no queda visible y el sobre local sigue intacto')
    await p.cdp('Page.reload',{})
    await abrirGanado()
    await comprobarCompositor()
  } finally {
    await chromeEditor.cerrar()
    p = propietario
  }
}

async function comprobarCompositor(capturas = true) {
  await boton('Asistente ganadero','.producer-sidebar')
  const texto = '.asistente-formulario textarea'
  await esperarElemento(p,texto)
  for (const ancho of [320,390,768,1440]) {
    await p.cdp('Emulation.setDeviceMetricsOverride',{ width:ancho,height:620,deviceScaleFactor:1,mobile:ancho<768,
      screenWidth:ancho,screenHeight:620 })
    const accesible = await p.evaluar(`(() => {
      const e=document.querySelector(${literal(texto)});
      e.scrollIntoView({block:'center',behavior:'instant'}); e.focus({preventScroll:true});
      const r=e.getBoundingClientRect();
      return { foco:document.activeElement===e, etiqueta:e.labels[0]?.textContent.trim(),
        ancho:innerWidth, contenido:document.documentElement.scrollWidth, arriba:r.top,
        abajo:r.bottom, alto:innerHeight };
    })()`)
    assert.ok(accesible.foco && accesible.etiqueta === 'Pregunta' && accesible.ancho === ancho
      && accesible.contenido <= ancho && accesible.arriba >= 0 && accesible.abajo <= accesible.alto,
    'El compositor del asistente no quedó accesible a ' + ancho + ': ' + JSON.stringify(accesible))
    if (capturas && ancho === 390) await capturar('08-compositor-asistente-movil',texto)
  }
  if (capturas) resultados.push('Compositor del asistente accesible y con etiqueta en viewport de 620 px de alto, 320 a 1440 px de ancho. Teclado virtual físico no evaluado.')
}



async function comprobarRenovacionTardia() {
  await p.cdp('Page.addScriptToEvaluateOnNewDocument',{
    source:'window.comprobarRenovacionTardia=true',
  })
  await p.abrir(origen+'/#mi-cuenta')
  await p.cdp('Page.reload',{})
  await esperarElemento(p,'.logout-button')
  await hasta(() => p.evaluar('typeof window.entregarIdentidadRenovada==="function"'),
    'No quedó retenida la identidad de la renovación en segundo plano')
  await boton('Cerrar sesión')
  await esperarElemento(p,'#login-correo')
  await hasta(() => p.evaluar("!localStorage.getItem('ganadoconecta:salida-remota-pendiente')"),
    'No se confirmó el cierre remoto')
  await p.evaluar("(function(){window.reaparecioSesion=false;new MutationObserver(()=>{if(document.querySelector('.site-header')?.dataset.autenticado==='true')window.reaparecioSesion=true}).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-autenticado']});window.entregarIdentidadRenovada();return true})()")
  await p.evaluar('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
  assert.equal(await p.evaluar("window.reaparecioSesion || document.querySelector('.site-header').dataset.autenticado==='true'"),
    false, 'La renovación tardía restauró una sesión ya cerrada')
  await api('/api/v1/auth/me',null,401)
  resultados.push({caso:'Renovación tardía después de logout',estado:'APROBADO',
    evidencia:'La respuesta real de /me se entregó después de cerrar la sesión y la interfaz siguió desconectada.'})
}


async function comprobarCuotaReal() {
  const seccion = 'form[aria-label="Alta provisional tras desbloqueo"]'
  await api('/api/v1/ganaderias',{id:ganaderiaId,nombre:ganaderia},201)
  await api(fichas,alta(animalId,nombreConfirmado),201)
  await p.cdp('Page.reload',{})
  await abrirGanado()
  await prepararEditor()
  const hoja = p
  p = await chrome.pagina({ancho:390,alto:850,movil:true})
  try {
    await red(true)
    await p.abrir(origen+'/')
    await esperarElemento(p,'.gc-desbloqueo-offline input[type=password]')
    await guardar(frase,'.gc-desbloqueo-offline input[type=password]')
    await boton('Desbloquear fichas','.gc-desbloqueo-offline')
    await pulsar(p,'summary','Registrar bovino sin conexión')
    const rellenar = async nombre => {
      await guardar('HEMBRA',seccion+' select')
      await guardar(nombre,seccion+' input')
      await boton('Guardar alta provisional',seccion)
    }
    await rellenar('Sobre sintético anterior a la cuota')
    await esperarElemento(p,seccion+' [role=status]','Pendiente de sincronización')
    const antes = (await tabla('operacionesPendientes')).filas
    assert.equal(antes.length,1)
    assert.ok(antes[0].sobre>16 && !antes[0].claro)
    const {quota} = await p.cdp('Storage.getUsageAndQuota',{origin:origen})
    try {
      await p.cdp('Storage.overrideQuotaForOrigin',{origin:origen,quotaSize:1})
    } catch {
      resultados.push({caso:'Cuota real de IndexedDB',estado:'BLOQUEADO',
        evidencia:'Chrome no permitió fijar un límite de cuota por origen. Se conserva la prueba controlada.'})
      return
    }
    try {
      const limitada = await p.cdp('Storage.getUsageAndQuota',{origin:origen})
      assert.ok(limitada.quota<quota && limitada.quota<=1)
      await p.evaluar(`(() => {
        window.resultadoCuota = {exceso:false,ids:[]};
        const transaccion=IDBDatabase.prototype.transaction;
        IDBDatabase.prototype.transaction=function(...args){
          const t=transaccion.apply(this,args);
          const detectar=e=>{if((e.target?.error ?? t.error)?.name==='QuotaExceededError') window.resultadoCuota.exceso=true};
          t.addEventListener('abort',detectar);t.addEventListener('error',detectar);return t;
        };
        for(const m of ['add','put']){
          const guardar=IDBObjectStore.prototype[m];
          IDBObjectStore.prototype[m]=function(r,...args){
            if(this.name==='operacionesPendientes' && r.operationId)window.resultadoCuota.ids.push(r.operationId);
            return guardar.call(this,r,...args);
          }
        }
      })()`)
      await rellenar('Alta sintética bajo cuota limitada')
      await hasta(() => p.evaluar(`!document.querySelector(${literal(seccion + ' button[type=submit], ' + seccion + ' button')})?.disabled
        && Boolean(document.querySelector(${literal(seccion + ' [role=alert], ' + seccion + ' [role=status]')}))`),
      'No se recibió estado del intento con cuota limitada')
      const resultado = await p.evaluar(`({exceso:window.resultadoCuota.exceso,
        alerta:document.querySelector(${literal(seccion + ' [role=alert]')})?.textContent,
        estado:document.querySelector(${literal(seccion + ' [role=status]')})?.textContent})`)
      if (!resultado.exceso && resultado.estado?.includes('Altas pendientes: 2')) {
        const filas = (await tabla('operacionesPendientes')).filas
        assert.ok(filas.every(x=>!x.claro && x.sobre>16))
        assert.deepEqual(filas.find(x=>x.operationId===antes[0].operationId),antes[0])
        resultados.push({caso:'Cuota real de IndexedDB',estado:'BLOQUEADO',
          evidencia:'Chrome anunció el límite por origen, pero aceptó el sobre cifrado y no devolvió QuotaExceededError. Se conserva la prueba controlada.'})
        return
      }
      assert.ok(resultado.exceso, 'IndexedDB no informó QuotaExceededError · ' + (resultado.alerta ?? resultado.estado ?? 'Sin mensaje'))
      assert.match(resultado.alerta,/No se confirmó el guardado local/)
      assert.deepEqual((await tabla('operacionesPendientes')).filas,antes)
    } finally {
      await p.cdp('Storage.overrideQuotaForOrigin',{origin:origen})
    }
    await boton('Guardar alta provisional',seccion)
    await esperarElemento(p,seccion+' [role=status]','Pendiente de sincronización')
    const despues = (await tabla('operacionesPendientes')).filas
    const intentos = await p.evaluar('window.resultadoCuota.ids')
    assert.equal(despues.length,2)
    assert.ok(intentos.length>=2 && new Set(intentos).size===1)
    assert.deepEqual(despues.find(x=>x.operationId===antes[0].operationId),antes[0])
    assert.ok(despues.every(x=>!x.claro && x.sobre>16))
    resultados.push({caso:'Cuota real de IndexedDB',estado:'APROBADO',evidencia:
      'Chrome produjo QuotaExceededError con límite de 1 byte en el origen del perfil desechable. La operación anterior quedó íntegra y el reintento conservó el operationId.'})
  } finally { await p.cerrar(); p = hoja }
}


async function comprobarRotacionConcurrente() {
  await api('/api/v1/ganaderias',{id:ganaderiaId,nombre:ganaderia},201)
  await api(fichas,alta(animalId,nombreConfirmado),201)
  await p.cdp('Page.reload',{})
  await abrirGanado()
  await prepararEditor()
  const principal = p
  const otraFrase = palabraAleatoria()
  const altaLocal = 'Alta sintética antes de dos rotaciones'
  const seccion = 'form[aria-label="Alta provisional tras desbloqueo"]'

  async function abrirFrio() {
    p = await chrome.pagina({ancho:390,alto:850,movil:true})
    await red(true)
    await p.abrir(origen+'/')
    await esperarElemento(p,'.gc-desbloqueo-offline input[type=password]')
    return p
  }
  async function abrirFrase(valor) {
    await guardar(valor,'.gc-desbloqueo-offline input[type=password]')
    await boton('Desbloquear fichas','.gc-desbloqueo-offline')
  }
  async function rotar(nueva) {
    await boton('Cambiar clave local','.gc-copia-offline')
    for (const [i, valor] of [frase,nueva,nueva].entries()) {
      await campo(p,'input',valor,'.gc-copia-offline label:has(input[type=password]):nth-of-type('+(i+1)+')')
    }
    await boton('Actualizar frase','.gc-copia-offline')
  }

  const fria = await abrirFrio()
  await abrirFrase(frase)
  await pulsar(p,'summary','Registrar bovino sin conexión')
  await guardar('HEMBRA',seccion+' select')
  await guardar(altaLocal,seccion+' input')
  await boton('Guardar alta provisional',seccion)
  await esperarElemento(p,seccion+' [role=status]','Pendiente de sincronización')
  const pendienteAntes = (await tabla('operacionesPendientes')).filas
  assert.equal(pendienteAntes.length,1)
  await fria.cerrar()
  p = principal

  const primera = p
  await p.evaluar(`(() => {
    const derivar=crypto.subtle.deriveKey.bind(crypto.subtle);
    crypto.subtle.deriveKey=(...args)=>{
      crypto.subtle.deriveKey=derivar;
      return new Promise((resolve,reject)=>{
        window.reanudarRotacion=()=>derivar(...args).then(resolve,reject);
      });
    };
  })()`)
  await rotar(otraFrase)
  await hasta(() => primera.evaluar('typeof window.reanudarRotacion==="function"'),'No se pausó la primera rotación')
  const segunda = await chrome.pagina({ancho:1440,alto:960})
  try {
    p = segunda
    await p.abrir(origen+'/#mis-ganaderias')
    await abrirGanado()
    await rotar(fraseNueva)
    await esperarElemento(p,'.gc-copia-offline [role=status]','Frase local actualizada')
    p = primera
    await p.evaluar('window.reanudarRotacion(); true')
    await esperarElemento(p,'.gc-copia-offline [role=alert]')
    assert.deepEqual((await tabla('operacionesPendientes')).filas,pendienteAntes)
  } finally { await segunda.cerrar(); p = principal }

  const reabierta = await abrirFrio()
  try {
    await abrirFrase(otraFrase)
    await esperarElemento(p,'.gc-desbloqueo-offline [role=alert]','El código o la frase no coincide')
    await abrirFrase(fraseNueva)
    await esperarElemento(p,'[aria-label="Pendientes locales cifrados"]',altaLocal)
    assert.deepEqual((await tabla('operacionesPendientes')).filas,pendienteAntes)
  } finally { await reabierta.cerrar(); p = principal }
  resultados.push({caso:'Rotación concurrente',estado:'APROBADO',evidencia:
    'La segunda pestaña confirmó su versión mientras la primera seguía en derivación. Al continuar, la primera no pudo sobrescribirla. La frase confirmada abrió el pendiente original.'})
}

async function comprobarFinal() {
  const idOtraGanaderia = randomUUID()
  const otraGanaderia = 'Segunda finca sintética ' + idOtraGanaderia.slice(0,8)
  const segundoCorreo = 'etapa6-admin-' + randomBytes(8).toString('hex') + '@example.invalid'
  const segundaClave = randomBytes(24).toString('base64url')
  const responsable = (await api('/api/v1/auth/me')).usuarioId
  const hoja = p

  async function paso(caso, comprobar) {
    process.stdout.write('Chrome · ' + caso + '\n')
    try { resultados.push({ caso, estado:'APROBADO', evidencia:await comprobar() }) }
    catch (error) {
      resultados.push({ caso, estado:error.bloqueado ? 'BLOQUEADO' : 'FALLIDO', evidencia:error.message.split('\n')[0] })
    }
  }

  async function abrirPagina() {
    p = await chrome.pagina({ ancho:1440, alto:960 })
    await instrumentar()
    await p.abrir(origen + '/#mis-ganaderias')
    return p
  }

  async function cambiarGanaderia(id) {
    await guardar(id,'.gc-selector select')
    await hasta(() => p.evaluar('document.querySelector(".gc-selector select")?.value===' + literal(id)), 'No cambió la ganadería')
    await esperarElemento(p, '.hf-indicadores[aria-busy=false]')
  }

  async function escribir(nombre) {
    await boton('Nuevo bovino')
    await guardar('HEMBRA','#animal-sexo')
    await guardar(nombre,'#animal-nombre')
    await boton('Registrar animal','#registro-animal')
  }

  const mostrarTexto = async texto => p.evaluar('document.body.innerText.includes(' + literal(texto) + ')')
  const oculto = async texto => assert.equal(await mostrarTexto(texto), false, 'El contenido anterior permaneció visible')
  const campoFrase = (etiqueta, valor) => campo(p,'input',valor,'.gc-copia-offline label:has(input[type=password]):' + etiqueta)
  const avisoCierre = "localStorage.getItem('ganadoconecta:salida-remota-pendiente')==='1'"
  const pendiente = 'Bovino cifrado de validación'
  await api('/api/v1/ganaderias', { id:ganaderiaId, nombre:ganaderia }, 201)
  await api('/api/v1/ganaderias', { id:idOtraGanaderia, nombre:otraGanaderia }, 201)
  await api(fichas,alta(animalId,nombreConfirmado),201)
  const usuarioSegundaCuenta = (await api('/api/v1/auth/registro',{correo:segundoCorreo,contrasena:segundaClave},201)).id
  assert.ok(usuarioSegundaCuenta)
  await p.cdp('Page.reload',{})
  await abrirGanado()
  await prepararEditor()

  await paso('Renovación concurrente', async () => {
    const [primera,segunda] = await Promise.all([chrome.pagina({}),chrome.pagina({})])
    try {
      p = primera
      await instrumentar()
      p = segunda
      await instrumentar()
      await Promise.all([primera.abrir(origen+'/#mis-ganaderias'),segunda.abrir(origen+'/#mis-ganaderias')])
      await Promise.all([primera,segunda].map(tab => esperarElemento(tab,'#mis-ganaderias')))
      for (const tab of [primera,segunda]) {
        p = tab
        assert.deepEqual(await tab.evaluar('window.renovaciones'),[200], 'La renovación de la pestaña no fue única y exitosa')
        assert.equal((await api('/api/v1/auth/me')).usuarioId,responsable,'La renovación cambió la identidad')
      }
      return 'Dos restauraciones reales en pestañas simultáneas devolvieron 200, con un POST por pestaña y la misma identidad.'
    } finally {
      await Promise.all([primera.cerrar(),segunda.cerrar()])
      p = hoja
    }
  })

  await red(true)
  await hasta(() => p.evaluar('!navigator.onLine'), 'Chrome no pasó a offline')
  await escribir(pendiente)
  await esperarElemento(p,'.animals-notice','Pendiente de sincronización')
  const original = (await tabla('operacionesPendientes')).filas[0]
  assert.ok(original.sobre>16 && !original.claro)
  await red(false)

  await paso('Cambio de ganadería y respuesta tardía',async () => {
    await p.evaluar('window.demorarListado = true')
    await boton('Actualizar','.animals-list-heading')
    await hasta(() => p.evaluar('typeof window.entregarListado==="function"'), 'El listado real no quedó retenido')
    await cambiarGanaderia(idOtraGanaderia)
    await boton('Mi ganado','.producer-sidebar')
    await esperarElemento(p,'.animals-empty')
    await p.evaluar('window.entregarListado()')
    await oculto(nombreConfirmado)
    await oculto(pendiente)
    await cambiarGanaderia(ganaderiaId)
    await boton('Mi ganado','.producer-sidebar')
    await esperarElemento(p,'.animal-list',nombreConfirmado)
    await esperarElemento(p,'.automatic-sync','Desbloquea la cola')
    assert.deepEqual((await tabla('operacionesPendientes')).filas[0], original)
    return 'El listado tardío del ámbito anterior no apareció. La cola seguía cifrada y exigió desbloqueo al regresar.'
  })

  await paso('Cierre de pestaña durante rotación',async () => {
    const tab = await abrirPagina()
    try {
      await abrirGanado()
      await p.evaluar("(() => { const derivar=crypto.subtle.deriveKey.bind(crypto.subtle); crypto.subtle.deriveKey=(...args)=>{window.rotacionPausada=args[0].iterations;return new Promise(() => {})} })()")
      await boton('Cambiar clave local','.gc-copia-offline')
      await campoFrase('nth-of-type(1)',frase)
      await campoFrase('nth-of-type(2)',fraseNueva)
      await campoFrase('nth-of-type(3)',fraseNueva)
      await boton('Actualizar frase','.gc-copia-offline')
      await hasta(() => tab.evaluar('window.rotacionPausada===600000'),'La rotación no llegó a la derivación aprobada')
    } finally {
      await tab.cerrar()
      p = hoja
    }
    await p.cdp('Page.reload',{})
    await abrirGanado()
    await boton('Desbloquear cola privada','.gc-copia-offline')
    await campo(p,'input[type=password]',frase,'.gc-copia-offline')
    await boton('Abrir cola privada','.gc-copia-offline')
    await esperarElemento(p,'.local-pending-list',pendiente)
    assert.deepEqual((await tabla('operacionesPendientes')).filas[0], original)
    return 'La pestaña se cerró durante PBKDF2 de 600 000 iteraciones. La frase anterior abrió el pendiente original.'
  })


  await paso('Accesibilidad de preparación, cola y rotación',async () => {
    await esperarElemento(p,'.gc-copia-offline [role=status]','Cola privada abierta')
    await boton('Cambiar clave local','.gc-copia-offline')
    const controles = await p.evaluar("[...document.querySelectorAll('.gc-copia-offline input[type=password]')].map(e=>e.labels[0]?.textContent.trim())")
    assert.deepEqual(controles,['Código o frase anterior','Nueva frase local','Confirmar nueva frase'])
    await p.evaluar("document.querySelector('.gc-copia-offline input[type=password]').focus()")
    await p.cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9})
    await p.cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9})
    assert.equal(await p.evaluar('document.activeElement.labels?.[0]?.textContent.trim()'),'Nueva frase local')
    await boton('Cancelar','.gc-copia-offline')
    return 'Etiquetas, paso de Tab y región de estado comprobados en la interfaz real.'
  })



  await paso('Asistente y pesaje pendiente accesibles',async () => {
    await comprobarCompositor(false)
    const contraste = await p.evaluar(`(() => {
      const opaco = valor => !/^rgba\\(.*[, ]0\\)$/.test(valor) && valor!=='transparent';
      const luz = valor => {
        const rgb = valor.match(/[\\d.]+/g).slice(0,3).map(Number).map(x=>x/255)
          .map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4);
        return 0.2126*rgb[0]+0.7152*rgb[1]+0.0722*rgb[2];
      };
      return ['.asistente-ambito','.asistente-formulario .button-primary'].map(selector=>{
        const e=document.querySelector(selector);
        let fondo=e;
        while(!opaco(getComputedStyle(fondo).backgroundColor)) fondo=fondo.parentElement;
        const a=luz(getComputedStyle(e).color);
        const b=luz(getComputedStyle(fondo).backgroundColor);
        return (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
      });
    })()`);
    assert.ok(contraste.every(valor => valor>=4.5),'Contraste inferior a 4.5:1 en un control del asistente')
    await p.cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:960,deviceScaleFactor:1,mobile:false})
    const tab = await chrome.pagina({ancho:390,alto:850,movil:true})
    try {
      p = tab
      await red(true)
      await p.abrir(origen+'/')
      await esperarElemento(tab,'.gc-desbloqueo-offline input[type=password]')
      await guardar(frase,'.gc-desbloqueo-offline input[type=password]')
      await boton('Desbloquear fichas','.gc-desbloqueo-offline')
      await esperarElemento(tab,'.gc-alta-local-reabierta','Registrar pesaje sin conexión')
      await pulsar(tab,'summary','Registrar pesaje sin conexión')
      const comprobado = await tab.evaluar(`(() => {
        const campos=[...document.querySelectorAll('.gc-desbloqueo-offline details[open] :is(input,select,textarea)')];
        const etiquetas=campos.map(e=>e.labels[0]?.textContent.trim());
        return {etiquetas, ancho: document.documentElement.scrollWidth<=innerWidth};
      })()`);
      assert.ok(comprobado.ancho && comprobado.etiquetas.some(e=>e?.includes('Peso en kilogramos'))
        && comprobado.etiquetas.every(Boolean),'El pesaje offline carece de una etiqueta o se desborda a 390 px')
      return 'Compositor enfocable y visible a cuatro anchos, dos combinaciones con contraste ≥4.5:1 y campos de pesaje etiquetados a 390 px.'
    } finally {
      await tab.cerrar()
      p = hoja
      await boton('Mi ganado','.producer-sidebar')
    }
  })

  await paso('Migración por titular y descarte protegido',async () => {
    const migracionId = randomUUID()
    const finca = 'Finca de migración sintética'
    const base = randomUUID()
    const ficha = 'Vientre sintético de migración'
    const propio = alta(randomUUID(),'Pendiente legado del titular')
    const ajeno = alta(randomUUID(),'Pendiente legado de otra cuenta')
    await api('/api/v1/ganaderias',{id:migracionId,nombre:finca},201)
    await api('/api/v1/ganaderias/'+migracionId+'/animales',alta(base,ficha),201)
    await p.evaluar((`new Promise((resolve,reject)=>{
      const req=indexedDB.open('ganadoconecta-offline');
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{
        const db=req.result;
        const tx=db.transaction('operacionesPendientes','readwrite');
        const s=tx.objectStore('operacionesPendientes');
        const fecha=new Date().toISOString();
        for(const [usuarioId,payload] of ${literal([[responsable,propio],[usuarioSegundaCuenta,ajeno]])}){
          const ganaderiaId=${literal(migracionId)};
          const contextoClave=usuarioId+':'+ganaderiaId;
          s.add({usuarioId,ganaderiaId,contextoClave, clave:contextoClave+':'+payload.operationId,
            animalClave:contextoClave+':'+payload.animalId, animalId:payload.animalId,
            operationId:payload.operationId,payload,creadoEnLocal:fecha,actualizadoEnLocal:fecha,
            estado:'CONFLICTO',ultimoError:'CONFLICTO',intentos:1,leaseId:null,leaseHasta:null,confirmacion:null});
        }
        tx.onabort=()=>reject(tx.error);
        tx.oncomplete=()=>{db.close();resolve(true)};
      };
    })`))
    const verFilas = () => p.evaluar(`new Promise((resolve,reject)=>{
      const req=indexedDB.open('ganadoconecta-offline');
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{
        const db=req.result;
        const tx=db.transaction('operacionesPendientes');
        const r=tx.objectStore('operacionesPendientes').getAll();
        r.onsuccess=()=>resolve(r.result.filter(x=>x.ganaderiaId===${literal(migracionId)}).map(x=>({
          id:x.operationId,animalId:x.animalId,claro:'payload' in x,sobre:x.contenidoProtegido?.cifrado?.byteLength??0,
          archivado:Boolean(x.archivadaEnLocal),fecha:x.creadoEnLocal,version:db.version})));
        r.onerror=()=>reject(r.error);
        tx.oncomplete=()=>db.close();
      };
    })`)
    const previas = await verFilas()
    assert.equal(previas.length,2)
    assert.ok(previas.every(x=>x.claro && x.version===5))
    await p.cdp('Page.reload',{})
    await pulsar(p,'.farm-option',finca)
    await esperarElemento(p,'.hf-indicadores[aria-busy=false]')
    await boton('Mi ganado','.producer-sidebar')
    await esperarElemento(p,'.gc-copia-offline','requieren migración protegida')
    await oculto(propio.nombre)
    await oculto(ajeno.nombre)
    await prepararEditor(ficha)
    await esperarElemento(p,'.local-pending-list',propio.nombre)
    await oculto(ajeno.nombre)
    const migradas = await verFilas()
    assert.deepEqual(migradas.find(x=>x.id===ajeno.operationId),previas.find(x=>x.id===ajeno.operationId))
    const convertida = migradas.find(x=>x.id===propio.operationId)
    assert.ok(convertida.sobre>16 && !convertida.claro)
    assert.equal(convertida.animalId,propio.animalId)
    assert.equal(convertida.fecha,previas.find(x=>x.id===propio.operationId).fecha)
    await pulsar(p,'[aria-label="Abrir centro de sincronización"]')
    await hasta(() => p.evaluar("document.activeElement?.id==='automatic-sync-title'"),'El centro no recibió foco')
    await boton('Descartar copia local','.local-pending')
    await esperarElemento(p,'.local-pending [aria-label="Confirmación de descarte local"]','no revierte un envío')
    await boton('Confirmar descarte local')
    await esperarElemento(p,'.animals-notice','Operación retirada de la cola activa')
    assert.deepEqual((await verFilas()).find(x=>x.id===propio.operationId),{...convertida,archivado:true})
    await cambiarGanaderia(ganaderiaId)
    await boton('Mi ganado','.producer-sidebar')
    await esperarElemento(p,'.animal-list',nombreConfirmado)
    return 'El titular migró únicamente su operación y archivó el conflicto cifrado. El sobre ajeno permaneció intacto y nunca apareció en la interfaz.'
  })

  await paso('Expiración de 168 horas',async () => {
    const tab = await chrome.pagina({})
    try {
      p = tab
      await red(true)
      await tab.cdp('Page.addScriptToEvaluateOnNewDocument',{
        source:"(() => { const Real=Date; const ahora=()=>Real.now()+168*3600000+60000; window.Date=class extends Real { constructor(...args){ super(...(args.length?args:[ahora()])); } static now(){return ahora()} }; })()",
      })
      await tab.abrir(origen+'/')
      await esperarElemento(tab,'.gc-desbloqueo-offline input[type=password]')
      await guardar(frase,'.gc-desbloqueo-offline input[type=password]')
      await boton('Desbloquear fichas','.gc-desbloqueo-offline')
      await esperarElemento(tab,'.gc-desbloqueo-offline [role=alert]','La autorización local venció')
      await oculto(nombreConfirmado)
      await oculto(pendiente)
      assert.deepEqual((await tabla('operacionesPendientes')).filas[0], original)
      return 'Con el reloj del documento en 168 horas más un minuto, el contexto local rechazó el desbloqueo y conservó el sobre.'
    } finally { await tab.cerrar(); p = hoja }
  })

  await paso('Logout offline y cierre remoto al reconectar',async () => {
    await red(true)
    await boton('Cerrar sesión','.producer-sidebar')
    await esperarElemento(p,'.gc-desbloqueo-offline','Recupera la conexión')
    assert.ok(await p.evaluar(avisoCierre))
    assert.deepEqual((await tabla('operacionesPendientes')).filas[0],original)
    await red(false)
    await hasta(async () => !await p.evaluar(avisoCierre), 'Al reconectar sin recargar siguió pendiente el cierre remoto', 8000)
    await api('/api/v1/auth/me',null,401)
    return 'La cola quedó bloqueada y, al reconectar sin F5, el cierre revocó el acceso anterior en el backend.'
  })
  await p.cdp('Page.reload',{})
  await entrar(segundoCorreo,segundaClave)
  const segundaIdentidad = (await api('/api/v1/auth/me')).usuarioId
  const fincaAjenaId = randomUUID()
  const fincaAjena = 'Finca de la segunda cuenta ' + fincaAjenaId.slice(0,8)
  await api('/api/v1/ganaderias',{id:fincaAjenaId,nombre:fincaAjena},201)
  await p.cdp('Page.reload',{})

  await paso('Cambio de cuenta y aislamiento de pendientes',async () => {
    await pulsar(p,'.farm-option',fincaAjena)
    await esperarElemento(p,'.hf-indicadores[aria-busy=false]')
    await boton('Mi ganado','.producer-sidebar')
    await esperarElemento(p,'.animals-empty')
    await oculto(pendiente)
    await oculto(nombreConfirmado)
    await api(ruta+'/acceso',null,403)
    assert.deepEqual((await tabla('operacionesPendientes')).filas[0],original)
    return 'La segunda cuenta no recuperó los datos de la primera. La API denegó el ámbito y el sobre no cambió.'
  })

  await paso('Suspensión desde otra sesión',async () => {
    assert.match(segundaIdentidad,/^[0-9a-f-]{36}$/)
    execFileSync('docker',['exec','gc-etapa6-pg','psql','-v','ON_ERROR_STOP=1','-U','etapa6',
      '-d','ganadoconecta_e2e_etapa6','-c',
      "INSERT INTO identidad.permiso_administracion(usuario_id,habilitado) SELECT id,true FROM identidad.usuario "+
      "WHERE email_normalizado LIKE 'etapa6-admin-%@example.invalid' AND id='"+segundaIdentidad+"'"],{stdio:'ignore'})
    const admin = p
    const victimaChrome = await abrirChrome(process.env.GC_E2E_CHROME ??
      'C:/Program Files/Google/Chrome/Application/chrome.exe',certificado)
    try {
      p = await victimaChrome.pagina({})
      await instrumentar()
      await entrar()
      await abrirGanado()
      const victima = p
      await red(true)
      p = admin
      await p.abrir(origen+'/#administracion')
      await p.cdp('Page.reload',{})
      await esperarElemento(p,'#titulo-administracion','Administración')
      await boton('Usuarios','.admin-nav')
      await guardar(correo,'.administracion-filtros input')
      await boton('Buscar cuentas')
      await esperarElemento(p,'.administracion-lista strong',correo)
      await pulsar(p,'summary','Gestionar cuenta')
      await guardar('SUSPENDER','details.admin-acciones[open] select')
      await guardar('Suspensión de cuenta sintética de verificación','details.admin-acciones[open] textarea')
      await boton('Revisar acción')
      await esperarElemento(p,'dialog[open] h3','Suspender cuenta')
      await guardar(segundaClave,'dialog[open] input[name=contrasena]')
      await boton('Confirmar acción','dialog[open]')
      await esperarElemento(p,'.administracion-lista .access-badge','Inactiva')
      p = victima
      await red(false)
      await api('/api/v1/auth/me',null,401)
      await hasta(() => p.evaluar("!!document.querySelector('#login-correo, .animals-list-heading')"), 'No se encontró el formulario ni la consulta al reconectar')
      if (!await p.evaluar("!!document.querySelector('#login-correo')")) await boton('Actualizar','.animals-list-heading')
      await esperarElemento(p,'#login-correo')
      return 'La suspensión autenticada desde otra sesión invalidó al usuario al reconectar. No hubo detección mientras estaba sin red.'
    } finally { await victimaChrome.cerrar(); p = admin }
  })
}

let recorridoCompleto = false
try {
  await instrumentar()
  if (fichas30 || probarActualizacion || permisos || compositor || interrupcion || final || tardia || cuotaReal || rotacionConcurrente) {
    await p.abrir(origen + '/')
    await hasta(() => p.evaluar("typeof window.solicitarPrueba === 'function'"), 'La portada no cargó')
    await api('/api/v1/auth/registro', { correo, contrasena: clave }, 201)
  } else {
  await p.abrir(origen + '/#crear-cuenta')
  await esperarElemento(p, '#registro-correo')
  await guardar(correo, '#registro-correo')
  await guardar(clave, '#registro-contrasena')
  await guardar(clave, '#registro-confirmacion')
  await boton('Crear mi cuenta', '#crear-cuenta')
  await esperarElemento(p, '#register-title', 'Cuenta creada correctamente')
  }
  await entrar()
  if (fichas30) await comprobarFichas30()
  else if (rotacionConcurrente) await comprobarRotacionConcurrente()
  else if (cuotaReal) await comprobarCuotaReal()
  else if (tardia) await comprobarRenovacionTardia()
  else if (final) await comprobarFinal()
  else if (permisos) await comprobarPermisos()
  else if (compositor) {
    await api('/api/v1/ganaderias', { id: ganaderiaId, nombre: ganaderia }, 201)
    await api(fichas, alta(animalId, nombreConfirmado), 201)
    await p.cdp('Page.reload',{})
    await abrirGanado()
    await comprobarCompositor()
  } else {
  const actor = (await api('/api/v1/auth/me')).usuarioId
  assert.ok(actor)
  await api('/api/v1/ganaderias', { id: ganaderiaId, nombre: ganaderia }, 201)
  await api(fichas, alta(animalId, nombreConfirmado), 201)
  // El servidor ya recibió el alta legada. El navegador conserva un conflicto con una respuesta perdida.
  await api(fichas, legado, 201)
  await p.evaluar(`new Promise((resolve,reject) => {
    const open=indexedDB.open('ganadoconecta-offline',4);
    open.onerror=()=>reject(open.error);
    open.onupgradeneeded=()=>{
      const db=open.result;
      const a=db.createObjectStore('operacionesPendientes',{keyPath:'clave'});
      a.createIndex('porContexto','contextoClave');
      a.createIndex('porOperacion','operationId',{unique:true});
      a.createIndex('porAnimalPendiente','animalClave',{unique:true});
      const c=db.createObjectStore('contextosOffline',{keyPath:'clave'}); c.createIndex('porUsuario','usuarioId');
      db.createObjectStore('fichasPreparadas',{keyPath:'clave'});
      const e=db.createObjectStore('eventosSanitariosPendientes',{keyPath:'clave'});
      e.createIndex('porContextoSanitario','contextoClave');
      e.createIndex('porOperacionSanitaria','operationId',{unique:true});
    };
    open.onsuccess=()=>{
      const db=open.result;
      const s=db.transaction('operacionesPendientes','readwrite');
      const contextoClave=${literal(actor + ':' + ganaderiaId)};
      const payload=${literal(legado)};
      const ahora=new Date().toISOString();
      s.oncomplete=()=>{db.close();resolve(true)};
      s.onabort=()=>reject(s.error);
      s.objectStore('operacionesPendientes').add({
        ...{usuarioId:${literal(actor)},ganaderiaId:${literal(ganaderiaId)},operationId:payload.operationId,animalId:payload.animalId},
        contextoClave,clave:contextoClave+':'+payload.operationId,animalClave:contextoClave+':'+payload.animalId,
        payload, estado:'CONFLICTO',ultimoError:'CONFLICTO',creadoEnLocal:ahora,actualizadoEnLocal:ahora,
        intentos:1,leaseId:null,leaseHasta:null,confirmacion:null,
      });
    };
  })`)
  await p.cdp('Page.reload', {})
  await abrirGanado()
  await esperarElemento(p, '.gc-copia-offline', 'requieren migración protegida')
  await hasta(() => p.evaluar("navigator.serviceWorker?.controller?.state === 'activated'"), 'Service Worker sin control')
  await boton('Seleccionar fichas', '.gc-copia-offline')
  await pulsar(p, '.gc-copia-opcion', nombreConfirmado)
  await pulsar(p, '.gc-copia-opcion', 'Este es un dispositivo de confianza')
  await aceptarCodigoGenerado()
  await boton('Guardar fichas sin conexión', '.gc-copia-offline')
  await esperarElemento(p, '.gc-copia-offline', 'Copia privada preparada')
  const migrada = await tabla('operacionesPendientes')
  assert.equal(migrada.version, 5)
  assert.deepEqual(migrada.filas.map(r => [r.operationId,r.estado,r.claro,r.sobre > 16]),
    [[legado.operationId, 'CONFLICTO', false, true]])
  await capturar('01-cola-v4-migrada', '.local-pending')
  resultados.push('V4 a V5 en Chrome: migración autorizada, mismo UUID y conflicto, contenido ausente en claro')

  await boton('Comprobar recibo exacto', '.local-pending')
  await esperarElemento(p, '.animals-notice', 'quedó conciliada')
  assert.ok((await tabla('operacionesPendientes')).filas[0].recibo > 16)
  assert.equal((await api(fichas)).items.filter(a => a.animalId === legado.animalId).length, 1)
  await capturar('02-recibo-exacto', '.animals-notice')
  resultados.push('Recibo original por API contra PostgreSQL, recibo local cifrado, sin nueva alta')

  await boton('Cambiar clave local','.gc-copia-offline')
  await campo(p, 'input', frase, '.gc-copia-offline label:has(input[type=password]):nth-of-type(1)')
  await campo(p, 'input', fraseNueva, '.gc-copia-offline label:has(input[type=password]):nth-of-type(2)')
  await campo(p, 'input', fraseNueva, '.gc-copia-offline label:has(input[type=password]):nth-of-type(3)')
  await boton('Actualizar frase','.gc-copia-offline')
  await esperarElemento(p, '.gc-copia-offline', 'Frase local actualizada')
  await chrome.cerrar()
  chrome = await abrir()
  p = await chrome.pagina({ ancho: 390, alto: 900, movil: true })
  await instrumentar()
  await red(true)
  await p.abrir(origen + '/')
  await esperarElemento(p, '.gc-desbloqueo-offline input[type=password]')
  await p.evaluar("document.querySelector('.gc-desbloqueo-offline input[type=password]').focus()")
  assert.equal(await p.evaluar("document.activeElement?.labels?.[0]?.textContent.trim()"), 'Código o frase de acceso local')
  await guardar(frase, '.gc-desbloqueo-offline input[type=password]')
  await boton('Desbloquear fichas', '.gc-desbloqueo-offline')
  await esperarElemento(p, '.gc-desbloqueo-offline [role=alert]', 'El código o la frase no coincide')
  await guardar(fraseNueva, '.gc-desbloqueo-offline input[type=password]')
  await boton('Desbloquear fichas', '.gc-desbloqueo-offline')
  await esperarElemento(p, '.gc-desbloqueo-offline h4', 'Fichas disponibles')
  assert.equal(await p.evaluar("!!document.querySelector('.gc-area-productor')"), false)
  await pulsar(p, 'summary', 'Registrar bovino sin conexión', '.gc-desbloqueo-offline')
  await campo(p, 'select', 'HEMBRA', '[aria-label="Alta provisional tras desbloqueo"]')
  await campo(p, 'input', nombreFrio, '[aria-label="Alta provisional tras desbloqueo"]')
  await boton('Guardar alta provisional', '[aria-label="Alta provisional tras desbloqueo"]')
  await esperarElemento(p, '[aria-label="Pendientes locales cifrados"]', nombreFrio)
  await pulsar(p, 'summary', 'Registrar pesaje sin conexión', '.gc-desbloqueo-offline')
  const peso = '[aria-label="Pesaje provisional"]'
  await campo(p, 'select', animalId, peso)
  await campo(p, 'input[type=number]', '387.125', peso)
  await campo(p, 'input[type=date]', fecha, peso)
  await boton('Guardar pesaje provisional', peso)
  await esperarElemento(p, '[aria-label="Pendientes locales cifrados"]', '387.125 kg')
  for (const ancho of [320,390,768,1440]) {
    await p.cdp('Emulation.setDeviceMetricsOverride',{width:ancho,height:900,deviceScaleFactor:1,mobile:ancho<768,
      screenWidth:ancho,screenHeight:900})
    assert.equal(await p.evaluar("document.documentElement.scrollWidth<=innerWidth"),true,'Desbordamiento a '+ancho+' px')
    if (ancho === 390) await capturar('03-peso-y-alta-tras-reapertura', '[aria-label="Pendientes locales cifrados"]')
  }
  const frios = await tabla('operacionesPendientes')
  const pesos = await tabla('eventosSanitariosPendientes')
  assert.ok(frios.filas.every(r => !r.claro && r.sobre > 16) && pesos.filas.every(r => !r.claro && r.sobre > 16))
  assert.equal(pesos.filas[0].eventId, pesos.filas[0].operationId)
  resultados.push('Rotación real, cierre completo, frase nueva y dos escrituras cifradas offline sin sesión remota')
  resultados.push('Reapertura con etiqueta de frase y sin desbordamiento a 320, 390, 768 y 1440 px')
  await boton('Bloquear fichas','.gc-desbloqueo-offline')
  assert.equal(await p.evaluar("document.querySelector('.gc-desbloqueo-offline').innerText.includes('Alta cifrada')"), false)

  await red(false)
  await p.cdp('Emulation.setDeviceMetricsOverride', { width:1440, height:960, deviceScaleFactor:1, mobile:false })
  await p.cdp('Page.reload', {})
  await abrirGanado()
  await esperarElemento(p, '.automatic-sync', 'Desbloquea la cola')
  await boton('Desbloquear cola privada','.gc-copia-offline')
  await campo(p, 'input[type=password]', fraseNueva, '.gc-copia-offline')
  await boton('Abrir cola privada','.gc-copia-offline')
  if (probarActualizacion) {
    const paquete = () => p.evaluar("Array.from(document.scripts).find(s=>s.src.includes('/assets/index-'))?.src")
    const versionA = await paquete()
    await p.evaluar("window.retenerAlta = true")
    await boton('Sincronizar pendientes')
    await hasta(() => p.evaluar("window.altaAplicada === 201"), 'El POST real no quedó en espera')
    execFileSync('powershell.exe', ['-NoProfile','-File','tests/e2e/etapa6-version-pwa.ps1','-Version','B'],
      { stdio: 'ignore', timeout: 18_000 })
    await p.evaluar("navigator.serviceWorker.getRegistration().then(reg=>reg.update()).then(()=>true)")
    await esperarElemento(p, '.pwa-status-message', 'Nueva versión disponible')
    await hasta(() => p.evaluar("Array.from(document.querySelectorAll('.pwa-status button')).some(b=>b.textContent.includes('Actualizar ahora') && b.disabled)"),
      'La actualización no protegió la sincronización en curso')
    assert.equal(await paquete(), versionA)
    const enEnvio = (await tabla('operacionesPendientes')).filas.find(r => r.estado === 'SINCRONIZANDO')
    assert.equal(enEnvio.animalId, frios.filas.find(r=>r.estado==='PENDIENTE').animalId)
    assert.ok(!enEnvio.claro && enEnvio.sobre > 16)
    await capturar('05-actualizacion-durante-envio', '.pwa-status')
    await p.evaluar("window.perderRespuesta()")
    await hasta(() => p.evaluar("Array.from(document.querySelectorAll('.pwa-status button')).some(b=>b.textContent.includes('Actualizar ahora') && !b.disabled)"),
      'La actualización no quedó disponible tras el envío')
    assert.equal((await tabla('operacionesPendientes')).filas.find(r=>r.operationId===enEnvio.operationId).estado, 'ERROR_REINTENTABLE')
    await boton('Actualizar ahora', '.pwa-status')
    await esperarElemento(p, '.pwa-status', 'Actualización aplicada correctamente')
    assert.notEqual(await paquete(), versionA)
    assert.deepEqual((await tabla('operacionesPendientes')).filas.find(r=>r.operationId===enEnvio.operationId),
      { ...enEnvio, estado: 'ERROR_REINTENTABLE' })
    await abrirGanado()
    await boton('Desbloquear cola privada','.gc-copia-offline')
    await campo(p, 'input[type=password]', fraseNueva, '.gc-copia-offline')
    await boton('Abrir cola privada','.gc-copia-offline')
    resultados.push('Actualización A→B durante un POST real: espera, consentimiento y sobre cifrado con respuesta perdida')
  }
  if (interrupcion) {
    await p.evaluar('window.retenerAlta = true')
    await boton('Sincronizar pendientes')
    await hasta(() => p.evaluar('window.altaAplicada === 201'), 'La escritura real no llegó a PostgreSQL')
    const abandonado = (await tabla('operacionesPendientes')).filas.find(r => r.estado === 'SINCRONIZANDO')
    assert.ok(abandonado?.leaseHasta && !abandonado.claro && abandonado.sobre > 16)
    await p.cdp('Page.crash', {}, 2000).catch(() => {})
    await assert.rejects(p.evaluar('1', 2000), 'Chrome aún ejecuta el renderer después del fallo')
    await chrome.cerrar()
    chrome = await abrir()
    p = await chrome.pagina({ ancho:1440, alto:960 })
    await instrumentar()
    await p.cdp('Page.addScriptToEvaluateOnNewDocument', {
      source: "Object.defineProperty(navigator, 'locks', { value: undefined })",
    })
    await p.abrir(origen + '/#mis-ganaderias')
    await abrirGanado()
    assert.equal(await p.evaluar('typeof navigator.locks'), 'undefined')
    const leerAbandonado = async () => (await tabla('operacionesPendientes')).filas
      .find(r => r.operationId === abandonado.operationId)
    assert.deepEqual(await leerAbandonado(), abandonado)
    await boton('Desbloquear cola privada','.gc-copia-offline')
    await campo(p, 'input[type=password]', fraseNueva, '.gc-copia-offline')
    await boton('Abrir cola privada','.gc-copia-offline')
    await esperarElemento(p, '.local-pending-list', nombreFrio)
    assert.ok(Date.parse(abandonado.leaseHasta) > Date.now(), 'El lease venció antes de poder comprobarlo')
    await boton('Sincronizar pendientes')
    assert.deepEqual(await leerAbandonado(), abandonado, 'Un nuevo envío debe respetar el lease activo')
    await hasta(() => Date.now() >= Date.parse(abandonado.leaseHasta), 'El lease no venció dentro del plazo', 65_000)
    await boton('Sincronizar pendientes')
    await hasta(async () => (await leerAbandonado())?.estado === 'SINCRONIZADO', 'No se recuperó el lease vencido')
    await capturar('09-recuperacion-lease-sin-weblocks', '.animals-notice')
    resultados.push('Caída del renderer durante un POST confirmado, recuperación del lease y recibo idempotente sin Web Locks')
  } else if (probarActualizacion) {
    const principal = p
    const secundaria = await chrome.pagina({ ancho: 1440, alto: 960 })
    p = secundaria
    await instrumentar()
    await p.abrir(origen + '/#mis-ganaderias')
    await abrirGanado()
    await boton('Desbloquear cola privada','.gc-copia-offline')
    await campo(p, 'input[type=password]', fraseNueva, '.gc-copia-offline')
    await boton('Abrir cola privada','.gc-copia-offline')
    await esperarElemento(p, '.local-pending-list', nombreFrio)
    p = principal
    const enviar = "Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Sincronizar pendientes' && !b.disabled)"
    await hasta(async () => (await p.evaluar('!!(' + enviar + ')')) && await secundaria.evaluar('!!(' + enviar + ')'),
      'No se habilitó el envío en ambas pestañas')
    await Promise.all([p.evaluar('(' + enviar + ').click()'), secundaria.evaluar('(' + enviar + ').click()')])
    await hasta(async () => (await tabla('operacionesPendientes')).filas.every(r=>r.estado==='SINCRONIZADO'),
      'El reenvío concurrente no recuperó el recibo')
    resultados.push('Dos pestañas solicitaron sincronizar el mismo sobre tras la respuesta perdida')
  } else {
    await boton('Sincronizar pendientes')
    await esperarElemento(p, '.animals-notice', 'sincronizado')
  }
  const ganados = (await api(fichas)).items
  const remoto = ganados.filter(a => a.nombre === nombreFrio)
  assert.equal(remoto.length, 1)
  const medicion = (await api(fichas + '/' + animalId + '/pesos')).mediciones
  assert.equal(medicion.filter(m => m.id === pesos.filas[0].eventId && m.kilos === 387.125).length, 1)
  await capturar('04-reconexion-confirmada', probarActualizacion ? '.animal-list' : '.animals-notice')
  resultados.push('Revalidación online y envío por un único motor; una ficha y una medición confirmadas en PostgreSQL')
  }
  recorridoCompleto = true
} finally {
  const evidencia = permisos ? 'permisos-chrome' : compositor ? 'compositor-chrome'
    : rotacionConcurrente ? 'rotacion-concurrente-chrome' : cuotaReal ? 'cuota-chrome' : tardia ? 'renovacion-tardia-chrome' : final ? 'validacion-chrome' : interrupcion ? 'interrupcion-chrome' : 'offline-chrome'
  const archivo = recorridoCompleto ? `${evidencia}.json` : `${evidencia}-incompleto.json`
  try {
    await writeFile(join(destino, archivo), JSON.stringify({ resultados }, null, 2))
  } finally {
    await chrome.cerrar()
  }
}
console.log(`Chrome Etapa 6: ${resultados.length} comprobaciones registradas`)
if (resultados.some(resultado => resultado.estado === 'FALLIDO')) process.exitCode = 1
