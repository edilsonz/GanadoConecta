import http from 'k6/http'
import { check, sleep } from 'k6'
import { SharedArray } from 'k6/data'
import exec from 'k6/execution'
import { base as baseLocal, catalogo, filtros } from './consultas-sinteticas.mjs'

const modo = __ENV.MODO || 'smoke'
if (!['smoke', 'smoke-oci', 'oci-catalogo', 'oci-privado', 'uno', 'diez', 'veinticinco', 'calentar', 'cien', 'quinientos', 'progresiva'].includes(modo)) {
  throw new Error('Modo no reconocido.')
}
const smokeOci = modo === 'smoke-oci'
const lecturaOci = modo === 'oci-catalogo' || modo === 'oci-privado'
const esOci = smokeOci || lecturaOci
const base = esOci ? 'https://127.0.0.1' : baseLocal
const cuentas = esOci ? [] : new SharedArray('sesiones sintéticas', () =>
  JSON.parse(open('../../.cache/rendimiento-sprint2/sesiones.json')))
const propietarioOci = modo === 'oci-privado' ? JSON.parse(open('/privado/cuentas.json')).claves.propietario : null
const vusOci = lecturaOci ? Number(__ENV.GC_VUS_OCI ?? 1) : 1
if (![1, 5, 10].includes(vusOci)) throw new Error('La lectura OCI admite 1, 5 o 10 VU')
const niveles = [10, 50, 100, 250, 500, 1000, 1500, 2000]
const ascenso = 5
const sostenido = 16
const etapa = ascenso + sostenido
const criterios = {
  http_req_failed: [{ threshold: 'rate<0.02', abortOnFail: true, delayAbortEval: '10s' }],
  checks: [{ threshold: 'rate>0.98', abortOnFail: true, delayAbortEval: '10s' }],
}
if (lecturaOci) {
  criterios['http_req_duration{fase:medida}'] = ['p(95)>=0']
  criterios['http_req_failed{fase:medida}'] = ['rate<0.02']
  criterios['http_reqs{fase:medida}'] = ['count>0']
}
const lecturasEtapa7 = __ENV.GC_ETAPA7_LECTURAS === 'true'
const lecturas = [
  ['dashboard', '/reportes/resumen'],
  ['ficha', '/animales/{animal}'],
  ['sanidad', '/animales/{animal}/eventos-sanitarios'],
  ['pesajes', '/animales/{animal}/pesos'],
  ['calendario', '/agenda-sanitaria'],
  ['reportes', '/reportes?desde=2025-01-01&hasta=2025-12-31'],
]
if (modo === 'cien') {
  criterios['http_req_duration{operacion:animales}'] = ['p(95)<=2000']
  criterios['http_req_duration{operacion:catalogo}'] = ['p(95)<=2000']
}
if (modo === 'quinientos') {
  criterios['http_req_duration{nivel:500}'] = [{ threshold: 'p(95)<4000', abortOnFail: true, delayAbortEval: '13s' }]
  criterios['http_req_failed{nivel:500}'] = [{ threshold: 'rate<0.02', abortOnFail: true, delayAbortEval: '13s' }]
  criterios['http_reqs{nivel:500}'] = ['count>=0']
}
if (modo === 'progresiva') {
  niveles.forEach((nivel, indice) => {
    const desde = `${indice * etapa + ascenso + 8}s`
    criterios[`http_req_duration{nivel:${nivel}}`] =
      [{ threshold: 'p(95)<4000', abortOnFail: true, delayAbortEval: desde }]
    criterios[`http_req_failed{nivel:${nivel}}`] =
      [{ threshold: 'rate<0.02', abortOnFail: true, delayAbortEval: desde }]
    criterios[`http_reqs{nivel:${nivel}}`] = ['count>=0']
    if (__ENV.GC_DIAGNOSTICO === 'true') {
      for (const fase of ['waiting', 'blocked', 'connecting', 'receiving']) {
        criterios[`http_req_${fase}{nivel:${nivel}}`] = ['p(95)>=0']
      }
    }
  })
}
const configuraciones = {
  smoke: { executor: 'constant-vus', vus: 2, duration: '5s' },
  'smoke-oci': { executor: 'constant-vus', vus: 1, duration: '15s' },
  'oci-catalogo': { executor: 'constant-vus', vus: vusOci, duration: '15s' },
  'oci-privado': { executor: 'constant-vus', vus: vusOci, duration: '15s' },
  uno: { executor: 'constant-vus', vus: 1, duration: '15s' },
  diez: { executor: 'constant-vus', vus: 10, duration: '15s' },
  veinticinco: { executor: 'constant-vus', vus: 25, duration: '15s' },
  calentar: { executor: 'constant-vus', vus: 20, duration: '15s' },
  cien: { executor: 'constant-vus', vus: 100, duration: '25s' },
  quinientos: { executor: 'ramping-vus', startVUs: 0, stages: [{ target: 500, duration: '5s' }, { target: 500, duration: '25s' }] },
  progresiva: {
    executor: 'ramping-vus', startVUs: 0, gracefulRampDown: '0s',
    stages: niveles.flatMap(target => [{ target, duration: `${ascenso}s` }, { target, duration: `${sostenido}s` }]),
  },
}
export const options = {
  scenarios: { consultas: { ...configuraciones[modo], gracefulStop: '2s' } },
  thresholds: criterios,
  summaryTrendStats: ['min', 'med', 'p(95)', 'p(99)', 'max'],
  discardResponseBodies: false,
  maxRedirects: 0,
}

