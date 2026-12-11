import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { abrirChrome, campo, esperarElemento, hasta, literal, pulsar } from './chrome.mjs'

const origen = 'https://127.0.0.1:15191'
const certificado = process.env.GC_E2E_CERT
assert.ok(certificado, 'Configura GC_E2E_CERT con el certificado HTTPS local')
const directorio = resolve('.cache/etapa4-local/galeria-final')
await mkdir(directorio, { recursive: true })
const navegador = await abrirChrome(process.env.GC_E2E_CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', certificado)
const correo = 'etapa4-' + randomBytes(5).toString('hex') + '@example.invalid'
const clave = randomBytes(24).toString('base64url')
const idGanaderia = randomUUID()
const raiz = '/api/v1/ganaderias/' + idGanaderia
const animales = [
  { nombre: 'Inti', sexo: 'HEMBRA', categoria: 'VACA', raza: 'Brown Swiss', areteFrente: 'AYA-004' },
  { nombre: 'Killa', sexo: 'HEMBRA', categoria: 'VACA', raza: 'Criolla', areteFrente: 'AYA-002' },
  { nombre: 'Chaska', sexo: 'HEMBRA', categoria: 'TERNERA', raza: 'Brown Swiss', areteFrente: 'AYA-003' },
  { nombre: 'Apu', sexo: 'MACHO', categoria: 'TORO', raza: 'Criolla', areteFrente: 'AYA-001' },
  { nombre: 'Sumaq', sexo: 'HEMBRA', categoria: 'VACA', raza: 'Criolla', areteFrente: 'AYA-005' },
].map(a => ({ ...a, animalId: randomUUID(), operationId: randomUUID(), tipo: 'CREAR_ANIMAL',
  schemaVersion: 2, baseVersion: 0 }))
const inti = animales[0].animalId
const ficha = raiz + '/animales/' + inti
const enlace = origen + '/#animal/' + inti
const resultados = []
const soloFotos = process.argv.includes('--solo-fotos')
const ajustesCierre = process.argv.includes('--ajustes-cierre')
const soloArbol = ajustesCierre || process.argv.includes('--solo-arbol')
const soloVisual = process.argv.includes('--visuales')
const complementos = soloFotos || process.argv.includes('--complementos')
const base = p => p.evaluar('document.documentElement.scrollWidth <= innerWidth')
const boton = (p, nombre, ambito) => pulsar(p, 'button', nombre, ambito)
const filtro = (p, indicador) => campo(p, '.ficha-filtros input[type=search]', indicador)
const pestana = (p, nombre) => pulsar(p, 'button[role=tab]', nombre)
const buscarFicha = (p, nombre) => esperarElemento(p, '.animal-detail-heading h4', nombre)
const procedimiento = async (nombre, probar) => {
  await probar()
  resultados.push(nombre)
  console.log('OK ' + nombre)
}

async function captura(p, nombre) {
  assert.ok(await base(p), 'Desbordamiento horizontal en ' + nombre)
  await hasta(() => p.evaluar("Array.from(document.images).filter(i => i.getBoundingClientRect().width && i.getBoundingClientRect().height).every(i => i.complete && i.naturalWidth > 0)"),
    'Imágenes visibles incompletas en ' + nombre)
  await p.captura(join(directorio, nombre + '.png'))
}

async function preparar(p) {
  await p.cdp('Page.addScriptToEvaluateOnNewDocument', { source: String.raw`
    (() => {
      const enviar = window.fetch.bind(window);
      let autorizacion;
      window.fetch = (url, config) => {
        const cabecera = new Headers(config?.headers).get('Authorization');
        if (cabecera && String(url).startsWith('/api/v1/')) autorizacion = cabecera;
        return enviar(url, config);
      };
      window.gcEtapa4EnviarFoto = async (ruta, intentos = 1) => {
        const canvas = document.createElement('canvas');
        canvas.width = 240; canvas.height = 160;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#427652'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#fff'; ctx.fillText('Imagen comercial sintética', 20, 75);
        const png = await new Promise(resolver => canvas.toBlob(resolver, 'image/png'));
        const csrf = await enviar('/api/v1/auth/csrf', { credentials:'same-origin', cache:'no-store' });
        const token = (await csrf.json()).token;
        return Promise.all(Array.from({ length:intentos }, async () => {
          const respuesta = await enviar(ruta, { method:'POST', credentials:'same-origin', cache:'no-store',
            headers:{Authorization:autorizacion,'X-CSRF-TOKEN':token,'Content-Type':'image/png'}, body:png });
          return { estado: respuesta.status, datos: respuesta.ok ? await respuesta.json() : null };
        }));
      };
      window.gcEtapa4 = async (ruta, metodo, datos) => {
        if (!['/api/v1/ganaderias', '/api/v1/animales/localizacion/', '/api/v1/catalogo', '/api/v1/invitaciones', '/api/v1/administracion'].some(base =>
          ruta === base || ruta.startsWith(base + '/') || ruta.startsWith(base + '?') ||
            (base.endsWith('/') && ruta.startsWith(base)))) throw Error('Ruta fuera de fixtures');
        const headers = new Headers();
        if (autorizacion) headers.set('Authorization', autorizacion);
        if (metodo !== 'GET') {
          const r = await enviar('/api/v1/auth/csrf', { credentials: 'same-origin', cache: 'no-store' });
          headers.set('X-CSRF-TOKEN', (await r.json()).token);
          headers.set('Content-Type', 'application/json');
        }
        const r = await enviar(ruta, { method: metodo, headers, cache: 'no-store', credentials: 'same-origin',
          body: datos === undefined ? undefined : JSON.stringify(datos) });
        return { estado: r.status, cache: r.headers.get('Cache-Control'), datos: (r.headers.get('Content-Type') || '').includes('json') ? await r.json() : null };
      };
    })();
  ` })
}

async function api(p, ruta, metodo = 'GET', datos, estado = 200) {
  const expresion = 'window.gcEtapa4(...' + literal([ruta, metodo, datos ?? null]) +
    '.map((v,i) => i === 2 && v === null ? undefined : v))'
  let r = await p.evaluar(expresion)
  if (r.estado === 403 && r.datos?.codigo === 'CSRF_INVALIDO' && metodo !== 'GET') r = await p.evaluar(expresion)
  assert.equal(r.estado, estado, metodo + ' ' + ruta + ' ' + (r.datos?.codigo ?? ''))
  return r.datos
}
async function registrar(p, email) {
  await p.abrir(origen + '/#crear-cuenta')
  await esperarElemento(p, '#registro-correo')
  assert.ok(await campo(p, '#registro-correo', email))
  assert.ok(await campo(p, '#registro-contrasena', clave))
  assert.ok(await campo(p, '#registro-confirmacion', clave))
  await boton(p, 'Crear mi cuenta', '#crear-cuenta')
  await esperarElemento(p, '#register-title', 'Cuenta creada correctamente')
}
async function iniciar(p, url = origen + '/#iniciar-sesion', email = correo) {
  await p.abrir(url)
  await esperarElemento(p, '#login-correo')
  assert.ok(await campo(p, '#login-correo', email))
  assert.ok(await campo(p, '#login-contrasena', clave))
  await boton(p, 'Iniciar sesión', '#iniciar-sesion')
}
async function subir(p, nombre) {
  await esperarElemento(p, '.ficha-galeria input[type=file]')
  await p.cdp('DOM.enable')
  const { root } = await p.cdp('DOM.getDocument')
  const { nodeId } = await p.cdp('DOM.querySelector', { nodeId: root.nodeId, selector: '.ficha-galeria input[type=file]' })
  await p.cdp('DOM.setFileInputFiles', { nodeId, files: [resolve('img/marca', nombre)] })
  await esperarElemento(p, '.ficha-galeria [role=status]', 'Fotografía guardada.')
}

async function validarComplementos(p) {
  if (!soloFotos) await procedimiento('Lector activo consulta y una revocación impide abrir la ficha', async () => {
    const lector = await navegador.pagina()
    try {
      await preparar(lector)
      const correoLector = 'etapa4-lector-' + randomBytes(5).toString('hex') + '@example.invalid'
      await registrar(lector, correoLector)
      await iniciar(lector, origen + '/#iniciar-sesion', correoLector)
      await esperarElemento(lector, '#mis-ganaderias')
      const invitacion = await api(p, raiz + '/familia/invitaciones', 'POST', { correo: correoLector, rol: 'LECTOR' }, 201)
      await api(lector, '/api/v1/invitaciones/aceptar', 'POST', { codigo: invitacion.codigo })
      await lector.abrir(enlace)
      await buscarFicha(lector, 'Inti')
      assert.ok(!await lector.evaluar("Array.from(document.querySelectorAll('.animal-detail-heading button')).some(b=>b.textContent==='Editar ficha')"))
      await pestana(lector, 'Fotografías')
      await esperarElemento(lector, '.ficha-galeria', 'Este animal todavía no tiene fotografías privadas.')
      assert.equal(await lector.evaluar("Boolean(document.querySelector('.ficha-galeria input[type=file]'))"), false)
      await api(lector, ficha, 'PUT', { version: 1, nombre: 'Cambio rechazado' }, 403)
      const familia = await api(p, raiz + '/familia')
      const integrante = familia.integrantes.find(i => i.correo === correoLector)
      assert.ok(integrante)
      await api(p, raiz + '/membresias/' + integrante.usuarioId, 'DELETE', undefined, 204)
      await lector.cdp('Page.reload', {})
      await esperarElemento(lector, '[role=status]', 'No se encontró la ficha solicitada.')
    } finally { await lector.cerrar() }
  })


  if (!soloFotos) {
    await procedimiento('Editor autorizado puede consultar y editar sin cambiar identidad ni historiales', async () => {
      const editor = await navegador.pagina()
      try {
        await preparar(editor)
        const email = 'etapa4-editor-' + randomBytes(5).toString('hex') + '@example.invalid'
        await registrar(editor, email)
        await iniciar(editor, origen + '/#iniciar-sesion', email)
        await esperarElemento(editor, '#mis-ganaderias')
        const invitacion = await api(p, raiz + '/familia/invitaciones', 'POST', { correo: email, rol: 'EDITOR' }, 201)
        await api(editor, '/api/v1/invitaciones/aceptar', 'POST', { codigo: invitacion.codigo })
        await editor.abrir(enlace)
        await buscarFicha(editor, 'Inti')
        const antes = await api(editor, ficha)
        const pesos = await api(editor, ficha + '/pesos')
        await boton(editor, 'Editar ficha')
        assert.ok(await campo(editor, '.ficha-editor input', 'Inti editada'))
        await boton(editor, 'Guardar cambios')
        await buscarFicha(editor, 'Inti editada')
        const despues = await api(editor, ficha)
        for (const campo of ['animalId', 'ganaderiaId', 'sexo', 'estado', 'creadoEn']) assert.equal(despues[campo], antes[campo])
        assert.deepEqual(await api(editor, ficha + '/pesos'), pesos)
      } finally { await editor.cerrar() }
    })

  }
  if (!soloFotos) await procedimiento('Registro de peso desde el formulario y actualización del gráfico', async () => {
    await p.abrir(enlace)
    await buscarFicha(p, 'Inti editada')
    await pestana(p, 'Pesajes')
    await esperarElemento(p, '.grafico-peso svg')
    await pulsar(p, 'summary', 'Agregar pesaje')
    assert.ok(await campo(p, '#formulario-peso input[type=number]', '418.4'))
    assert.ok(await campo(p, '#formulario-peso input[type=date]', '2026-09-01'))
    await boton(p, 'Guardar peso', '#formulario-peso')
    await esperarElemento(p, '[role=status]', 'Medición registrada.')
    await hasta(() => p.evaluar("document.querySelectorAll('.grafico-peso circle').length === 4"), 'El gráfico no refleja el nuevo pesaje')
  })

  await procedimiento('Fotografías privadas y comerciales permanecen independientes', async () => {
    if (soloFotos) { await p.abrir(enlace); await buscarFicha(p, 'Inti') }
    await pestana(p, 'Fotografías')
    await subir(p, 'ganado-andino.png')
    const [privada] = await api(p, ficha + '/fotos')
    for (let i = 0; i < 3; i++) {
      const [subida] = await p.evaluar('window.gcEtapa4EnviarFoto(' + literal(ficha + '/fotos') + ')')
      assert.equal(subida.estado, 201)
    }
    const concurrentes = await p.evaluar('window.gcEtapa4EnviarFoto(' + literal(ficha + '/fotos') + ', 2)')
    assert.deepEqual(concurrentes.map(r => r.estado).sort((a,b) => a - b), [201, 409])
    assert.equal((await api(p, ficha + '/fotos')).length, 5)
    const privadaUrl = ficha + '/fotos/' + privada.id
    const privadaHttp = await p.evaluar('window.gcEtapa4(' + literal(privadaUrl) + ', "GET")')
    assert.equal(privadaHttp.estado, 200)
    assert.match(privadaHttp.cache, /no-store/)
    const enCache = await p.evaluar('(async () => {' +
      'for (const clave of await caches.keys()) {' +
      'const cache = await caches.open(clave);' +
      'if ((await cache.keys()).some(r => new URL(r.url).pathname === ' + literal(privadaUrl) + ')) return true;' +
      '}return false;})()')
    assert.equal(enCache, false)
    const anuncios = ficha + '/anuncios'
    const anuncio = await api(p, anuncios, 'POST', {
      id: randomUUID(), version: 0, titulo: 'Bovino sintético de referencia',
      caracteristicas: 'Datos sintéticos para comprobar separación de fotografías',
      ubicacionGeneral: 'Ayacucho', precioPen: 1000, autorizaContacto: false, genealogiaAutorizada: false,
    }, 201)
    const rutaFoto = anuncios + '/' + anuncio.id + '/fotos?version=' + anuncio.version
    const [comercial] = await p.evaluar('window.gcEtapa4EnviarFoto(' + literal(rutaFoto) + ')')
    assert.equal(comercial.estado, 201)
    const publicada = await api(p, anuncios + '/' + anuncio.id + '/estado', 'POST', {
      version: comercial.datos.version, accion: 'PUBLICAR',
    })
    const [fotoPublica] = publicada.fotos
    assert.notEqual(fotoPublica, privada.id)
    const antes = await api(p, ficha)
    const proyeccion = await api(p, '/api/v1/catalogo/' + anuncio.id)
    assert.equal(proyeccion.anuncio.raza, antes.raza)
    await api(p, ficha, 'PUT', { version: antes.version, nombre: antes.nombre, raza: 'Criolla de prueba',
      categoria: antes.categoria, sexo: undefined, areteFrente: antes.areteFrente, fechaNacimiento: antes.fechaNacimiento,
      nacimientoEstimado: antes.nacimientoEstimado })
    const proyeccionActual = await api(p, '/api/v1/catalogo/' + anuncio.id)
    assert.equal(proyeccionActual.anuncio.raza, 'Criolla de prueba')
    await api(p, ficha + '/fotos/' + privada.id, 'DELETE', undefined, 204)
    const visitante = await navegador.pagina()
    try {
      await preparar(visitante)
      await visitante.abrir(origen + '/#catalogo')
      const detalle = await api(visitante, '/api/v1/catalogo/' + anuncio.id)
      assert.deepEqual(detalle.anuncio.fotos, [fotoPublica])
      const url = '/api/v1/catalogo/' + anuncio.id + '/fotos/'
      assert.equal(await visitante.evaluar('fetch(' + literal(url + fotoPublica) + ').then(r=>r.status)'), 200)
      assert.equal(await visitante.evaluar('fetch(' + literal(url + privada.id) + ').then(r=>r.status)'), 404)
    } finally { await visitante.cerrar() }
  })
}

const p = await navegador.pagina()
try {
  await preparar(p)
  await procedimiento('Registro, login y selección de ganadería', async () => {
    await registrar(p, correo)
    await iniciar(p)
    await esperarElemento(p, '#iniciar-sesion .session-email')
    await esperarElemento(p, '#mis-ganaderias')
    await api(p, '/api/v1/ganaderias', 'POST', { id: idGanaderia, nombre: 'Ganadería sintética de Ayacucho' }, 201)
    await p.cdp('Page.reload', {})
    await pulsar(p, '.farm-option', 'Ganadería sintética de Ayacucho')
    await boton(p, 'Mi ganado', '.producer-sidebar')
    for (const animal of animales) {
      await api(p, raiz + '/animales', 'POST', { ...animal, fechaNacimiento: animal.nombre === 'Chaska' ? '2026-08-22' : '2024-05-18', nacimientoEstimado: false }, 201)
    }
    const fechas = ['2026-03-05', '2026-04-21', '2026-08-22']
    for (const [i, fecha] of fechas.entries()) {
      await api(p, ficha + '/pesos', 'POST', { id: randomUUID(), kilos: 382 + i * 11.4, fecha }, 201)
    }
    await api(p, ficha + '/vacunaciones', 'POST', { operationId: randomUUID(), eventId: randomUUID(),
      schemaVersion: 1, nombreVacuna: 'Registro sintético para revisión', fechaAplicacion: '2026-03-05' }, 201)
    await api(p, ficha + '/eventos-reproductivos', 'POST', { operationId: randomUUID(), eventId: randomUUID(),
      schemaVersion: 1, tipo: 'EVALUACION_GESTACION', fecha: '2026-04-21', estadoGestacion: 'CONFIRMADA' }, 201)
    await api(p, ficha + '/partos', 'POST', { operationId: randomUUID(), partoId: randomUUID(), schemaVersion: 1,
      fecha: '2026-08-22', resultado: 'CON_CRIAS_REGISTRADAS', padreId: animales[3].animalId,
      observaciones: 'Parto sintético para revisión', criaIds: [animales[2].animalId] }, 201)
    await api(p, ficha + '/genealogia/MADRE', 'PUT', { operationId: randomUUID(), schemaVersion: 1,
      progenitorAnimalId: animales[1].animalId }, 201)
    await api(p, raiz + '/animales/' + animales[1].animalId + '/genealogia/MADRE', 'PUT',
      { operationId: randomUUID(), schemaVersion: 1, progenitorAnimalId: animales[4].animalId }, 201)
    await boton(p, 'Actualizar', '.animals-list-heading')
    await esperarElemento(p, '.animal-option', 'Inti')
    if (!complementos && !soloArbol) await captura(p, '01-listado-escritorio')
  })

  if (soloArbol) {
    await p.abrir(enlace)
    await buscarFicha(p, 'Inti')
    await pestana(p, 'Genealogía')
    await esperarElemento(p, '.ficha-arbol a', 'Chaska')
    if (ajustesCierre) {
      const comprobarDimensiones = () => p.evaluar(`(() => {
        const nodos = [...document.querySelectorAll('.gc-arbol-rama > .gc-nodo-parentesco')];
        if (nodos.length !== 2) return false;
        const [a,b] = nodos.map(n => n.getBoundingClientRect());
        return a.width > 100 && Math.abs(a.width-b.width) < 1 && Math.abs(a.height-b.height) < 1;
      })()`)
      for (const ancho of [320,390,768,1440]) {
        await p.cdp('Emulation.setDeviceMetricsOverride', { width:ancho, height:980, deviceScaleFactor:1,
          mobile:ancho < 768, screenWidth:ancho, screenHeight:980 })
        await hasta(comprobarDimensiones, 'Dimensiones distintas en el árbol a ' + ancho)
        await hasta(() => p.evaluar(`(() => {
          const tira = document.querySelector('.animal-tabs');
          return Boolean(document.querySelector('.ficha-tabs-ayuda')) === (tira.scrollWidth - tira.clientWidth > 1)
            && document.documentElement.scrollWidth <= innerWidth;
        })()`), 'Indicación de pestañas o ancho incorrecto a ' + ancho)
        if (ancho < 768) {
          await p.evaluar("document.querySelector('.animal-tabs [aria-selected=true]').focus()")
          await p.cdp('Input.dispatchKeyEvent', { type:'keyDown', key:'End', code:'End', windowsVirtualKeyCode:35 })
          await esperarElemento(p, '[role=tab][aria-selected=true]', 'Anuncios')
          await hasta(() => p.evaluar("document.querySelector('.animal-tabs').scrollLeft > 0"), 'La pestaña final no entró en la vista')
          await p.cdp('Input.dispatchKeyEvent', { type:'keyDown', key:'Home', code:'Home', windowsVirtualKeyCode:36 })
          await esperarElemento(p, '[role=tab][aria-selected=true]', 'Resumen')
          await pestana(p, 'Genealogía')
        }
      }
      await pestana(p, 'Resumen')
      await esperarElemento(p, '.animal-detail-heading time[datetime="2026-08-22"]', '22 ago. 2026')
      await esperarElemento(p, '#ficha-animal-activa dd time[datetime="2024-05-18"]', '18 may. 2024')
      await pestana(p, 'Reproducción')
      await esperarElemento(p, '.births-panel time[datetime="2026-08-22"]', '22 ago. 2026')
      console.log('OK árbol, fechas es-PE y pestañas a 320, 390, 768 y 1440 px')
      resultados.push('Árbol, fechas es-PE y pestañas a 320, 390, 768 y 1440 px')
    } else {
      await p.cdp('Emulation.setDeviceMetricsOverride', { width:1440, height:1340, deviceScaleFactor:1,
        mobile:false, screenWidth:1440, screenHeight:1340 })
      await captura(p, '10-arbol-familiar')
      resultados.push('Árbol completo con descendencia visible')
    }
  } else if (complementos) await validarComplementos(p)
  else {
    await procedimiento('Filtros por servidor y paginación', async () => {
      const primera = await api(p, raiz + '/animales?limit=1&raza=swiss')
      assert.equal(primera.items.length, 1)
      const segunda = await api(p, raiz + '/animales?limit=1&raza=swiss&cursor=' + encodeURIComponent(primera.siguienteCursor))
      assert.equal(segunda.items.length, 1)
      assert.notEqual(primera.items[0].animalId, segunda.items[0].animalId)
      assert.ok(await filtro(p, 'AYA-004'))
      await boton(p, 'Aplicar filtros')
      await hasta(() => p.evaluar("document.querySelectorAll('.animal-option').length === 1"), 'El resultado no refleja el filtro')
      await pulsar(p, '.animal-option', 'Inti')
      await buscarFicha(p, 'Inti')
      await esperarElemento(p, '.ficha-resumen strong', '404')
      assert.equal(await p.evaluar("document.querySelector('.animals-layout').hidden"), true)
      await boton(p, 'Volver al listado')
      await esperarElemento(p, '.animal-option', 'Inti')
      assert.equal(await p.evaluar("document.querySelector('.ficha-filtros input[type=search]').value"), 'AYA-004')
      assert.equal(await p.evaluar("document.querySelectorAll('.animal-option').length"), 1)
      await pulsar(p, '.animal-option', 'Inti')
      await buscarFicha(p, 'Inti')
    })

    await procedimiento('Edición, conflicto con otra sesión y persistencia', async () => {
      const q = await navegador.pagina()
      try {
        await preparar(q)
        await iniciar(q, enlace)
        await buscarFicha(q, 'Inti')
        await boton(p, 'Editar ficha')
        await boton(q, 'Editar ficha')
        assert.ok(await campo(q, '.ficha-editor input', 'Inti de Ayacucho'))
        await boton(q, 'Guardar cambios')
        await buscarFicha(q, 'Inti de Ayacucho')
        assert.ok(await campo(p, '.ficha-editor input', 'Borrador conservado'))
        await boton(p, 'Guardar cambios')
        await esperarElemento(p, '.ficha-editor [role=alert]', 'Otra sesión cambió la ficha.')
        assert.equal(await p.evaluar("document.querySelector('.ficha-editor input').value"), 'Borrador conservado')
        await boton(p, 'Consultar versión actual', '.ficha-dialogo')
        await esperarElemento(p, '.ficha-conflicto', 'Inti de Ayacucho')
        assert.equal(await p.evaluar("document.querySelector('.ficha-editor input').value"), 'Borrador conservado')
        await captura(p, '03-edicion-conflicto')
        await boton(p, 'Cerrar', '.ficha-dialogo')
        await p.cdp('Page.reload', {})
        await buscarFicha(p, 'Inti de Ayacucho')
      } finally { await q.cerrar() }
    })

    await procedimiento('Galería privada, principal, ampliación y retiro', async () => {
      await pestana(p, 'Fotografías')
      await subir(p, 'ganado-andino.png')
      await esperarElemento(p, '.ficha-fotos li', 'Principal')
      await subir(p, 'vaca-y-cria.png')
      await boton(p, 'Hacer principal', '.ficha-fotos')
      await esperarElemento(p, '.ficha-galeria [role=status]', 'Fotografía principal actualizada.')
      await captura(p, '04-galeria-privada')
      await pulsar(p, 'button[aria-label="Ampliar fotografía 1"]')
      await esperarElemento(p, '.ficha-dialogo img')
      await captura(p, '05-galeria-ampliada')
      await p.cdp('Input.dispatchKeyEvent', { type:'keyDown', key:'Escape', code:'Escape', windowsVirtualKeyCode:27 })
      await hasta(() => p.evaluar("document.activeElement.getAttribute('aria-label') === 'Ampliar fotografía 1'"),
        'El cierre no devolvió el foco a la miniatura')
      await pulsar(p, 'button[aria-label="Eliminar fotografía 1"]')
      await boton(p, 'Confirmar eliminación', '.ficha-dialogo')
      await hasta(() => p.evaluar("document.querySelectorAll('.ficha-fotos li').length === 1"), 'La galería no refleja el retiro')
      await subir(p, 'ganado-atardecer.png')
      await boton(p, 'Volver al listado')
      await esperarElemento(p, '.animal-option [data-foto=lista] img')
      await captura(p, '01-listado-escritorio')
      await pulsar(p, '.animal-option', 'Inti de Ayacucho')
      await buscarFicha(p, 'Inti de Ayacucho')
    })

    await procedimiento('Etiqueta QR y rechazo desde una cuenta ajena', async () => {
      await boton(p, 'Etiqueta QR')
      await esperarElemento(p, '.ficha-etiqueta img')
      await esperarElemento(p, 'a[download="ganadoconecta-qr.png"]', 'Descargar QR')
      const bytes = await p.evaluar("fetch(document.querySelector('a[download]').href).then(r=>r.blob()).then(b=>b.size)")
      assert.ok(bytes > 100)
      const descargas = resolve('.cache/etapa4-local/descargas-qr', randomUUID())
      await mkdir(descargas, { recursive: true })
      await p.cdp('Page.setDownloadBehavior', { behavior:'allow', downloadPath:descargas })
      await pulsar(p, 'a[download="ganadoconecta-qr.png"]', 'Descargar QR')
      await hasta(async () => {
        try {
          const png = await readFile(join(descargas, 'ganadoconecta-qr.png'))
          return png.length === bytes && png.subarray(1,4).toString() === 'PNG'
        } catch (e) {
          if (e.code === 'ENOENT') return false
          throw e
        }
      }, 'La descarga real del QR no produjo el PNG esperado')
      assert.ok(await campo(p, '.ficha-dialogo select', 'AYA-004'))
      await esperarElemento(p, '.ficha-etiqueta figcaption', 'AYA-004')
      await p.cdp('Emulation.setEmulatedMedia', { media: 'print' })
      try {
        assert.equal(await p.evaluar("getComputedStyle(document.querySelector('.ficha-etiqueta img')).visibility"), 'visible')
        assert.equal(await p.evaluar("getComputedStyle(document.querySelector('#producer-title')).visibility"), 'hidden')
        const pdf = await p.cdp('Page.printToPDF', { printBackground: false })
        assert.equal(Buffer.from(pdf.data, 'base64').subarray(0,5).toString(), '%PDF-')
      } finally { await p.cdp('Emulation.setEmulatedMedia', { media: '' }) }
      await captura(p, '06-etiqueta-qr')
      await boton(p, 'Cerrar', '.ficha-dialogo')
      if (soloVisual) return
      const ajeno = await navegador.pagina()
      try {
        await preparar(ajeno)
        const tercero = 'etapa4-ajena-' + randomBytes(5).toString('hex') + '@example.invalid'
        await registrar(ajeno, tercero)
        await iniciar(ajeno, enlace, tercero)
        await esperarElemento(ajeno, '[role=status]', 'No se encontró la ficha solicitada.')
        assert.ok(!await ajeno.evaluar("Boolean(document.querySelector('.animal-detail-heading h4'))"))
        await api(ajeno, '/api/v1/animales/localizacion/' + inti, 'GET', undefined, 404)
        await api(ajeno, '/api/v1/animales/localizacion/' + randomUUID(), 'GET', undefined, 404)
      } finally { await ajeno.cerrar() }
    })

    if (!soloVisual) await procedimiento('Administrador sin membresía: QR, parentesco, fotografías, historiales y edición', async () => {
      const admin = await navegador.pagina()
      try {
        await preparar(admin)
        const email = 'etapa4-admin-' + randomBytes(5).toString('hex') + '@example.invalid'
        await registrar(admin, email)
        const sql = "INSERT INTO identidad.permiso_administracion(usuario_id, habilitado) " +
          "SELECT id, true FROM identidad.usuario WHERE email_normalizado='" + email +
          "' AND current_database()='ganadoconecta_e2e_etapa4' " +
          "AND NOT EXISTS (SELECT 1 FROM identidad.membresia m WHERE m.usuario_id=usuario.id)"
        const permiso = spawnSync('docker', ['exec','gc-etapa4-pg','psql','-X','-v','ON_ERROR_STOP=1',
          '-U','etapa4','-d','ganadoconecta_e2e_etapa4','-c',sql], { encoding:'utf8', windowsHide:true })
        assert.ok(permiso.status === 0 && permiso.stdout.includes('INSERT 0 1'), 'No se pudo preparar el administrador sintético sin membresía')
        await iniciar(admin, enlace, email)
        await esperarElemento(admin, '[role=status]', 'No se encontró la ficha solicitada.')
        const autorizacion = await api(admin, '/api/v1/administracion/acceso')
        assert.equal(Object.values(autorizacion).includes(true), true)
        await api(admin, '/api/v1/animales/localizacion/' + inti, 'GET', undefined, 404)
        await api(admin, '/api/v1/animales/localizacion/' + animales[1].animalId, 'GET', undefined, 404)
        await api(admin, ficha + '/qr', 'GET', undefined, 404)
        const fotos = await api(p, ficha + '/fotos')
        assert.ok(fotos.length > 0)
        for (const extension of ['', '/resumen', '/fotos', '/fotos/' + fotos[0].id, '/vacunaciones',
          '/pesos', '/genealogia', '/partos', '/eventos-reproductivos']) {
          await api(admin, ficha + extension, 'GET', undefined, 403)
        }
        const antes = await api(p, ficha)
        await api(admin, ficha, 'PUT', { version: antes.version, nombre: 'Cambio que debe rechazarse' }, 403)
        const despues = await api(p, ficha)
        assert.equal(despues.nombre, antes.nombre)
        assert.equal(despues.version, antes.version)
      } finally { await admin.cerrar() }
    })

    await procedimiento('Historiales, gráfico y navegación genealógica', async () => {
      await pestana(p, 'Resumen')
      await esperarElemento(p, '.ficha-resumen', 'Sanidad reciente')
      await captura(p, '02-resumen')
      await pestana(p, 'Sanidad')
      await esperarElemento(p, 'li, td, strong', 'Registro sintético para revisión')
      await captura(p, '07-historial-sanitario')
      await pestana(p, 'Reproducción')
      await esperarElemento(p, 'li, td, strong, p', 'Parto sintético para revisión')
      await captura(p, '08-historial-reproductivo')
      await pestana(p, 'Pesajes')
      await esperarElemento(p, '.grafico-peso svg')
      assert.equal(await p.evaluar("document.querySelectorAll('.grafico-peso circle').length"), 3)
      await captura(p, '09-pesajes')
      await pestana(p, 'Genealogía')
      await esperarElemento(p, '.ficha-arbol a', 'Sumaq')
      await p.evaluar("document.querySelector('.gc-arbol-marco').scrollIntoView({ block:'center' })")
      await captura(p, '10-arbol-familiar')
      await pulsar(p, '.ficha-arbol a', 'Killa')
      await buscarFicha(p, 'Killa')
      await p.cdp('Page.getNavigationHistory').then(h => p.cdp('Page.navigateToHistoryEntry', { entryId: h.entries[h.currentIndex - 1].id }))
      await buscarFicha(p, 'Inti de Ayacucho')
    })

    await procedimiento('Catálogo público separado y ficha sin conexión', async () => {
      const publico = await navegador.pagina()
      try {
        await preparar(publico)
        await publico.abrir(origen + '/#catalogo')
        await esperarElemento(publico, 'h1,h2', 'Catálogo')
        const catalogo = await api(publico, '/api/v1/catalogo')
        assert.ok(!JSON.stringify(catalogo).includes(inti), 'Se expuso una identidad de ficha privada')
        const estado = await publico.evaluar("fetch(" + literal(ficha + '/fotos') +
          ", { cache:'no-store' }).then(r => r.status)")
        assert.equal(estado, 401)
      } finally { await publico.cerrar() }
      await p.cdp('Network.enable')
      await p.cdp('Network.emulateNetworkConditions', {
        offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0,
      })
      try {
        await esperarElemento(p, '.animal-detail-heading small', 'requieren conexión')
        assert.equal(await p.evaluar("Array.from(document.querySelectorAll('.animal-detail-heading button')).some(b=>b.textContent==='Editar ficha')"), false)
      } finally {
        await p.cdp('Network.emulateNetworkConditions', {
          offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
        })
      }
    })

    await procedimiento('Responsive de 320 a 1920 px y foco en pestañas', async () => {
      for (const ancho of [320, 390, 768, 1024, 1440, 1920]) {
        await p.cdp('Emulation.setDeviceMetricsOverride', { width: ancho, height: 980, deviceScaleFactor: 1,
          mobile: ancho < 768, screenWidth: ancho, screenHeight: 980 })
        await hasta(() => base(p), 'Desbordamiento horizontal a ' + ancho + ' px')
        if ([320, 390, 768].includes(ancho)) {
          await esperarElemento(p, '.animal-detail-heading [data-foto=lista] img')
          await captura(p, '11-ficha-' + ancho)
        }
      }
      await p.evaluar("document.querySelector('.animal-tabs [aria-selected=true]').focus()")
      await p.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 })
      assert.equal(await p.evaluar("document.activeElement.textContent.trim()"), 'Sanidad')
      assert.deepEqual(p.excepciones, [])
    })
  }
} finally {
  await writeFile(join(directorio, soloFotos ? 'resultado-fotos.json' : complementos ? 'resultado-complementos.json' : soloArbol ? (ajustesCierre ? 'resultado-ajustes-cierre.json' : 'resultado-arbol.json') : soloVisual ? 'resultado-visual.json' : 'resultado.json'), JSON.stringify({ aprobados: resultados, origen }, null, 2))
  navegador.cerrar()
}
