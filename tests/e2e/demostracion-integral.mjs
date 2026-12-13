import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const ensayoOci = process.env.GC_DEMO_BASE === 'ganadoconecta_etapa7_oci'
export const origen = ensayoOci ? 'https://127.0.0.1:18446' : 'https://127.0.0.1:15175'
const api = ensayoOci ? 'https://127.0.0.1' : 'http://127.0.0.1:18085'
export const local = ensayoOci ? '.cache/etapa7/restauracion-api' : '.cache/demostracion-integral'
export const evidencia = ensayoOci ? local : 'tests/e2e/evidencia/demostracion-integral'
const prefijo = '/api/v1'
const nombreGanaderia = 'Ganadería Demo GanadoConecta'
const nota = 'Registro sintético de demostración universitaria.'
export const correo = perfil => 'integral-' + perfil + '@example.invalid'
const fechaLima = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima',
  year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

function uuid(etiqueta) {
  const bytes = createHash('sha256').update('ganadoconecta-e2e-integral-v1:' + etiqueta).digest().subarray(0, 16)
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const h = bytes.toString('hex')
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-')
}

const ganaderiaId = uuid('ganaderia')
export const ganaderiaOffline = 'Ganadería Demo Offline'
const granja = '/ganaderias/' + ganaderiaId
const archivo = local + '/cuentas.json'
const perfiles = ['propietario', 'editor', 'lector', 'admin', 'moderador']

export async function cuentas() {
  return JSON.parse(await readFile(archivo, 'utf8'))
}

async function prepararCuentas() {
  await mkdir(local, { recursive: true })
  await writeFile(archivo, JSON.stringify({ fecha: fechaLima(),
    claves: Object.fromEntries(perfiles.map(rol => [rol, randomBytes(24).toString('base64url')])) }),
  { flag: 'wx', mode: 0o600 })
    .catch(error => { if (error.code !== 'EEXIST') throw error })
  return cuentas()
}