export function setup() {
  const margen = modo === 'progresiva' ? 200000 : 45000
  if (!esOci && (!cuentas.length || cuentas.some(c => !c.accessToken || Date.parse(c.expiresAt) - Date.now() < margen))) {
    throw new Error('Renueva las sesiones sintéticas antes de medir.')
  }
  const respuesta = http.get(base + '/api/health', { timeout: '3s', tags: { fase: 'preparacion' } })
  if (respuesta.status !== 200 || respuesta.json().status !== 'UP') {
    throw new Error('El backend aislado no está disponible.')
  }
  if (smokeOci || modo === 'oci-catalogo') return
  if (modo === 'oci-privado') {
    const host = { Host: '127.0.0.1:18446' }
    const tags = { fase: 'preparacion' }
    const csrf = http.get(base + '/api/v1/auth/csrf', { headers: host, tags })
    const sesion = http.post(base + '/api/v1/auth/login', JSON.stringify({
      correo: 'integral-propietario@example.invalid', contrasena: propietarioOci,
    }), { headers: { ...host, Origin: 'https://127.0.0.1:18446', 'X-CSRF-TOKEN': csrf.json().token,
      'Content-Type': 'application/json' }, tags })
    if (sesion.status !== 200) throw new Error('No se obtuvo la sesión sintética OCI')
    const acceso = sesion.json().accessToken
    const headers = { ...host, Authorization: 'Bearer ' + acceso }
    const granjas = http.get(base + '/api/v1/ganaderias', { headers, tags })
    const rancho = granjas.json().find(g => g.nombre === 'Ganadería Demo GanadoConecta')
    if (!rancho) throw new Error('Falta la ganadería sintética OCI')
    const ruta = '/api/v1/ganaderias/' + rancho.id
    const lote = http.get(base + ruta + '/animales?limit=20', { headers, tags })
    if (lote.status !== 200 || lote.json().items.length !== 20) throw new Error('Falta el lote sintético OCI')
    return { acceso, ruta, animal: lote.json().items[0].animalId }
  }
  const cuenta = cuentas[0]
  const animales = http.get(base + `/api/v1/ganaderias/${cuenta.ganaderiaId}/animales?limit=20`, {
    headers: { Authorization: `Bearer ${cuenta.accessToken}` }, timeout: '3s',
  })
  if (animales.status !== 200 || animales.json().items.length !== 20) {
    throw new Error('La semilla de animales o la sesión sintética no es válida.')
  }
}

let cursor
let primerAnimal
let animalParaLecturas

