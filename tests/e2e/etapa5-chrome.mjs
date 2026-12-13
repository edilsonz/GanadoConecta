import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { abrirChrome, campo, esperarElemento, hasta, literal, pulsar } from './chrome.mjs'

const origen = 'https://127.0.0.1:15193'
const certificado = process.env.GC_E2E_CERT
assert.ok(certificado, 'Configura GC_E2E_CERT con el certificado HTTPS local')
assert.equal(process.env.GC_E2E_ETAPA5_AISLADO, 'true', 'Ejecuta contra el entorno aislado de Etapa 5')
const soloSeguridad = process.env.GC_E2E_ETAPA5_SOLO_SEGURIDAD === 'true'
const salida = resolve('.cache/etapa5-local/galeria-refinamiento')
if (!soloSeguridad) await mkdir(salida, { recursive: true })
const navegador = await abrirChrome(process.env.GC_E2E_CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', certificado)
const sufijo = randomBytes(5).toString('hex')
const credencial = randomBytes(24).toString('base64url')
const propietario = 'etapa5-propietario-' + sufijo + '@example.invalid'
const familiar = 'etapa5-familiar-' + sufijo + '@example.invalid'
const administrador = 'etapa5-admin-' + sufijo + '@example.invalid'
const nombreGanaderia = 'Estancia sintética de Ayacucho · ' + sufijo.slice(0,4)
const g = randomUUID()
const animales = [randomUUID(), randomUUID(), randomUUID()]
const finca = '/api/v1/ganaderias/' + g
const agenda = finca + '/agenda-sanitaria'
const fechaLima = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', dateStyle: 'short' })
const hoy = fechaLima.format(new Date())
function mover(dias) {
  const d = new Date(hoy + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0,10)
}
const boton = (p, nombre, ambito) => pulsar(p, 'button', nombre, ambito)
const navega = async (p, nombre, movil = false) => {
  if (movil) {
    await hasta(() => p.evaluar("Array.from(document.querySelectorAll('button[aria-controls=menu-ganaderia]')).some(b=>b.offsetWidth)"), 'No apareció el menú móvil')
    await p.evaluar("document.querySelector('button[aria-controls=menu-ganaderia]').click()")
  }
  await boton(p, nombre, '.producer-sidebar')
}
const resultados = []
async function paso(nombre, comprobar, seguridad = false) {
  if (soloSeguridad && !seguridad) return
  await comprobar()
  resultados.push(nombre)
  console.log('OK ' + nombre)
}

async function captura(p, nombre, selector) {
  if (soloSeguridad) return
  if (selector) await p.evaluar('document.querySelector(' + literal(selector) + ')?.scrollIntoView({block:"start"})')
  else await p.evaluar('scrollTo(0,0)')
  assert.ok(await p.evaluar('document.documentElement.scrollWidth <= innerWidth'), 'Desborde en ' + nombre)
  await hasta(() => p.evaluar("document.fonts.status === 'loaded' && Array.from(document.images).filter(i=>i.offsetWidth).every(i=>i.complete && i.naturalWidth>0)"), 'Recursos sin renderizar')
  await p.evaluar("Promise.race([Promise.allSettled(document.getAnimations().filter(a => Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a => a.finished)), new Promise(resolve => setTimeout(resolve, 600))]).then(() => true)")
  await p.captura(join(salida,nombre + '.png'))
}

async function preparar(p) {
  await p.cdp('Page.addScriptToEvaluateOnNewDocument', { source: String.raw`
    (() => {
      const enviar = window.fetch.bind(window);
      let autorizacion;
      window.fetch = (ruta, opciones) => {
        const bearer = new Headers(opciones?.headers).get('Authorization');
        if (bearer && String(ruta).startsWith('/api/v1/')) autorizacion = bearer;
        const respuesta = enviar(ruta, opciones);
        if (String(ruta).includes('/reportes/exportaciones/')) {
          window.gcEtapa5UltimaDescarga = undefined;
          void respuesta.then(r => {window.gcEtapa5UltimaDescarga = r.status;},
            () => {window.gcEtapa5UltimaDescarga = 0;});
        }
        return respuesta;
      };
      window.gcAnuncioFoto = async ruta => {
        const canvas = document.createElement('canvas');
        canvas.width = 360; canvas.height = 240;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#166534'; ctx.fillRect(0,0,360,240);
        ctx.font='22px sans-serif'; ctx.fillStyle='white'; ctx.fillText('Imagen de ensayo', 22, 125);
        const cuerpo = await new Promise(resolve => canvas.toBlob(resolve,'image/png'));
        const csrf = await (await enviar('/api/v1/auth/csrf',{cache:'no-store'})).json();
        const respuesta = await enviar(ruta,{method:'POST',cache:'no-store',credentials:'same-origin',
          headers:{Authorization:autorizacion,'X-CSRF-TOKEN':csrf.token,'Content-Type':'image/png'},body:cuerpo});
        return { estado:respuesta.status, datos:respuesta.ok ? await respuesta.json() : null };
      };
      window.gcEtapa5 = async (ruta, metodo, datos, conSesion) => {
        if (!ruta.startsWith('/api/v1/') || ruta.startsWith('//')) throw Error('Ruta no admitida');
        const headers = new Headers();
        if (conSesion && autorizacion) headers.set('Authorization', autorizacion);
        if (metodo !== 'GET') {
          const csrf = await enviar('/api/v1/auth/csrf', {cache:'no-store',credentials:'same-origin'});
          headers.set('X-CSRF-TOKEN', (await csrf.json()).token);
          if (datos !== null) headers.set('Content-Type', 'application/json');
        }
        if (metodo === 'POST' && Array.isArray(datos) && ruta.endsWith('/cambio')) {
        return Promise.all(datos.map(cambio => enviar(ruta, {method:metodo, headers,
          cache:'no-store', credentials:'same-origin', body:JSON.stringify(cambio)}).then(r => r.status)));
      }
      const r = await enviar(ruta, {method:metodo, headers, cache:'no-store', credentials:'same-origin',
          body:datos===null?undefined:JSON.stringify(datos)});
        return { estado:r.status, cache:r.headers.get('Cache-Control'),
          datos:(r.headers.get('Content-Type') ?? '').includes('json') ? await r.json() : null };
      };
    })();
  ` })
}

async function api(p, ruta, { metodo = 'GET', datos = null, estado = 200, anonimo = false } = {}) {
  const expresion = 'window.gcEtapa5(...' + literal([ruta, metodo, datos, !anonimo]) + ')'
  let r = await p.evaluar(expresion)
  if (r.estado === 403 && estado !== 403 && r.datos?.codigo === 'CSRF_INVALIDO' && metodo !== 'GET') r = await p.evaluar(expresion)
  assert.equal(r.estado, estado, metodo + ' ' + ruta + ' ' + (r.datos?.codigo ?? ''))
  return r.datos
}
const post = (p,ruta,datos,estado = 201) => api(p,ruta,{metodo:'POST',datos,estado})

async function entrar(p, correo, registrar = false) {
  if (registrar) {
    await preparar(p)
    await p.abrir(origen + '/#crear-cuenta')
    await esperarElemento(p, '#registro-correo')
    await campo(p, '#registro-correo', correo)
    await campo(p, '#registro-contrasena', credencial)
    await campo(p, '#registro-confirmacion', credencial)
    await boton(p, 'Crear mi cuenta', '#crear-cuenta')
    await esperarElemento(p, '#register-title', 'Cuenta creada correctamente')
  } else await preparar(p)
  await p.abrir(origen + '/#iniciar-sesion')
  await esperarElemento(p, '#login-correo')
  await campo(p, '#login-correo', correo)
  await campo(p, '#login-contrasena', credencial)
  await boton(p, 'Iniciar sesión', '#iniciar-sesion')
  await esperarElemento(p, '#mis-ganaderias')
}

function permisosAdmin(id) {
  assert.match(id,/^[0-9a-f-]{36}$/)
  const sql = "INSERT INTO identidad.permiso_administracion(usuario_id,habilitado) SELECT id,true FROM identidad.usuario WHERE email_normalizado LIKE 'etapa5-admin-%@example.invalid' AND id='" + id + "';" +
    " INSERT INTO identidad.permiso_moderacion(usuario_id,habilitado) SELECT id,true FROM identidad.usuario WHERE email_normalizado LIKE 'etapa5-admin-%@example.invalid' AND id='" + id + "';"
  assert.equal(sqlAislado(sql).trim().split(/\r?\n/).filter(l=>l==='INSERT 0 1').length,2)
}

function sqlAislado(sql) {
  const ejecucion = spawnSync('docker',['exec','gc-etapa5-pg','psql','-v','ON_ERROR_STOP=1','-U','etapa5',
    '-d','ganadoconecta_e2e_etapa5','-c',sql],{encoding:'utf8',windowsHide:true})
  assert.equal(ejecucion.status,0,'Falló la preparación de datos sintéticos en PostgreSQL aislado')
  return ejecucion.stdout
}

async function descargar(p, botonDescarga, extension) {
  const dir = resolve('.cache/etapa5-local/descargas-' + sufijo)
  await mkdir(dir,{recursive:true})
  const {targetInfo} = await p.cdp('Target.getTargetInfo',{})
  await p.cdp('Browser.setDownloadBehavior',{behavior:'allow',browserContextId:targetInfo.browserContextId,downloadPath:dir})
  await p.evaluar('window.gcEtapa5UltimaDescarga = undefined')
  await boton(p,botonDescarga)
  const estado = await hasta(() => p.evaluar('window.gcEtapa5UltimaDescarga ?? false'),
    'La interfaz no completó la solicitud de ' + extension, 16000).catch(async error => {
    const control = await p.evaluar(`(() => {
      const boton = [...document.querySelectorAll('button')].find(b=>b.textContent===${literal(botonDescarga)});
      if (!boton || boton.disabled) return false;
      boton.click();
      return true;
    })()`)
    if (!control) throw error
    return hasta(() => p.evaluar('window.gcEtapa5UltimaDescarga ?? false'),
      'La interfaz no completó la solicitud de ' + extension)
  })
  assert.equal(estado,200,'La API rechazó la descarga de '+extension)
  const nombre = 'GanadoConecta-reporte-' + mover(-29) + '-' + hoy + '.' + extension
  const binario = await hasta(() => readFile(join(dir,nombre)).catch(() => null),'Chrome no guardó el archivo: ' + extension, 20000)
  assert.equal(binario.subarray(0,extension==='pdf'?5:2).toString(),extension==='pdf'?'%PDF-':'PK')
  return join(dir,nombre)
}

const p = await navegador.pagina()
const lector = await navegador.pagina()
const admin = await navegador.pagina()
const archivos = {}
try {
  await paso('Autenticación real y preparación de datos sintéticos', async () => {
    await entrar(p,propietario,true)
    await post(p,'/api/v1/ganaderias',{id:g,nombre:nombreGanaderia})
    for (const [i,id] of animales.entries()) {
      await post(p,finca+'/animales',{animalId:id, operationId:randomUUID(),tipo:'CREAR_ANIMAL',schemaVersion:2,baseVersion:0,
        nombre:['Killa','Inti','Chaska'][i], sexo:'HEMBRA',categoria:i===2?'TERNERA':'VACA',raza:'Criolla'})
    }
    for (const [i,d] of [-14,-7,-1].entries()) await post(p,finca+'/animales/'+animales[0]+'/pesos',
      {id:randomUUID(),kilos:390+i*10,fecha:mover(d)})
    await post(p,finca+'/animales/'+animales[0]+'/eventos-reproductivos',{operationId:randomUUID(),eventId:randomUUID(),
      schemaVersion:1,tipo:'EVALUACION_GESTACION',estadoGestacion:'CONFIRMADA',fecha:mover(-12)})
    await post(p,finca+'/animales/'+animales[0]+'/partos',{operationId:randomUUID(),partoId:randomUUID(),schemaVersion:1,
      resultado:'CON_CRIAS_REGISTRADAS',fecha:mover(-2),criaIds:[animales[2]]})
    for (const [i, sufijoAnuncio] of ['publicado','retirado'].entries()) {
      const ruta = finca + '/animales/' + animales[i] + '/anuncios'
      const borrador = await post(p,ruta,{id:randomUUID(),version:0,titulo:'Anuncio sintético ' + sufijoAnuncio + ' ' + sufijo,
        caracteristicas:'Bovino de ensayo',ubicacionGeneral:'Ayacucho',precioPen:1000,
        autorizaContacto:false,genealogiaAutorizada:false})
      const uri = ruta + '/' + borrador.id
      const foto = await p.evaluar('window.gcAnuncioFoto(' + literal(uri + '/fotos?version=' + borrador.version) + ')')
      assert.equal(foto.estado,201)
      const publicado = await post(p,uri+'/estado',{version:foto.datos.version,accion:'PUBLICAR'},200)
      if (i===1) await post(p,uri+'/estado',{version:publicado.version,accion:'RETIRAR'},200)
    }
    await p.cdp('Page.reload',{})
    await pulsar(p,'.farm-option',nombreGanaderia)
    await esperarElemento(p,'.hf-indicadores[aria-busy="false"]')
  }, true)

  const campana = randomUUID(), ordinaria = randomUUID()
  await paso('Calendario, preferencias y confirmación selectiva de campaña', async () => {
    const datosCampana = {actividadId:campana,tipo:'CAMPANA_VACUNACION',fechaPrevista:hoy,
      descripcion:'Campaña sintética de diciembre',participantes:animales.slice(0,2)}
    await post(p,agenda,datosCampana)
    await post(p,agenda,{actividadId:ordinaria,animalId:animales[0],tipo:'PRODUCTIVA',
      fechaPrevista:mover(2),descripcion:'Control programado de pesaje'})
    const actor = (await api(p,'/api/v1/auth/me')).usuarioId
    assert.match(actor,/^[a-f0-9-]{36}$/)
    sqlAislado("INSERT INTO sanidad.actividad_agenda(id,ganaderia_id,animal_id,tipo,fecha_prevista,descripcion,creado_por,creado_en) "+
      "SELECT '" + randomUUID() + "',id,'" + animales[1] + "','PRODUCTIVA','" + mover(-2) +
      "','Control sintético vencido',propietario_usuario_id,now()-interval '5 days' FROM identidad.ganaderia "+
      "WHERE id='" + g + "' AND propietario_usuario_id='" + actor + "';")
    await navega(p,'Calendario')
    await esperarElemento(p,'.agenda-item h4','Campaña sintética de diciembre')
    const selectorTipo = '.agenda-filtros label:last-child select'
    await p.evaluar(`(()=>{const c=document.querySelector(${literal(selectorTipo)});c.value='PRODUCTIVA';c.dispatchEvent(new Event('change',{bubbles:true}));})()`)
    await esperarElemento(p,'.agenda-item h4','Control programado de pesaje')
    assert.equal(await p.evaluar("document.querySelectorAll('.agenda-item').length"),2)
    await p.evaluar(`(()=>{const c=document.querySelector(${literal(selectorTipo)});c.value='';c.dispatchEvent(new Event('change',{bubbles:true}));})()`)
    await esperarElemento(p,'.agenda-item h4','Campaña sintética de diciembre')
    await boton(p,'Mes','.health-agenda')
    await esperarElemento(p,'[aria-label="Calendario mensual"]')
    await p.evaluar("Promise.allSettled(document.querySelector('.agenda-vistas').getAnimations({subtree: true}).map(a => a.finished)).then(() => true)")
    assert.ok(await p.evaluar(`(() => {
      const e = document.querySelector('.agenda-vistas [aria-pressed=true]');
      const lum = valor => {
        const rgb = valor.match(/\\d+(?:\\.\\d+)?/g).slice(0,3).map(Number).map(x=>x/255)
          .map(x=>x<=.04045 ? x/12.92 : ((x+.055)/1.055)**2.4);
        return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
      };
      const css=getComputedStyle(e), a=lum(css.color), b=lum(css.backgroundColor);
      return (Math.max(a,b)+.05)/(Math.min(a,b)+.05) >= 4.5;
    })()`))
    await captura(p,'01-calendario-mensual','.health-agenda')
    await boton(p,'Semana','.health-agenda')
    await esperarElemento(p,'[aria-label="Calendario semanal"] .agenda-tarea','Campaña sintética')
    await captura(p,'01b-calendario-semanal','.health-agenda')
    await boton(p,'Agenda','.health-agenda')
    await pulsar(p,'summary','Configurar recordatorios')
    await campo(p,'.agenda-reminders input[type=number]','5')
    await boton(p,'Guardar aviso')
    await esperarElemento(p,'.agenda-reminders [role=status]','Preferencia guardada para tu cuenta.')
    await pulsar(p,'summary','Próximas','[aria-label="Recordatorios internos"]')
    await pulsar(p,'summary','Vencidas','[aria-label="Recordatorios internos"]')
    await esperarElemento(p,'[aria-label="Recordatorios internos"] li','Control programado de pesaje')
    await esperarElemento(p,'[aria-label="Recordatorios internos"] li','Control sintético vencido')
    await esperarElemento(p,'[aria-label="Recordatorios internos"] li','Campaña sintética')
    assert.equal((await api(p,agenda+'/recordatorio')).dias,5)
    await captura(p,'02-recordatorios','.agenda-reminders')
    await boton(p,'Seleccionar atendidos','#actividad-'+campana)
    const selector = '#actividad-'+campana
    assert.equal(await p.evaluar(`(() => {
      const control = Array.from(document.querySelectorAll(${literal(selector+' form label')}))
        .find(label => label.textContent.trim() === 'Killa')?.querySelector('input[type=checkbox]');
      if (!control) return false;
      control.click();
      return control.checked;
    })()`), true)
    await campo(p,selector+' form input:not([type])','Control sintético')
    await boton(p,'Confirmar atenciones',selector)
    await esperarElemento(p,'[role=status]','Campaña realizada. Se registraron las atenciones confirmadas.')
    await post(p,agenda+'/'+campana+'/completar',
      {atendidos:[animales[0]],fechaAtencion:hoy,nombreVacuna:'Control sintético'},200)
    assert.equal((await api(p,finca+'/animales/'+animales[0]+'/eventos-sanitarios')).length,1)
    assert.equal((await api(p,finca+'/animales/'+animales[1]+'/eventos-sanitarios')).length,0)
    await boton(p,'Detalle',selector)
    await captura(p,'03-campana-confirmada',selector)
    await boton(p,'Editar actividad','#actividad-'+ordinaria)
    await campo(p,'#actividad-'+ordinaria+' textarea','Control de balanza')
    await boton(p,'Guardar cambios','#actividad-'+ordinaria)
    await esperarElemento(p,'#actividad-'+ordinaria+' h4','Control de balanza')
    const entrada = (await api(p,agenda)).find(a => a.actividadId === ordinaria)
    const cambios = ['Control de balanza mañana', 'Control de balanza posterior'].map(descripcion => ({
      version:entrada.version, fechaPrevista:entrada.fechaPrevista, descripcion,
    }))
    const estados = await p.evaluar('window.gcEtapa5(...' + literal([agenda+'/'+ordinaria+'/cambio','POST',cambios,true]) + ')')
    assert.deepEqual(estados.sort(),[200,409])
    const vigente = (await api(p,agenda)).find(a => a.actividadId === ordinaria)
    await post(p,agenda+'/'+ordinaria+'/cambio',{version:vigente.version,cancelar:true},200)
    await boton(p,'Mes','.health-agenda')
    await boton(p,'Agenda','.health-agenda')
    await esperarElemento(p, '#actividad-'+ordinaria+' .access-badge','Cancelada')
    assert.equal(await p.evaluar("Array.from(document.querySelectorAll('[aria-label=\"Recordatorios internos\"] li')).some(e=>e.textContent.includes('Control de balanza'))"),false)
  })

  await paso('Reportes, exportaciones e inventario autorizado',async () => {
    await navega(p,'Reportes')
    await esperarElemento(p,'.reporte-tarjeta h3','Reporte sanitario')
    assert.ok(await campo(p,'.reporte-filtros select',animales[0]))
    await boton(p,'Consultar reporte')
    await esperarElemento(p,'.reporte-grafico svg')
    const q = '?desde='+mover(-29)+'&hasta='+hoy+'&animalId='+animales[0]
    const resultados = await api(p,finca+'/reportes'+q)
    assert.equal(resultados.sanidad.total,1)
    assert.equal(resultados.reproduccion.confirmadas,1)
    assert.equal(resultados.reproduccion.partos,1)
    assert.equal(resultados.peso.total,3)
    assert.equal(resultados.inventario.total,1)
    await captura(p,'04-reportes','.reportes-panel')
    await captura(p,'05-pesajes','.reporte-tarjeta[data-modulo=produccion]')
    await campo(p,'.reporte-filtros input[type=date]',mover(-20))
    assert.equal(await p.evaluar("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Descargar PDF')?.disabled"),true)
    await campo(p,'.reporte-filtros input[type=date]',mover(-29))
    await boton(p,'Consultar reporte')
    await esperarElemento(p,'.reporte-grafico svg')
    archivos.pdf = await descargar(p,'Descargar PDF','pdf')
    archivos.excel = await descargar(p,'Descargar Excel','xlsx')
    await api(p,finca+'/reportes/exportaciones/pdf'+q,{anonimo:true,estado:401})
  })

  let idFamiliar
  await paso('Invitación, rol, descarga autorizada y revocación inmediata',async () => {
    await entrar(lector,familiar,true)
    const invitacion = await post(p,finca+'/familia/invitaciones',{correo:familiar,rol:'LECTOR'})
    await navega(p,'Acceso familiar')
    await boton(p,'Invitaciones','.familia-nav')
    await esperarElemento(p,'.family-entry p',familiar)
    await captura(p,'06-invitaciones','.farm-family-panel')
    await post(lector,'/api/v1/invitaciones/aceptar',{codigo:invitacion.codigo},200)
    idFamiliar = (await api(lector,'/api/v1/auth/me')).usuarioId
    assert.equal((await api(lector,agenda+'/recordatorio')).dias,0)
    await boton(p,'Integrantes','.familia-nav')
    await boton(p,'Actualizar integrantes')
    await esperarElemento(p,'.family-entry strong',familiar)
    await captura(p,'07-integrantes','.family-directory')
    const query = '?desde='+mover(-29)+'&hasta='+hoy
    await api(lector,finca+'/reportes/exportaciones/xlsx'+query)
    await api(lector,'/api/v1/administracion/usuarios',{estado:403})
    await api(lector,finca+'/familia',{estado:403})
    await api(p,finca+'/membresias/'+idFamiliar,{metodo:'DELETE',estado:204})
    await api(lector,finca+'/reportes/exportaciones/xlsx'+query,{estado:403})
  })

  await paso('Administración, revocación de sesión, reactivación y moderación',async () => {
    if (soloSeguridad) await entrar(lector,familiar,true)
    await entrar(admin,administrador,true)
    const idAdmin = (await api(admin,'/api/v1/auth/me')).usuarioId
    permisosAdmin(idAdmin)
    await admin.abrir(origen+'/#administracion')
    await admin.cdp('Page.reload',{})
    await esperarElemento(admin,'#titulo-administracion','Administración')
    await esperarElemento(admin,'.admin-stats dd')
    await captura(admin,'08a-resumen-administrativo','#administracion')
    await boton(admin,'Usuarios','.admin-nav')
    await campo(admin,'.administracion-filtros input',familiar)
    await boton(admin,'Buscar cuentas')
    await esperarElemento(admin,'.administracion-lista strong',familiar)
    const idFamiliar = (await api(lector,'/api/v1/auth/me')).usuarioId
    const acciones = '/api/v1/administracion/usuarios/' + idFamiliar + '/acciones'
    assert.equal((await post(admin, acciones, { accion: 'SUSPENDER', motivo: 'Prueba sintética de autorización' }, 403)).codigo,
      'PRUEBA_ADMIN_REQUERIDA')
    await captura(admin,'08-administracion','#administracion')
    await pulsar(admin,'summary','Gestionar cuenta')
    await elegirAccion(admin,'SUSPENDER')
    await boton(admin,'Revisar acción')
    await esperarElemento(admin,'dialog[open] h3','Suspender cuenta')
    assert.ok(await admin.evaluar("Boolean(document.activeElement.closest('dialog[open]'))"))
    await captura(admin,'09-suspension')
    await campo(admin,'dialog[open] input[name=contrasena]','incorrecta')
    await boton(admin,'Confirmar acción','dialog[open]')
    await esperarElemento(admin,'dialog[open] [role=alert]','La contraseña actual es incorrecta')
    assert.equal(await admin.evaluar("document.querySelector('dialog[open] input[name=contrasena]').value"),'')
    await campo(admin,'dialog[open] input[name=contrasena]',credencial)
    await boton(admin,'Confirmar acción','dialog[open]')
    await esperarElemento(admin,'.administracion-lista .access-badge','Inactiva')
    await api(lector,'/api/v1/auth/me',{estado:401})
    await pulsar(admin,'summary','Gestionar cuenta')
    await elegirAccion(admin,'REACTIVAR')
    await boton(admin,'Revisar acción')
    await esperarElemento(admin,'dialog[open] h3','Reactivar cuenta')
    await captura(admin,'09b-reactivacion')
    await campo(admin,'dialog[open] input[name=contrasena]',credencial)
    await boton(admin,'Confirmar acción','dialog[open]')
    await esperarElemento(admin,'.administracion-lista .access-badge','Activa')
    await api(lector,'/api/v1/auth/me',{estado:401})
    await boton(admin,'Auditoría','.admin-nav')
    await esperarElemento(admin,'.admin-acciones ol strong','Reactivar cuenta')
    await captura(admin,'10-auditoria','.admin-acciones ol')
    await api(admin,finca+'/reportes?desde='+mover(-29)+'&hasta='+hoy,{estado:403})
    await boton(admin,'Moderación','.admin-nav')
    await pulsar(admin,'summary','Moderación del catálogo')
    await esperarElemento(admin,'[aria-label="Anuncios por estado"]')
    const bandeja = await api(admin,'/api/v1/moderacion/anuncios')
    assert.equal(bandeja.reportesHabilitados,false)
    assert.ok(bandeja.anuncios.some(a => a.titulo.endsWith(sufijo) && a.estado==='PUBLICADO'))
    assert.ok(bandeja.anuncios.some(a => a.titulo.endsWith(sufijo) && a.estado==='RETIRADO'))
    await esperarElemento(admin,'.moderacion-anuncio','Anuncio sintético publicado')
    await esperarElemento(admin,'.moderacion-anuncio','Anuncio sintético retirado')
    await captura(admin,'11-moderacion','[aria-label="Anuncios por estado"]')
    const anuncio = bandeja.anuncios.find(a => a.titulo.endsWith(sufijo) && a.estado==='PUBLICADO')
    assert.match(anuncio.id,/^[a-f0-9-]{36}$/)
    assert.match(idFamiliar,/^[a-f0-9-]{36}$/)
    const reporte = randomUUID()
    // Se prepara un reporte anterior sintético sin activar la entrada pública.
    sqlAislado("INSERT INTO catalogo.reporte(id,anuncio_id,reportado_por,motivo,recibido_en) SELECT '" +
      reporte + "',id,'" + idFamiliar + "','Reporte sintético de seguridad',now() FROM catalogo.anuncio WHERE id='" +
      anuncio.id + "' AND ganaderia_id='" + g + "'")
    const revision = '/api/v1/moderacion/reportes/' + reporte + '/revision'
    await api(p,'/api/v1/moderacion/reportes',{estado:403})
    assert.equal((await post(admin,revision,{decision:'RETIRADO'},403)).codigo,'PRUEBA_ADMIN_REQUERIDA')
    sqlAislado("UPDATE identidad.permiso_administracion SET habilitado=false WHERE usuario_id='" + idAdmin + "'")
    await api(admin,'/api/v1/administracion/acceso',{estado:403})
    const prueba = await post(admin,revision+'/reautenticacion',{contrasenaActual:credencial},200)
    await post(admin,revision,{decision:'RETIRADO',...prueba},204)
    await api(admin,'/api/v1/catalogo/'+anuncio.id,{anonimo:true,estado:404})
    assert.equal((await post(admin,revision,{decision:'RETIRADO',...prueba},403)).codigo,'PRUEBA_ADMIN_REQUERIDA')
  }, true)

  await paso('Dashboard, responsive y navegación por teclado',async () => {
    await navega(p,'Inicio')
    await esperarElemento(p,'.hf-indicadores[aria-busy="false"]')
    await esperarElemento(p,'.hf-pesos svg[role=img]')
    await hasta(() => p.evaluar("!document.querySelector('.producer-home')?.textContent.includes('Consultando pesajes')"),'Pesajes pendientes en el tablero')
    await captura(p,'12-dashboard')
    for (const ancho of [320,360,390,768,1024,1440,1920]) {
      await p.cdp('Emulation.setDeviceMetricsOverride',{width:ancho,height:900,deviceScaleFactor:1,mobile:ancho<768})
      await navega(p,'Calendario',ancho<768)
      await boton(p,'Semana','.health-agenda')
      await esperarElemento(p,'[aria-label="Calendario semanal"]')
      await p.evaluar("document.querySelector('.agenda-dia').focus()")
      await p.cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9})
      await p.cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9})
      assert.ok(await p.evaluar("document.activeElement.matches('.agenda-dia')"))
      assert.ok(await p.evaluar('document.documentElement.scrollWidth <= innerWidth'))
      if (ancho === 360) await captura(p,'13-agenda-movil','.health-agenda')
      await navega(p,'Reportes',ancho<768)
      await esperarElemento(p,'.reporte-tarjeta h3','Reporte sanitario')
      assert.ok(await p.evaluar('document.documentElement.scrollWidth <= innerWidth'))
      if (ancho === 360) await captura(p,'14-reportes-movil','.reportes-panel')
      await navega(p,'Acceso familiar',ancho<768)
      await esperarElemento(p,'.familia-indicadores')
      assert.ok(await p.evaluar('document.documentElement.scrollWidth <= innerWidth'))
      if (ancho === 360) await captura(p,'15-familia-movil','.farm-family-panel')
      await admin.cdp('Emulation.setDeviceMetricsOverride',{width:ancho,height:900,deviceScaleFactor:1,mobile:ancho<768})
      await boton(admin,'Usuarios','.admin-nav')
      await esperarElemento(admin,'.administracion-lista')
      assert.ok(await admin.evaluar('document.documentElement.scrollWidth <= innerWidth'))
      if (ancho === 360) await captura(admin,'16-administracion-movil','#administracion')
    }
    assert.deepEqual([...p.excepciones,...admin.excepciones,...lector.excepciones],[])
  })
} finally {
  if (!soloSeguridad) await writeFile(join(salida,'resultados.json'),JSON.stringify({grupos:resultados, archivos},null,2))
  await lector.cerrar()
  await admin.cerrar()
  await p.cerrar()
  await navegador.cerrar()
}

async function elegirAccion(p,valor) {
  assert.ok(await campo(p,'details.admin-acciones[open] select',valor))
  await campo(p,'details.admin-acciones[open] textarea','Prueba de revisión con datos sintéticos')
}