async function peticion(ruta, token, metodo = 'GET', cuerpo) {
  const headers = new Headers()
  if (ensayoOci) headers.set('Host', new URL(origen).host)
  if (token) headers.set('Authorization', 'Bearer ' + token)
  if (metodo !== 'GET') {
    const csrf = await fetch(api + prefijo + '/auth/csrf', {
      headers: ensayoOci ? { Host: new URL(origen).host } : undefined, signal: AbortSignal.timeout(8000),
    })
    assert.equal(csrf.status, 200)
    const cookie = csrf.headers.getSetCookie().find(c => c.startsWith('__Host-GC-CSRF='))
    assert.ok(cookie, 'Falta cookie CSRF en el backend aislado')
    headers.set('Cookie', cookie.split(';', 1)[0])
    headers.set('X-CSRF-TOKEN', (await csrf.json()).token)
    headers.set('Origin', origen)
    if (cuerpo !== undefined) headers.set('Content-Type', Buffer.isBuffer(cuerpo) ? 'image/png' : 'application/json')
  }
  const r = await fetch(api + prefijo + ruta, { method: metodo, headers, redirect: 'error',
    body: cuerpo === undefined || Buffer.isBuffer(cuerpo) ? cuerpo : JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(42000) })
  if (r.ok && r.headers.get('Content-Type')?.startsWith('image/')) {
    return { status: r.status, data: createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex') }
  }
  return { status: r.status, data: await r.json().catch(() => null) }
}

function exigir(r, ruta, estados) {
  if (!estados.includes(r.status)) {
    const codigo = r.data?.codigo ?? r.data?.code ?? ''
    const campos = Object.keys(r.data?.erroresPorCampo ?? {})
    throw new Error(ruta + ' → HTTP ' + r.status + ' ' + codigo + ' ' + campos.join(','))
  }
  return r.data
}

async function login(perfil, datos, crear) {
  const usuario = { correo: correo(perfil), contrasena: datos.claves[perfil] }
  let r = await peticion('/auth/login', null, 'POST', usuario)
  if (crear && r.status === 401) {
    exigir(await peticion('/auth/registro', null, 'POST', usuario), 'Registro ' + perfil, [201])
    r = await peticion('/auth/login', null, 'POST', usuario)
  }
  return exigir(r, 'Inicio ' + perfil, [200]).accessToken
}

const familias = [
  ['Holstein', 'negro y blanco', 'Lucero', 'Ébano', 'Estrellita', 'Nube', 'Aurora'],
  ['Brown Swiss', 'pardo grisáceo', 'Canela', 'Cedro', 'Avellana', 'Bruma', 'Siena'],
  ['Simmental', 'rojo y blanco', 'Granada', 'Cobre', 'Chispa', 'Miel', 'Peonía'],
  ['Angus', 'negro', 'Mora', 'Carbón', 'Azabache', 'Sombra', 'Noche'],
  ['Jersey', 'bayo claro', 'Dalia', 'Aliso', 'Perlita', 'Duna', 'Almendra'],
  ['Criollo andino', 'castaño moteado', 'Killa', 'Inti', 'Sumaq', 'Wayra', 'Puna'],
]

function calendario(ref, dias) {
  const d = new Date(ref + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

function inventario(ref) {
  return familias.flatMap(([raza, color, ...nombres], f) => nombres.map((nombre, i) => ({
    id: uuid('animal:' + nombre), nombre, raza, color,
    sexo: i === 1 || (i === 2 && f % 2) ? 'MACHO' : 'HEMBRA',
    categoria: ['VACA', 'TORO', f % 2 ? 'TERNERO' : 'TERNERA', 'VAQUILLA', 'VACA'][i],
    fechaNacimiento: calendario(ref, [-1740, -1660, -45 - f, -490, -1220][i] - (i === 2 ? 0 : f * 14)),
    arete: 'DEMO-' + String(f * 5 + i + 1).padStart(3, '0'),
    ...(i === 2 ? { madre: nombres[0], padre: nombres[1] } : {}),
  })))
}

const rutaAnimal = a => granja + '/animales/' + a.id
const evento = (clave, campo = 'eventId') => ({ [campo]: uuid(clave),
  operationId: uuid('op:' + clave), schemaVersion: 1 })

const registro = animal => ({ animalId: animal.id, operationId: uuid('alta:' + animal.nombre),
  tipo: 'CREAR_ANIMAL', schemaVersion: 2, baseVersion: 0, sexo: animal.sexo, nombre: animal.nombre,
  areteFrente: animal.arete, raza: animal.raza, categoria: animal.categoria,
  fechaNacimiento: animal.fechaNacimiento, nacimientoEstimado: false, observaciones: nota })

const imagenSintetica = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR7sAAAAASUVORK5CYII=', 'base64')

async function ampliarEnsayo(datos, token) {
  const granjaAdicional = '/ganaderias/' + uuid('ganaderia-restauracion')
  for (let i = 0; i < 70; i++) {
    const nombre = ['Ágata', 'agata', 'Ñusta', 'Nube', 'nube', 'Ébano', 'Peña'][i % 7] + ' ' + (i + 1)
    const animal = { id: uuid('ampliacion:' + i), nombre, sexo: 'HEMBRA', raza: 'Criollo andino',
      categoria: 'VACA', fechaNacimiento: calendario(datos.fecha, -1600), arete: 'ET7-' + (i + 1) }
    exigir(await peticion(granjaAdicional + '/animales', token, 'POST', registro(animal)), 'Alta sintética', [200, 201])
  }
  const primera = exigir(await peticion(granjaAdicional + '/animales?limit=40', token), 'Primera página', [200])
  const segunda = exigir(await peticion(granjaAdicional + '/animales?limit=40&cursor=' +
    encodeURIComponent(primera.siguienteCursor), token), 'Segunda página', [200])
  const ids = [...primera.items, ...segunda.items].map(animal => animal.animalId)
  assert.equal(ids.length, 70)
  assert.equal(new Set(ids).size, ids.length)
}

async function comprobarRestauracion(datos, tokens) {
  const [animal] = inventario(datos.fecha)
  const get = (ruta, token, estados = [200]) => peticion(ruta, token).then(r => exigir(r, ruta, estados))
  const post = (ruta, cuerpo, estados) => peticion(ruta, tokens.propietario, 'POST', cuerpo)
    .then(r => exigir(r, ruta, estados))
  const granjas = await get('/ganaderias', tokens.propietario)
  assert.equal(granjas.length, 3)
  for (const rol of ['propietario', 'editor', 'lector']) {
    assert.equal((await get(granja + '/acceso', tokens[rol])).rol, rol.toUpperCase())
  }
  const alta = registro(animal)
  const recibo = await post(granja + '/animales/recibo', alta, [200])
  const repetido = await post(granja + '/animales', alta, [200])
  assert.equal(repetido.operationId, recibo.operationId)
  assert.equal(repetido.animalId, animal.id)
  assert.equal(repetido.confirmadoEn, recibo.confirmadoEn)
  const ficha = rutaAnimal(animal)
  assert.equal((await get(ficha, tokens.lector)).nombre, animal.nombre)
  assert.equal((await get(ficha + '/pesos', tokens.lector)).mediciones.length, 6)
  const historial = await get(ficha + '/eventos-sanitarios', tokens.lector)
  assert.ok(historial.length > 0 || historial.items?.length > 0)
  const [foto] = await get(ficha + '/fotos', tokens.lector)
  const privada = await get(ficha + '/fotos/' + foto.id, tokens.lector)
  const catalogo = await get('/catalogo')
  const anuncio = catalogo.items.find(item => item.id === uuid('anuncio:Aurora'))
  assert.ok(anuncio)
  const detalle = await get('/catalogo/' + anuncio.id)
  assert.ok(detalle.anuncio.fotos.length > 0)
  const publica = await get('/catalogo/' + anuncio.id + '/fotos/' + detalle.anuncio.fotos[0])
  const reportes = await get(granja + '/reportes/resumen', tokens.lector)
  assert.equal(reportes.totalBovinos, inventario(datos.fecha).length)
  const resultados = { ganaderias: granjas.length, fotosSha256: { privada, publica },
    animales: reportes.totalBovinos, rolesVerificados: 3, reciboIdempotente: true,
    pesosVerificados: true, historialVerificado: true, catalogoVerificado: true }
  if (process.argv.includes('--consultar-restauracion')) {
    const previo = JSON.parse(await readFile(local + '/antes.json', 'utf8'))
    assert.deepEqual(resultados, previo)
    await writeFile(local + '/despues.json', JSON.stringify(resultados, null, 2) + '\n')
  } else {
    await writeFile(local + '/antes.json', JSON.stringify(resultados, null, 2) + '\n')
  }
}

async function sembrar(datos, tokens) {
  const a = inventario(datos.fecha)
  const fecha = dias => calendario(datos.fecha, dias)
  const get = async (ruta, token = tokens.propietario) => exigir(await peticion(ruta, token), ruta, [200])
  const post = async (ruta, body, token = tokens.propietario) =>
    exigir(await peticion(ruta, token, 'POST', body), ruta, [200, 201, 204])
  const ganaderias = await get('/ganaderias')
  if (!ganaderias.some(g => (g.id ?? g.ganaderiaId) === ganaderiaId)) {
    await post('/ganaderias', { id: ganaderiaId, nombre: nombreGanaderia })
  }
  if (!ganaderias.some(g => g.id === uuid('ganaderia-offline'))) {
    await post('/ganaderias', { id: uuid('ganaderia-offline'), nombre: ganaderiaOffline })
  }
  if (ensayoOci && !ganaderias.some(g => g.id === uuid('ganaderia-restauracion'))) {
    await post('/ganaderias', { id: uuid('ganaderia-restauracion'), nombre: 'Ganadería sintética de restauración' })
  }
  assert.equal(await get(granja + '/acceso').then(x => x.rol), 'PROPIETARIO')
  for (const rol of ['editor', 'lector']) {
    const acceso = await peticion(granja + '/acceso', tokens[rol])
    if (acceso.status === 403) {
      const invitacion = await post(granja + '/familia/invitaciones', { correo: correo(rol), rol: rol.toUpperCase() })
      await post('/invitaciones/aceptar', { codigo: invitacion.codigo }, tokens[rol])
    }
    assert.equal((await get(granja + '/acceso', tokens[rol])).rol, rol.toUpperCase())
  }
  assert.equal((await peticion(granja + '/animales', tokens.lector, 'POST', registro(a[0]))).status, 403)
  assert.equal((await peticion(granja + '/animales', tokens.moderador)).status, 403)
  for (const animal of a) {
    await post(granja + '/animales', registro(animal), animal === a[1] ? tokens.editor : tokens.propietario)
  }
  if (ensayoOci && !(await get(rutaAnimal(a[0]) + '/fotos')).length) {
    await post(rutaAnimal(a[0]) + '/fotos', imagenSintetica)
  }
  for (let f = 0; f < familias.length; f++) {
    const [madre, padre, cria, joven, vaca] = a.slice(f * 5, f * 5 + 5)
    const recurso = rutaAnimal(madre)
    await post(recurso + '/vacunaciones', { ...evento(madre.nombre + ':vacunacion'),
      nombreVacuna: 'Vacunación demostrativa', fechaAplicacion: fecha(-21 - f), observaciones: nota })
    for (const [i, tipo] of ['DESPARASITACION','BANO_ANTIPARASITARIO','TRATAMIENTO_SANITARIO','REVISION_VETERINARIA'].entries()) {
      await post(recurso + '/eventos-sanitarios', { ...evento(madre.nombre + ':' + tipo),
        tipo, fecha: fecha(-30 + i - f), descripcion: 'Antecedente demostrativo ' + (i + 1), observaciones: nota })
    }
    await post(recurso + '/eventos-reproductivos', { ...evento(madre.nombre + ':monta'),
      tipo: 'MONTA', fecha: fecha(-330 - f), reproductorAnimalId: padre.id, observaciones: nota })
    await post(recurso + '/eventos-reproductivos', { ...evento(madre.nombre + ':evaluacion'),
      tipo: 'EVALUACION_GESTACION', fecha: fecha(-270 - f), estadoGestacion: 'CONFIRMADA',
      fechaProbableParto: cria.fechaNacimiento, observaciones: nota })
    await post(rutaAnimal(vaca) + '/eventos-reproductivos', { ...evento(vaca.nombre + ':evaluacion'),
      tipo: 'EVALUACION_GESTACION', fecha: fecha(-14 - f), estadoGestacion: 'CONFIRMADA',
      fechaProbableParto: fecha(115 + f), observaciones: nota })
    await post(recurso + '/partos', { ...evento(madre.nombre + ':parto','partoId'),
      fecha: cria.fechaNacimiento, resultado: 'CON_CRIAS_REGISTRADAS', padreId: padre.id,
      criaIds: [cria.id], observaciones: nota })
    for (const [i, dias] of [-165,-135,-105,-75,-45,-15].entries()) {
      for (const [animal, base, aumento] of [[madre, 470 + f * 11, 5], [joven, 210 + f * 9, 7]]) {
        await post(rutaAnimal(animal) + '/pesos', { id: uuid(animal.nombre + ':peso:' + i),
          fecha: fecha(dias), kilos: base + i * aumento, observaciones: nota })
      }
    }
  }
  const agenda = granja + '/agenda-sanitaria'
  const actividades = [
    ['CAMPANA_VACUNACION', 0, 'Demo · Campaña de vacunación', a.slice(0, 3), true],
    ['CAMPANA_DESPARASITACION', 9, 'Demo · Campaña de desparasitación', a.slice(5, 8), false],
    ['CAMPANA_BANO', 17, 'Demo · Campaña de baño', a.slice(10, 13), false],
    ['REVISION_VETERINARIA', 0, 'Demo · Seguimiento de Lucero', [a[0]], false],
    ['TRATAMIENTO_SANITARIO', 4, 'Demo · Seguimiento próximo', [a[5]], false],
    ['REVISION_VETERINARIA', 0, 'Demo · Revisión para hoy', [a[10]], false],
    ['REVISION_VETERINARIA', 0, 'Demo · Actividad ordinaria completada', [a[1]], true],
  ]
  for (const [tipo, dias, descripcion, participantes, completar] of actividades) {
    const actividadId = uuid(descripcion)
    const existentes = await get(agenda)
    if (!existentes.some(x => (x.id ?? x.actividadId) === actividadId)) {
      await post(agenda, { actividadId, tipo, fechaPrevista: fecha(dias), descripcion,
        ...(participantes.length === 1 ? { animalId: participantes[0].id } : { participantes: participantes.map(x => x.id) }) })
    }
    if (completar) {
      await post(agenda + '/' + actividadId + '/completar',
        participantes.length === 1 ? undefined : { atendidos: [participantes[0].id],
          fechaAtencion: fecha(dias), nombreVacuna: 'Vacunación colectiva demostrativa' })
    }
  }
  const objetivo = [a[3], a[8], a[13], a[18], a[4], a[9], a[14], a[19]]
  const vendidos = objetivo.slice(0, 4)
  for (const [i, animal] of objetivo.entries()) {
    const recurso = rutaAnimal(animal) + '/anuncios'
    const id = uuid('anuncio:' + animal.nombre)
    let anuncio = (await get(recurso)).find(x => x.id === id)
    if (!anuncio) anuncio = await post(recurso, { id, titulo: 'Demo GanadoConecta · ' + animal.nombre,
      caracteristicas: animal.raza + '. Anuncio sintético sin finalidad comercial.',
      ubicacionGeneral: 'Sustentación sintética', precioPen: 1800 + i * 250,
      autorizaContacto: false, genealogiaAutorizada: false })
    if (ensayoOci && animal.nombre === 'Aurora' && !anuncio.fotos.length) {
      anuncio = await post(recurso + '/' + id + '/fotos?version=' + anuncio.version, imagenSintetica)
    }
    if (anuncio.estado === 'BORRADOR') {
      anuncio = await post(recurso + '/' + id + '/estado', { version: anuncio.version, accion: 'PUBLICAR' })
    }
    if (i === 7 && anuncio.estado === 'PUBLICADO') {
      await post(recurso + '/' + id + '/estado', { version: anuncio.version, accion: 'PAUSAR' })
    }
  }
  const filtroPublico = '/catalogo?ubicacion=' + encodeURIComponent('Sustentación sintética')
  await get(filtroPublico, null)
  await get(filtroPublico, null)
  for (const animal of vendidos) {
    await post(rutaAnimal(animal) + '/venta', { operationId: uuid('venta:' + animal.nombre) })
    assert.equal((await get(rutaAnimal(animal))).estado, 'VENDIDO')
    assert.equal((await get(rutaAnimal(animal) + '/anuncios'))[0].estado, 'CERRADO_VENTA')
    assert.equal((await get(rutaAnimal(animal) + '/pesos')).mediciones.length, 6)
  }
  const listado = await get(granja + '/animales?limit=50')
  assert.equal(listado.items.length, a.length)
  assert.equal((await get(granja + '/animales?limit=50', tokens.lector)).items.length, a.length)
  const publico = await get(filtroPublico, null)
  assert.equal(publico.items.length, 3)
  assert.equal((await get(filtroPublico + '&pagina=2', null)).items.length, 0)
  assert.ok(publico.items.every(x => !('animalId' in x || 'ganaderiaId' in x || 'observaciones' in x)))
  const genealogia = await get(rutaAnimal(a[2]) + '/genealogia')
  assert.equal(genealogia.ascendencia.filter(x => [a[0].id,a[1].id].includes(x.animalId)).length, 2)
  const rango = '?desde=' + fecha(-365) + '&hasta=' + fecha(0)
  const reportes = await get(granja + '/reportes' + rango + '&animalId=' + a[0].id)
  const alertas = await get(granja + '/alertas')
  assert.ok(alertas.avisos.length)
  assert.equal((await peticion('/administracion/estadisticas', tokens.propietario)).status, 403)
  assert.equal((await peticion('/administracion/estadisticas', tokens.admin)).status, 200)
  assert.equal((await peticion('/moderacion/reportes', tokens.moderador)).status, 200)
  assert.equal((await peticion('/moderacion/reportes', tokens.admin)).status, 403)
  await mkdir(evidencia, { recursive: true })
  await writeFile(evidencia + '/inventario.json', JSON.stringify(a.map(x => ({
    ...x, edadReferencia: datos.fecha, edadDias: Math.round((Date.parse(datos.fecha) - Date.parse(x.fechaNacimiento)) / 86400000),
    estado: vendidos.includes(x) ? 'VENDIDO' : 'ACTIVO',
    imagenAnuncio: objetivo.includes(x), imagenFicha: true,
    propuestaVisual: 'Ilustración generada por IA de ' + x.categoria.toLowerCase() + ' de raza ' + x.raza
      + ', pelaje ' + x.color + ', en paisaje andino, cuerpo completo, sin marcas ajenas.',
  })), null, 2) + '\n')
  console.log('Inventario, sanidad, reproducción, agenda, peso, ventas y permisos comprobados por API.')
  console.log('Animales:', a.length, '| Anuncios públicos:', publico.items.length,
    '| Reporte de Lucero:', Object.keys(reportes).join(','), '| Alertas:', Array.isArray(alertas) ? alertas.length : Object.keys(alertas).join(','))
}

async function ejecutar() {
  if (ensayoOci) {
    assert.ok(process.env.NODE_EXTRA_CA_CERTS, 'Indica el certificado del candidato en el cliente aislado')
  } else {
    assert.equal(process.env.GC_DEMO_BASE, 'ganadoconecta_e2e_integral', 'Confirma la base aislada asignada en el arranque de Flyway')
  }
  assert.equal((await (await fetch(api + '/api/health')).json()).status, 'UP')
  const restaurado = ensayoOci && process.argv.includes('--consultar-restauracion')
  const datos = await prepararCuentas()
  const tokens = {}
  for (const rol of perfiles) tokens[rol] = await login(rol, datos, !restaurado)
  if (process.argv.includes('--solo-cuentas')) return
  if (!restaurado) await sembrar(datos, tokens)
  if (ensayoOci && process.argv.includes('--ampliar')) await ampliarEnsayo(datos, tokens.propietario)
  if (ensayoOci) await comprobarRestauracion(datos, tokens)
}

if (process.argv[1]?.replaceAll('\\','/').endsWith('/demostracion-integral.mjs')) await ejecutar()