export default function (sesionOci) {
  const turno = exec.vu.iterationInScenario
  if (lecturaOci) {
    const rutas = modo === 'oci-catalogo'
      ? [['catalogo', '/api/v1/catalogo?ubicacion=' + encodeURIComponent('Sustentación sintética')]]
      : [['listado', sesionOci.ruta + '/animales?limit=20'], ...lecturas.map(([nombre, ruta]) =>
        [nombre, sesionOci.ruta + ruta.replace('{animal}', sesionOci.animal)])]
    const [operacion, ruta] = rutas[(turno + exec.vu.idInTest - 1) % rutas.length]
    const headers = sesionOci?.acceso ? { Authorization: 'Bearer ' + sesionOci.acceso } : {}
    const tags = { name: operacion, operacion, fase: 'medida' }
    const r = http.get(base + ruta, { headers, timeout: '5s', tags })
    check(r, { 'lectura OCI válida': respuesta => respuesta.status === 200 &&
      (operacion === 'catalogo' ? respuesta.json().items.length === 3
        : String(respuesta.headers['Content-Type']).includes('application/json')) }, tags)
    sleep(1)
    return
  }
  if (smokeOci) {
    const destinos = [['catalogo', '/api/v1/catalogo'], ['manifest', '/manifest.webmanifest'], ['salud', '/api/health']]
    const [operacion, ruta] = destinos[turno % destinos.length]
    const tags = { name: operacion, operacion }
    const respuesta = http.get(base + ruta, { timeout: '3s', tags })
    check(respuesta, {
      'respuesta pública correcta': r => r.status === 200 && (
        operacion === 'catalogo' ? Array.isArray(r.json().items)
          : operacion === 'manifest' ? r.json().name === 'GanadoConecta'
            : r.json().status === 'UP'
      ),
    }, tags)
    sleep(1)
    return
  }
  const id = exec.vu.idInTest
  const cuenta = cuentas[(id - 1) % cuentas.length]
  if (lecturasEtapa7 && animalParaLecturas && turno % 3 === 2) {
    const [operacion, ruta] = lecturas[(id + Math.floor(turno / 3)) % lecturas.length]
    const url = '/api/v1/ganaderias/' + cuenta.ganaderiaId + ruta.replace('{animal}', animalParaLecturas)
    const tags = { name: operacion, operacion }
    const respuesta = http.get(base + url, {
      headers: { Authorization: 'Bearer ' + cuenta.accessToken },
      timeout: '5s', tags,
    })
    check(respuesta, { 'lectura privada válida': r => r.status === 200
      && String(r.headers['Content-Type']).includes('application/json') }, tags)
    sleep(0.85 + (id % 13) / 20)
    return
  }
  const esCatalogo = (id + turno) % 2 === 0
  const operacion = esCatalogo ? 'catalogo' : 'animales'
  const segundos = (Date.now() - exec.scenario.startTime) / 1000
  const tramo = niveles[Math.floor(segundos / etapa)]
  const nivel = modo === 'quinientos' && segundos >= ascenso ? '500'
    : modo === 'progresiva' && segundos % etapa >= ascenso && tramo ? String(tramo) : 'transicion'
  const tags = { name: operacion, operacion, nivel }
  const [filtro, categoria, ubicacion] = filtros[(id + Math.floor(turno / 2)) % filtros.length]
  const pagina = 1 + ((id + Math.floor(turno / 2)) % 3)
  const url = esCatalogo ? catalogo(pagina, filtro)
    : `/api/v1/ganaderias/${cuenta.ganaderiaId}/animales?limit=20${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`
  const r = http.get(base + url, {
    headers: esCatalogo ? {} : { Authorization: `Bearer ${cuenta.accessToken}` },
    timeout: '5s', tags,
  })
  let datos
  if (r.status === 200) {
    try { datos = r.json() } catch { /* Se cuenta como respuesta inválida. */ }
  }
  const items = datos?.items
  const valido = Array.isArray(items) && items.length === 20 && (esCatalogo
    ? datos.siguientePagina === pagina + 1 && new Set(items.map(a => a.id)).size === 20 && items.every(a => a.id
      && typeof a.titulo === 'string' && a.titulo.startsWith('Anuncio sintético ')
      && (!categoria || a.categoria === categoria)
      && (!ubicacion || a.ubicacionGeneral === ubicacion)
      && (!filtro.includes('minimo=') || (a.precioPen >= 1000 && a.precioPen <= 1600))
      && !('ganaderiaId' in a || 'animalId' in a || 'observaciones' in a || 'historial' in a))
    : new Set(items.map(a => a.animalId)).size === 20
      && items.every(a => a.ganaderiaId === cuenta.ganaderiaId)
      && (!cursor || items[0].animalId !== primerAnimal)
      && typeof datos.siguienteCursor === 'string')
  check(r, { 'HTTP 200': respuesta => respuesta.status === 200, 'respuesta íntegra': () => valido }, tags)
  if (!esCatalogo && valido) {
    animalParaLecturas = items[0].animalId
    primerAnimal = cursor ? undefined : items[0].animalId
    cursor = cursor ? undefined : datos.siguienteCursor
  }
  sleep(0.85 + (id % 13) / 20)
}

export function handleSummary(datos) {
  const salida = `k6 ${modo}: ${datos.metrics.iterations?.values.count ?? 0} iteraciones, ` +
    `${datos.metrics.vus_max?.values.max ?? 0} VU configurados\n`
  const archivo = __ENV.RESULTADO
  const evidencia = lecturaOci ? { metrics: datos.metrics, state: datos.state } : datos
  return archivo ? { stdout: salida, [archivo]: JSON.stringify(evidencia, null, 2) } : { stdout: salida }
}
