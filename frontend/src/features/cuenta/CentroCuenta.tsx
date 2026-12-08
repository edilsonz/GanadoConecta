import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Icono, type NombreIcono } from '../../shared/ui/Icono'
import { EstadoVisual } from '../../shared/ui/EstadoVisual'
import { CampoContrasena } from '../../shared/ui/CampoContrasena'
import { BotonGoogle } from './BotonGoogle'
import { cuentaApi, mensajeCuenta, type PerfilCuenta, type SesionPropia } from './cuentasApi'
import type { SesionActiva } from './sesionApi'

const fecha = new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Lima' })
type Seccion = 'Datos personales' | 'Seguridad' | 'Sesiones'

type Props = {
  sesion: SesionActiva; perfil: PerfilCuenta; actualizar: (perfil: PerfilCuenta) => void
  cerrar: () => void; google?: string | null
  claveInicialPorCorreo?: boolean
}

export function CentroCuenta({ sesion, perfil, actualizar, cerrar, google, claveInicialPorCorreo }: Props) {
  const [seccion, setSeccion] = useState<Seccion>('Datos personales')
  const [nombres, setNombres] = useState(perfil.nombres ?? '')
  const [apellidos, setApellidos] = useState(perfil.apellidos ?? '')
  const [telefono, setTelefono] = useState(perfil.telefono ?? '')
  const [actual, setActual] = useState('')
  const [nueva, setNueva] = useState('')
  const [repetida, setRepetida] = useState('')
  const [correoNuevo, setCorreoNuevo] = useState('')
  const [modo, setModo] = useState<'clave' | 'correo' | 'google' | null>(null)
  const [prueba, setPrueba] = useState('')
  const [usarGoogle, setUsarGoogle] = useState(false)
  const [sesiones, setSesiones] = useState<SesionPropia[] | null>(null)
  const [mensaje, setMensaje] = useState('')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const enCurso = useRef(false)
  const [confirmar, setConfirmar] = useState<SesionPropia | 'todas' | null>(null)
  const confirmacionRef = useRef<HTMLButtonElement>(null)
  const operacionRef = useRef<HTMLHeadingElement>(null)
  const token = sesion.accessToken
  const cambios = nombres !== (perfil.nombres ?? '') || apellidos !== (perfil.apellidos ?? '')
    || telefono !== (perfil.telefono ?? '')
  const verificacion = perfil.correoVerificado ? 'Correo verificado' : 'Correo sin verificar'

  useEffect(() => {
    if (confirmar) confirmacionRef.current?.focus()
  }, [confirmar])

  useEffect(() => {
    if (modo) operacionRef.current?.focus()
  }, [modo])

  function cambiar(seleccion: Seccion) {
    setSeccion(seleccion)
    abrirOperacion(null)
    setConfirmar(null)
    setMensaje('')
    setError('')
  }

  function abrirOperacion(operacion: typeof modo) {
    setModo(operacion)
    setCorreoNuevo('')
    setUsarGoogle(false)
    limpiarCredenciales()
    setMensaje('')
    setError('')
  }

  function limpiarCredenciales() {
    setActual('')
    setNueva('')
    setRepetida('')
    setPrueba('')
  }

  useEffect(() => {
    if (seccion !== 'Sesiones') return
    let vigente = true
    cuentaApi<SesionPropia[]>('/cuenta/sesiones', 'GET', undefined, token)
      .then(lista => { if (vigente) setSesiones(lista) })
      .catch(fallo => { if (vigente) setError(mensajeCuenta(fallo)) })
    return () => { vigente = false }
  }, [seccion, token])

  async function ejecutar(accion: () => Promise<void>, confirmacion: string) {
    if (enCurso.current) return
    enCurso.current = true
    setOcupado(true)
    setError('')
    setMensaje('')
    try {
      await accion()
      setMensaje(confirmacion)
    } catch (fallo) {
      setError(mensajeCuenta(fallo))
    } finally {
      enCurso.current = false
      setOcupado(false)
    }
  }

  function guardarPerfil(e: FormEvent) {
    e.preventDefault()
    if ([nombres, apellidos].some(valor => [...valor.trim().normalize('NFC')].length > 80 || /[\u0000-\u001f\u007f-\u009f]/.test(valor))) {
      setError('Revisa los nombres y apellidos. Usa hasta 80 caracteres por campo.')
      return
    }
    const numero = telefono.trim()
    if (numero && (!/^\+?[0-9][0-9 ()-]{4,22}$/.test(numero) || numero.replace(/\D/g, '').length < 7)) {
      setError('Ingresa un teléfono con al menos siete dígitos o deja el campo vacío.')
      return
    }
    if (!cambios) return
    void ejecutar(async () => {
      const guardado = await cuentaApi<PerfilCuenta>('/cuenta/perfil', 'PUT', { nombres, apellidos, telefono }, token)
      actualizar(guardado)
      restaurarCampos(guardado)
    }, 'Guardamos tus datos personales.')
  }

  function restaurarCampos(datos: PerfilCuenta) {
    setNombres(datos.nombres ?? '')
    setApellidos(datos.apellidos ?? '')
    setTelefono(datos.telefono ?? '')
  }

  function revocar() {
    if (!confirmar) return
    const todas = confirmar === 'todas'
    const ruta = todas ? '/cuenta/sesiones' : '/cuenta/sesiones/' + confirmar.id
    void ejecutar(async () => {
      await cuentaApi(ruta, 'DELETE', undefined, token)
      setConfirmar(null)
      if (todas || confirmar.actual) cerrar()
      else setSesiones(lista => lista?.filter(sesion => sesion.id !== confirmar.id) ?? null)
    }, 'Sesión revocada.')
  }

  function guardarSeguridad(e: FormEvent) {
    e.preventDefault()
    if (modo === 'clave') {
      if (nueva !== repetida || [...nueva].length < 15 || [...nueva].length > 128) {
        setError('Escribe una contraseña nueva de 15 a 128 caracteres y repítela.')
        return
      }
      const ruta = perfil.contrasenaLocal ? '/cuenta/contrasena/cambio' : '/cuenta/contrasena/establecer'
      const datos = perfil.contrasenaLocal ? { contrasenaActual: actual, nuevaContrasena: nueva }
        : { token: prueba, nuevaContrasena: nueva }
      void ejecutar(async () => {
        await cuentaApi(ruta, 'POST', datos, token)
        limpiarCredenciales()
        cerrar()
      }, 'Contraseña actualizada. Entra de nuevo.')
    } else if (modo === 'correo') {
      void ejecutar(async () => {
        await cuentaApi('/cuenta/correo/cambio', 'POST',
          { nuevoCorreo: correoNuevo, ...(perfil.contrasenaLocal ? { contrasenaActual: actual } : { prueba }) }, token)
        setCorreoNuevo('')
        limpiarCredenciales()
      }, 'Confirma el cambio en ambas direcciones. Tu correo anterior sigue vigente.')
    } else if (perfil.googleVinculado && perfil.contrasenaLocal) {
      void ejecutar(async () => {
        await cuentaApi('/cuenta/google', 'DELETE', { contrasenaActual: actual }, token)
        limpiarCredenciales()
        cerrar()
      }, 'Desvinculaste Google. Entra de nuevo con tu contraseña.')
    }
  }

  const iniciales = [perfil.nombres, perfil.apellidos].flatMap(x => x ? [[...x][0]] : []).join('').toUpperCase()
      || perfil.correo.slice(0, 1).toUpperCase()
  const puedeAutorizarClavePorCorreo = Boolean(claveInicialPorCorreo) && !perfil.contrasenaLocal
    && perfil.googleVinculado && perfil.correoVerificado
  const autorizarPorCorreo = modo === 'clave' && puedeAutorizarClavePorCorreo
  const reautenticar = (modo === 'correo' || modo === 'clave' && (!autorizarPorCorreo || usarGoogle)) && !perfil.contrasenaLocal
    && perfil.googleVinculado ? google : null
  const tituloClave = perfil.contrasenaLocal ? 'Cambiar contraseña' : 'Configurar contraseña'
  const puedeGestionarGoogle = perfil.correoVerificado && perfil.contrasenaLocal && (google || perfil.googleVinculado)
  const tabs = { 'Datos personales': 'cuenta', Seguridad: 'escudo', Sesiones: 'sesion' } as const

  return <section className="centro-cuenta" aria-label="Gestión de cuenta" aria-busy={ocupado}>
    <header className="centro-identidad">
      <span className="centro-avatar" aria-hidden="true">{iniciales}</span>
      <div><h1>Mi cuenta</h1>
        <strong>{[perfil.nombres, perfil.apellidos].filter(Boolean).join(' ') || 'Perfil de GanadoConecta'}</strong>
        <p>{perfil.correo}</p>
        <span className="centro-verificacion"><Icono nombre={perfil.correoVerificado ? 'listo' : 'correo'}/>{verificacion}</span>
      </div>
    </header>
    <nav aria-label="Secciones de mi cuenta" className="centro-nav">
      {(Object.keys(tabs) as Seccion[]).map(item =>
        <button type="button" key={item} aria-current={seccion === item ? 'page' : undefined}
          className="button" aria-controls="centro-contenido" onClick={() => cambiar(item)}>
          <Icono nombre={tabs[item]}/>{item}
        </button>)}
    </nav>

    <div id="centro-contenido" className="centro-contenido">
      {mensaje && <EstadoVisual tipo="exito">{mensaje}</EstadoVisual>}
      {error && <EstadoVisual tipo="error">{error}</EstadoVisual>}
      {seccion === 'Datos personales' && <form className="centro-formulario centro-superficie" onSubmit={guardarPerfil}>
        <div><h2>Datos personales</h2><p>Actualiza el nombre y el teléfono de tu perfil.</p></div>
        <div className="centro-campos">
          <label className="form-field">Nombres<input autoComplete="given-name" value={nombres} maxLength={160}
            onChange={e => setNombres(e.target.value)}/></label>
          <label className="form-field">Apellidos<input autoComplete="family-name" value={apellidos} maxLength={160}
            onChange={e => setApellidos(e.target.value)}/></label>
          <label className="form-field">Teléfono <span className="field-help">Opcional</span>
            <input type="tel" autoComplete="tel" value={telefono} maxLength={24} onChange={e => setTelefono(e.target.value)}/>
          </label>
          <div className="centro-dato"><strong>Correo electrónico</strong><span>{perfil.correo}</span>
            <button className="centro-enlace" type="button" onClick={() => cambiar('Seguridad')}>Gestionar correo en Seguridad</button>
          </div>
        </div>
        <div className="cuenta-acciones">
          <button className="button button-primary" type="submit" disabled={ocupado || !cambios}>
            {ocupado ? 'Guardando…' : 'Guardar perfil'}
          </button>
          {cambios && <button className="button button-outline" type="button" disabled={ocupado} onClick={() => {
            restaurarCampos(perfil)
            setError('')
            setMensaje('')
          }}>Descartar cambios</button>}
        </div>
      </form>}

      {seccion === 'Seguridad' && <div className="centro-formulario">
        <div className="centro-titulo"><h2>Seguridad</h2><p>Gestiona cómo accedes a tu cuenta y qué sesiones siguen abiertas.</p></div>
        <div className="centro-seguridad">
          <TarjetaSeguridad icono="candado" tono="coral" titulo="Contraseña"
            estado={perfil.contrasenaLocal ? 'Configurada' : 'Sin contraseña local'}
            descripcion="Al actualizarla se cierran todas tus sesiones."
            accion={perfil.contrasenaLocal || puedeAutorizarClavePorCorreo || perfil.googleVinculado && google
              ? tituloClave : undefined} alPulsar={() => abrirOperacion('clave')}/>
          <TarjetaSeguridad icono="correo" tono={perfil.correoVerificado ? 'azul' : 'ambar'} titulo="Correo electrónico"
            estado={verificacion} descripcion={perfil.correo}
            accion={perfil.correoVerificado ? 'Cambiar correo' : 'Verificar correo'} alPulsar={() => abrirOperacion('correo')}/>
          <TarjetaSeguridad icono="enlace" tono="violeta" titulo="Acceso con Google"
            estado={perfil.googleVinculado ? 'Vinculado' : google ? 'Disponible para vincular' : 'No disponible en este entorno'}
            descripcion={perfil.googleVinculado || google ? 'Gestiona el vínculo con tu cuenta de Google.'
              : 'Puedes entrar con tu correo y contraseña.'}
            accion={puedeGestionarGoogle ? 'Gestionar Google' : undefined} alPulsar={() => abrirOperacion('google')}/>
          <TarjetaSeguridad icono="sesion" tono="verde" titulo="Gestión de sesiones"
            estado="Consulta y revocación" descripcion="Revisa tus accesos abiertos y ciérralos cuando lo necesites."
            accion="Ver mis sesiones" alPulsar={() => cambiar('Sesiones')}/>
        </div>

        {modo && <form className="centro-formulario centro-superficie" onSubmit={guardarSeguridad}>
          <div><h3 ref={operacionRef} tabIndex={-1}>{modo === 'clave' ? tituloClave : modo === 'google' ? 'Acceso con Google' : 'Gestionar correo'}</h3>
            {modo === 'clave' && <p>Al guardar se cerrarán todas las sesiones. Ingresa nuevamente con tu contraseña nueva.</p>}
            {modo === 'correo' && <p>Dirección actual · <strong>{perfil.correo}</strong>. {verificacion}.</p>}
          </div>
          {modo === 'correo' && !perfil.correoVerificado ? <>
            {perfil.transicionHasta && <p>Verifica el correo antes del {fecha.format(new Date(perfil.transicionHasta))}.</p>}
            <p>Verifica la dirección actual para poder cambiarla.</p>
            <button type="button" className="button button-primary" disabled={ocupado}
              onClick={() => void ejecutar(async () => { await cuentaApi('/cuenta/correo/verificacion/solicitar', 'POST', undefined, token) },
              'Solicitamos un nuevo mensaje de verificación.')}>{ocupado ? 'Solicitando…' : 'Enviar correo de verificación'}</button>
          </> : <>
            {modo === 'correo' && <p>Confirma desde ambas bandejas. El correo anterior seguirá vigente hasta entonces.</p>}
            {autorizarPorCorreo && !prueba && <>
              <p>Usa tu correo verificado para autorizar el cambio. Abre el enlace en este mismo navegador y perfil.</p>
              <div className="cuenta-acciones">
                <button type="button" className="button button-primary" disabled={ocupado} onClick={() => {
                  setUsarGoogle(false)
                  void ejecutar(async () => {
                    await cuentaApi('/cuenta/contrasena/establecer/autorizar', 'POST', undefined, token)
                  }, 'Enlace solicitado. Revisa tu buzón y ábrelo en este navegador en los próximos 5 minutos.')
                }}>Enviar enlace a mi correo verificado</button>
                {google && !usarGoogle && <button type="button" className="button button-outline" disabled={ocupado}
                  onClick={() => setUsarGoogle(true)}>Usar autenticación reciente con Google</button>}
              </div>
            </>}
            {perfil.contrasenaLocal && <div className="form-field"><CampoContrasena id="centro-clave-actual"
              etiqueta="Contraseña actual" name="actual" autoComplete="current-password" value={actual} required
              onChange={e => setActual(e.target.value)} disabled={ocupado}/></div>}
            {reautenticar && !prueba && <BotonGoogle key={modo} clientId={reautenticar} intencion="REAUTENTICAR"
              proposito={modo === 'clave' ? 'CLAVE' : 'CORREO'} token={token} onResultado={resultado => {
                if (resultado && 'prueba' in resultado) setPrueba(resultado.prueba)
              }}/>}
            {modo === 'clave' && (!autorizarPorCorreo || prueba) && <div className="centro-campos">
              <div className="form-field"><CampoContrasena id="centro-clave-nueva" etiqueta="Contraseña nueva" name="nueva"
                autoComplete="new-password" value={nueva} required aria-describedby="requisito-cambiar"
                onChange={e => setNueva(e.target.value)} disabled={ocupado}/>
                <small id="requisito-cambiar">Usa entre 15 y 128 caracteres.</small></div>
              <div className="form-field"><CampoContrasena id="centro-clave-repite" etiqueta="Repite la contraseña" name="repetida"
                autoComplete="new-password" value={repetida} required
                onChange={e => setRepetida(e.target.value)} disabled={ocupado}/></div>
            </div>}
            {modo === 'correo' && <label className="form-field">Nuevo correo<input type="email" required maxLength={254}
              value={correoNuevo} disabled={ocupado} onChange={e => setCorreoNuevo(e.target.value)}/></label>}
            {modo !== 'google' && (!autorizarPorCorreo || prueba) && <button className="button button-primary" disabled={ocupado || (!perfil.contrasenaLocal && !prueba)}>
              {ocupado ? 'Procesando…' : modo === 'clave' ? 'Guardar contraseña' : 'Solicitar cambio de correo'}
            </button>}
            {modo === 'google' && perfil.googleVinculado && <button className="button button-outline"
              disabled={!actual || ocupado}>Desvincular Google</button>}
            {modo === 'google' && !perfil.googleVinculado && google && actual && perfil.correoVerificado &&
              <BotonGoogle clientId={google} intencion="VINCULAR" token={token} contrasenaActual={actual}
                onResultado={() => { abrirOperacion(null); void ejecutar(async () =>
                  actualizar(await cuentaApi('/cuenta/perfil', 'GET', undefined, token)), 'Google vinculado a tu cuenta.') }}/>}
          </>}
          <button type="button" className="centro-enlace" disabled={ocupado} onClick={() => abrirOperacion(null)}>Cancelar</button>
        </form>}
      </div>}

      {seccion === 'Sesiones' && <div className="centro-formulario">
        <div className="centro-titulo"><h2>Sesiones</h2><p>{sesiones ? `${sesiones.length} ${sesiones.length === 1 ? 'sesión activa' : 'sesiones activas'}`
          : 'Revisa y cierra las sesiones abiertas de tu cuenta.'}</p></div>
        {!sesiones && !error && <EstadoVisual tipo="carga">Consultando sesiones vigentes…</EstadoVisual>}
        {sesiones?.length === 0 && <EstadoVisual tipo="vacio">No hay sesiones vigentes.</EstadoVisual>}
        {sesiones && <ul className="centro-sesiones">{sesiones.map(item => <li key={item.id}>
          <span className="cuenta-medallon" data-tono={item.actual ? 'verde' : 'azul'}>
            <Icono nombre={item.dispositivo ? 'dispositivo' : 'sesion'}/>
          </span>
          <div><strong>{item.actual ? 'Sesión actual' : 'Otra sesión'}</strong>
            {item.dispositivo && <p>{item.dispositivo}</p>}
            <p>Inicio · <time dateTime={item.creadaEn}>{fecha.format(new Date(item.creadaEn))}</time></p>
            {item.actividadEn && <p>Última actividad registrada · <time dateTime={item.actividadEn}>{fecha.format(new Date(item.actividadEn))}</time></p>}
          </div>
          <button className="button button-outline" type="button" disabled={ocupado} onClick={() => setConfirmar(item)}>
            Revocar sesión
          </button>
        </li>)}</ul>}
        {!!sesiones?.length && <div className="centro-riesgo">
          <Icono nombre="escudo"/><div><h3>Cerrar todas las sesiones</h3>
            <p>Cierra el acceso en todos los dispositivos, incluido este.</p></div>
          <button type="button" className="button button-outline" disabled={ocupado} onClick={() => setConfirmar('todas')}>Cerrar todas las sesiones</button>
        </div>}
        {confirmar && <div className="centro-riesgo" role="group" aria-labelledby="confirmar-revocacion">
          <Icono nombre="escudo"/><div><h3 id="confirmar-revocacion">{confirmar === 'todas' ? '¿Cerrar todas las sesiones?'
            : confirmar.actual ? '¿Cerrar la sesión actual?' : '¿Revocar esta sesión?'}</h3>
            <p>Para usar esa sesión tendrás que iniciar sesión de nuevo.</p></div>
          <div className="cuenta-acciones">
            <button ref={confirmacionRef} type="button" className="button button-outline" disabled={ocupado} onClick={() => setConfirmar(null)}>Cancelar</button>
            <button type="button" className="button button-primary" disabled={ocupado} onClick={revocar}>
              {ocupado ? 'Cerrando…' : 'Confirmar cierre'}
            </button>
          </div>
        </div>}
      </div>}
    </div>
  </section>
}

function TarjetaSeguridad({ icono, tono, titulo, estado, descripcion, accion, alPulsar }: {
  icono: NombreIcono; tono: string; titulo: string; estado: string; descripcion: string
  accion?: string; alPulsar: () => void
}) {
  return <article className="centro-tarjeta">
    <span className="cuenta-medallon" data-tono={tono}><Icono nombre={icono}/></span>
    <h3>{titulo}</h3>
    <strong>{estado}</strong>
    <p>{descripcion}</p>
    {accion && <button type="button" className="button button-outline" onClick={alPulsar}>{accion}</button>}
  </article>
}
