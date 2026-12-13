package pe.ganadoconecta.modulos.identidad.aplicacion;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Supplier;

import static pe.ganadoconecta.modulos.identidad.aplicacion.CuentasIdentidad.Finalidad.*;
import static pe.ganadoconecta.modulos.identidad.aplicacion.CorreoCuenta.Plantilla.*;
import static pe.ganadoconecta.modulos.identidad.aplicacion.ErrorCuenta.Tipo.*;
import pe.ganadoconecta.modulos.identidad.aplicacion.CuentasIdentidad.Cuenta;
import pe.ganadoconecta.modulos.identidad.aplicacion.CuentasIdentidad.Finalidad;
import pe.ganadoconecta.modulos.identidad.aplicacion.CuentasIdentidad.Prueba;
import pe.ganadoconecta.modulos.identidad.aplicacion.CuentasIdentidad.CambioCorreo;
import pe.ganadoconecta.modulos.identidad.dominio.ContrasenaRegistro;
import pe.ganadoconecta.modulos.identidad.dominio.CorreoElectronico;

public final class GestionCuenta {
    private final CuentasIdentidad cuentas;
    private final CodificadorContrasena codificador;
    private final CorreoCuenta correo;
    private final SecretosCuenta secretos;
    private final RepositorioSesiones sesiones;
    private final Clock reloj;
    private final Politica politica;
    private final String hashSenuelo;

    public GestionCuenta(CuentasIdentidad cuentas, CodificadorContrasena codificador,
            CorreoCuenta correo, SecretosCuenta secretos, RepositorioSesiones sesiones, Clock reloj, Politica politica) {
        this.cuentas = cuentas;
        this.codificador = codificador;
        this.correo = correo;
        this.secretos = secretos;
        this.sesiones = sesiones;
        this.reloj = reloj;
        this.politica = politica;
        this.hashSenuelo = codificador.codificar(secretos.aleatorio());
    }

    public Politica politica() { return politica; }

    public boolean claveInicialPorCorreoDisponible() {
        return politica.activa() && politica.claveInicialPorCorreo() && correo.disponible();
    }

    public RegistrarUsuario.Resultado registrar(String direccion, Supplier<RegistrarUsuario.Resultado> alta) {
        if (!politica.altaPublica()) throw new ErrorCuenta(ALTA_CERRADA);
        if (!politica.activa()) return alta.get();
        disponible();
        validarDestinatario(CorreoElectronico.desde(direccion).valor());
        return cuentas.transaccion(() -> {
            var resultado = alta.get();
            cuentas.exigirVerificacion(resultado.id());
            verificacionInicial(cuenta(resultado.id(), true));
            return resultado;
        });
    }

    public void solicitarVerificacion(String email, String clave, String ip) {
        solicitar(email, clave, ip, false);
    }

    public void solicitarRecuperacion(String email, String ip) {
        solicitar(email, null, ip, true);
    }

    private void solicitar(String email, String clave, String ip, boolean recuperar) {
        disponible();
        String direccion = CorreoElectronico.desde(email).valor();
        String nombre = recuperar ? "recuperar" : "verificar";
        limitarIp(nombre, ip);
        Cuenta posible = cuentas.porCorreo(direccion, false).orElse(null);
        boolean conPrueba = !recuperar && clave != null &&
                codificador.coincide(clave, posible == null || posible.hash() == null ? hashSenuelo : posible.hash());
        cuentas.transaccion(() -> {
            Cuenta actual = cuentas.porCorreo(direccion, true).filter(Cuenta::activa).orElse(null);
            if (!cuentas.permitir(nombre + "-correo", secretos.claveLimite(direccion),
                    reloj.instant(), recuperar ? politica.recuperaciones() : politica.verificaciones(),
                    politica.intervaloEnvio())) return null;
            if (actual == null || !correo.admiteDestinatario(direccion)) return null;
            if (recuperar && actual.verificada() && actual.hash() != null) {
                emitir(actual, RECUPERAR, actual.correo(), null, RECUPERACION, politica.recuperacion());
            }
            if (!recuperar && !actual.verificada() && (actual.pendiente()
                    || (conPrueba && posible != null && actual.hash() != null
                    && actual.id().equals(posible.id()) && actual.version() == posible.version()))) {
                emitirVerificacion(actual);
            }
            return null;
        });
    }

    public void reenviar(UUID usuario, String ip) {
        disponible();
        limitarIp("verificar", ip);
        cuentas.transaccion(() -> {
            Cuenta actual = cuenta(usuario, true);
            if (cuentas.permitir("verificar-correo", secretos.claveLimite(actual.correo()),
                    reloj.instant(), politica.verificaciones(), politica.intervaloEnvio()) && !actual.verificada()) {
                emitirVerificacion(actual);
            }
            return null;
        });
    }

    public void altaExterna(Cuenta usuario) {
        disponible();
        validarDestinatario(usuario.correo());
        verificacionInicial(usuario);
    }

    private void verificacionInicial(Cuenta usuario) {
        cuentas.permitir("verificar-correo", secretos.claveLimite(usuario.correo()), reloj.instant(),
                politica.verificaciones(), politica.intervaloEnvio());
        emitirVerificacion(usuario);
    }

    private void emitirVerificacion(Cuenta usuario) {
        emitir(usuario, VERIFICAR, usuario.correo(), null, VERIFICACION, politica.verificacion());
    }

    public void confirmar(String valor) {
        disponible();
        usarPrueba(valor, VERIFICAR, (usuario, prueba) -> {
            if (usuario.verificada() || !usuario.correo().equals(prueba.correo())) throw new ErrorCuenta(ENLACE);
            cuentas.verificar(usuario.id(), reloj.instant());
            correo.encolar(BIENVENIDA, usuario.correo(), null, null, reloj.instant().plus(politica.verificacion()));
            return null;
        });
    }

    public void restablecer(String valor, String nueva) {
        disponible();
        String contrasena = ContrasenaRegistro.desde(nueva).valor();
        usarPrueba(valor, RECUPERAR, (usuario, prueba) -> {
            if (!usuario.verificada() || usuario.hash() == null || !usuario.correo().equals(prueba.correo())) {
                throw new ErrorCuenta(ENLACE);
            }
            actualizarClave(usuario, contrasena);
            return null;
        });
    }

    public void cambiarClave(UUID usuario, String actual, String nueva, String ip) {
        disponible();
        limitarIp("cambiar-clave", ip);
        limitarTitular("cambiar-clave", usuario);
        String contrasena = ContrasenaRegistro.desde(nueva).valor();
        cuentas.transaccion(() -> {
            Cuenta cuenta = cuenta(usuario, true);
            comprobarClave(cuenta, actual);
            actualizarClave(cuenta, contrasena);
            return null;
        });
    }

    public void establecerClave(UUID usuario, UUID sesion, String prueba, String nueva, String ip) {
        disponible();
        limitarIp("establecer-clave", ip);
        limitarTitular("establecer-clave", usuario);
        String contrasena = ContrasenaRegistro.desde(nueva).valor();
        cuentas.transaccion(() -> {
            Cuenta cuenta = cuenta(usuario, true);
            googleSoloConSesion(cuenta, sesion, reloj.instant(), ACCESO);
            consumirReautenticacion(cuenta, sesion, prueba, "CLAVE");
            actualizarClave(cuenta, contrasena);
            return null;
        });
    }

    public void autorizarClaveInicial(UUID usuario, UUID sesion, String ip) {
        if (!claveInicialPorCorreoDisponible()) throw new ErrorCuenta(INDISPONIBLE);
        limitarIp("autorizar-clave", ip);
        exigirCupo("autorizar-clave-titular", usuario.toString(), politica.recuperaciones(), politica.intervaloEnvio());
        cuentas.transaccion(() -> {
            Cuenta cuenta = cuenta(usuario, true);
            Instant ahora = reloj.instant();
            String subject = googleSoloConSesion(cuenta, sesion, ahora, ACCESO);
            validarDestinatario(cuenta.correo());
            String token = secretos.aleatorio();
            UUID id = UUID.randomUUID();
            Instant vence = ahora.plus(politica.reautenticacion());
            cuentas.revocarPruebas(usuario, CLAVE_INICIAL_CORREO, ahora);
            cuentas.guardarPrueba(new Prueba(id, usuario, CLAVE_INICIAL_CORREO, huellaClaveInicial(subject, token),
                    cuenta.version(), cuenta.correo(), sesion, vence), ahora);
            correo.encolar(AUTORIZAR_CLAVE_INICIAL, cuenta.correo(), token, id, vence);
            return null;
        });
    }

    public void establecerClavePorCorreo(UUID usuario, UUID sesion, String token, String nueva, String ip) {
        if (!claveInicialPorCorreoDisponible()) throw new ErrorCuenta(INDISPONIBLE);
        limitarIp("establecer-clave", ip);
        limitarTitular("establecer-clave", usuario);
        validarFormatoPrueba(token);
        String contrasena = ContrasenaRegistro.desde(nueva).valor();
        cuentas.transaccion(() -> {
            Cuenta cuenta = cuenta(usuario, true);
            Instant ahora = reloj.instant();
            String subject = googleSoloConSesion(cuenta, sesion, ahora, ENLACE);
            Prueba prueba = cuentas.prueba(huellaClaveInicial(subject, token), CLAVE_INICIAL_CORREO)
                    .orElseThrow(() -> new ErrorCuenta(ENLACE));
            if (!usuario.equals(prueba.usuario()) || !sesion.equals(prueba.operacion())
                    || !cuenta.correo().equals(prueba.correo()) || cuenta.version() != prueba.version()
                    || !cuentas.consumir(prueba.id(), ahora)) throw new ErrorCuenta(ENLACE);
            actualizarClave(cuenta, contrasena);
            return null;
        });
    }

    private String googleSoloConSesion(Cuenta cuenta, UUID sesion, Instant ahora, ErrorCuenta.Tipo error) {
        if (cuenta.hash() != null || !cuenta.verificada() || !sesiones.estaVigente(sesion, cuenta.id(), ahora)) {
            throw new ErrorCuenta(error);
        }
        return cuentas.subjectGoogle(cuenta.id()).orElseThrow(() -> new ErrorCuenta(error));
    }

    private byte[] huellaClaveInicial(String subject, String token) {
        return secretos.huella("CLAVE_INICIAL_CORREO:GOOGLE:" + subject + ":" + token);
    }

    private void actualizarClave(Cuenta cuenta, String nueva) {
        Instant ahora = reloj.instant();
        cuentas.guardarClave(cuenta.id(), codificador.codificar(nueva), ahora);
        revocarAccesoAnterior(cuenta.id(), ahora);
        correo.encolar(CONTRASENA_CAMBIADA, cuenta.correo(), null, null, ahora.plus(politica.verificacion()));
    }

    public void solicitarCambio(UUID id, UUID sesion, String nuevo, String actual, String prueba, String ip) {
        disponible();
        limitarIp("cambiar-correo", ip);
        limitarTitular("cambiar-correo", id);
        String normalizado = CorreoElectronico.desde(nuevo).valor();
        validarDestinatario(normalizado);
        cuentas.transaccion(() -> {
            Cuenta usuario = cuenta(id, true);
            if (!usuario.verificada()) throw new ErrorCuenta(PENDIENTE);
            if (usuario.hash() == null) consumirReautenticacion(usuario, sesion, prueba, "CORREO");
            else comprobarClave(usuario, actual);
            if (usuario.correo().equals(normalizado)) throw new ErrorCuenta(DATOS);
            if (cuentas.porCorreo(normalizado, false).isPresent()) throw new ErrorCuenta(CONFLICTO);
            Instant ahora = reloj.instant();
            UUID operacion = UUID.randomUUID();
            cuentas.iniciarCambio(new CambioCorreo(operacion, id, usuario.version(), usuario.correo(), normalizado,
                    ahora.plus(politica.cambioCorreo()), false, false), ahora);
            emitir(usuario, CuentasIdentidad.Finalidad.CORREO_ANTERIOR, usuario.correo(), operacion,
                    CorreoCuenta.Plantilla.CORREO_ANTERIOR, politica.cambioCorreo());
            emitir(usuario, CuentasIdentidad.Finalidad.CORREO_NUEVO, normalizado, operacion,
                    CorreoCuenta.Plantilla.CORREO_NUEVO, politica.cambioCorreo());
            return null;
        });
    }

    public enum ProgresoCorreo { PENDIENTE_ANTERIOR, PENDIENTE_NUEVO, COMPLETADO }

    public ProgresoCorreo confirmarCambio(String token, Finalidad lado) {
        disponible();
        if (lado != CuentasIdentidad.Finalidad.CORREO_ANTERIOR && lado != CuentasIdentidad.Finalidad.CORREO_NUEVO) {
            throw new ErrorCuenta(DATOS);
        }
        return usarPrueba(token, lado, (usuario, prueba) -> {
            Instant ahora = reloj.instant();
            CambioCorreo cambio = cuentas.confirmarLado(prueba.operacion(), usuario.id(), lado, ahora)
                    .filter(c -> c.version() == usuario.version() && c.anterior().equals(usuario.correo()))
                    .orElseThrow(() -> new ErrorCuenta(ENLACE));
            if (!cambio.confirmoAnterior()) return ProgresoCorreo.PENDIENTE_ANTERIOR;
            if (!cambio.confirmoNuevo()) return ProgresoCorreo.PENDIENTE_NUEVO;
            if (cuentas.porCorreo(cambio.nuevo(), false).isPresent()) throw new ErrorCuenta(CONFLICTO);
            cuentas.guardarCorreo(usuario.id(), cambio.nuevo(), ahora);
            cuentas.cerrarCambio(cambio.id(), ahora);
            revocarAccesoAnterior(usuario.id(), ahora);
            for (String direccion : List.of(cambio.anterior(), cambio.nuevo())) {
                correo.encolar(CORREO_CAMBIADO, direccion, null, null, ahora.plus(politica.verificacion()));
            }
            return ProgresoCorreo.COMPLETADO;
        });
    }

    private void revocarAccesoAnterior(UUID id, Instant ahora) {
        cuentas.revocarPruebas(id, null, ahora);
        cuentas.revocarTodas(id, ahora);
    }

    public Perfil perfil(UUID id) {
        Cuenta usuario = cuenta(id, false);
        return new Perfil(usuario.id(), usuario.nombres(), usuario.apellidos(), usuario.telefono(),
                usuario.correo(), usuario.verificada(), usuario.hash() != null, cuentas.tieneGoogle(id),
                usuario.verificada() ? null : cuentas.finTransicion().orElse(null));
    }

    public Perfil editar(UUID id, String nombres, String apellidos, String telefono) {
        String nombre = texto(nombres, 80);
        String apellido = texto(apellidos, 80);
        String tel = texto(telefono, 24);
        if (tel != null && (!tel.matches("\\+?[0-9][0-9 ()-]{4,22}")
                || tel.chars().filter(Character::isDigit).count() < 7)) throw new ErrorCuenta(DATOS);
        return cuentas.transaccion(() -> {
            cuenta(id, true);
            cuentas.guardarPerfil(id, nombre, apellido, tel, reloj.instant());
            return perfil(id);
        });
    }

    public List<SesionVisible> sesiones(UUID id, UUID actual) {
        return cuentas.sesiones(id, reloj.instant()).stream().map(s -> new SesionVisible(
                s.id(), s.id().equals(actual), s.creadaEn(), s.venceEn(), s.actividadEn(), s.dispositivo())).toList();
    }

    public boolean revocar(UUID id, UUID sesion) {
        return cuentas.transaccion(() -> {
            cuenta(id, true);
            return cuentas.revocarSesion(id, sesion, reloj.instant());
        });
    }

    public void revocarTodas(UUID id) {
        cuentas.transaccion(() -> {
            cuenta(id, true);
            cuentas.revocarTodas(id, reloj.instant());
            return null;
        });
    }

    public <T> T ingreso(UUID id, String hashEsperado, Supplier<T> accion) {
        return cuentas.transaccion(() -> {
            Cuenta actual = cuenta(id, true);
            if (!Objects.equals(hashEsperado, actual.hash())) throw new CredencialesInvalidasException();
            exigirAcceso(actual);
            return accion.get();
        });
    }

    public String pruebaReautenticacion(Cuenta usuario, UUID sesion, String proposito) {
        return pruebaReautenticacion(usuario, sesion, proposito, politica.reautenticacion());
    }

    String pruebaReautenticacion(Cuenta usuario, UUID sesion, String proposito, Duration duracion) {
        Instant ahora = reloj.instant();
        String secreto = secretos.aleatorio();
        cuentas.guardarPrueba(new Prueba(UUID.randomUUID(), usuario.id(), REAUTENTICAR,
                secretos.huella(secreto), usuario.version(), proposito, sesion, ahora.plus(duracion)), ahora);
        return secreto;
    }

    public void consumirReautenticacion(Cuenta usuario, UUID sesion, String token, String proposito) {
        Prueba prueba = buscarPrueba(token, REAUTENTICAR);
        if (!prueba.usuario().equals(usuario.id()) || !sesion.equals(prueba.operacion())
                || !proposito.equals(prueba.correo()) || prueba.version() != usuario.version()
                || !cuentas.consumir(prueba.id(), reloj.instant())) throw new ErrorCuenta(ACCESO);
    }

    public void exigirAcceso(Cuenta usuario) {
        if (!usuario.verificada() && (usuario.pendiente()
                || cuentas.finTransicion().map(fin -> !fin.isAfter(reloj.instant())).orElse(false))) {
            throw new ErrorCuenta(PENDIENTE);
        }
    }

    public void comprobarClave(Cuenta usuario, String actual) {
        if (!codificador.coincide(actual == null ? "" : actual,
                usuario.hash() == null ? hashSenuelo : usuario.hash()) || usuario.hash() == null) {
            throw new ErrorCuenta(ACCESO);
        }
    }

    public Cuenta cuenta(UUID id, boolean bloquear) {
        return cuentas.porId(id, bloquear).filter(Cuenta::activa).orElseThrow(CredencialesInvalidasException::new);
    }

    public void limitarIp(String grupo, String ip) {
        exigirCupo(grupo + "-ip", ip == null ? "" : ip);
    }

    public void limitarTitular(String grupo, UUID usuario) {
        exigirCupo(grupo + "-titular", usuario.toString());
    }

    private void exigirCupo(String operacion, String sujeto) {
        exigirCupo(operacion, sujeto, politica.maximoIp(), 0);
    }

    private void exigirCupo(String operacion, String sujeto, int maximo, int pausaSegundos) {
        byte[] clave = secretos.claveLimite(sujeto);
        Instant ahora = reloj.instant();
        if (!cuentas.permitir(operacion, clave, ahora, maximo, pausaSegundos)) {
            throw new ErrorCuenta(LIMITE, cuentas.segundosParaReintentar(
                    operacion, clave, ahora, maximo, pausaSegundos));
        }
    }

    private void disponible() {
        if (!politica.activa() || !correo.disponible()) throw new ErrorCuenta(INDISPONIBLE);
    }

    private void validarDestinatario(String direccion) {
        if (!correo.admiteDestinatario(direccion)) throw new ErrorCuenta(CORREO_ENTORNO);
    }

    private void emitir(Cuenta usuario, Finalidad finalidad, String correoDestino, UUID operacion,
            CorreoCuenta.Plantilla plantilla, Duration vigencia) {
        Instant ahora = reloj.instant();
        UUID id = UUID.randomUUID();
        String token = secretos.aleatorio();
        cuentas.revocarPruebas(usuario.id(), finalidad, ahora);
        cuentas.guardarPrueba(new Prueba(id, usuario.id(), finalidad, secretos.huella(token),
                usuario.version(), correoDestino, operacion, ahora.plus(vigencia)), ahora);
        correo.encolar(plantilla, correoDestino, token, id, ahora.plus(vigencia));
    }

    private Prueba buscarPrueba(String valor, Finalidad finalidad) {
        validarFormatoPrueba(valor);
        return cuentas.prueba(secretos.huella(valor), finalidad).orElseThrow(() -> new ErrorCuenta(ENLACE));
    }

    private static void validarFormatoPrueba(String valor) {
        if (valor == null || !valor.matches("[A-Za-z0-9_-]{43}")) throw new ErrorCuenta(ENLACE);
    }

    private <T> T usarPrueba(String valor, Finalidad finalidad, Confirmacion<T> operacion) {
        Prueba inicial = buscarPrueba(valor, finalidad);
        return cuentas.transaccion(() -> {
            Cuenta usuario = cuentas.porId(inicial.usuario(), true).filter(Cuenta::activa)
                    .orElseThrow(() -> new ErrorCuenta(ENLACE));
            if (usuario.version() != inicial.version() || !cuentas.consumir(inicial.id(), reloj.instant())) {
                throw new ErrorCuenta(ENLACE);
            }
            return operacion.ejecutar(usuario, inicial);
        });
    }

    private static String texto(String valor, int maximo) {
        if (valor == null || valor.isBlank()) return null;
        String normal = java.text.Normalizer.normalize(valor.strip(), java.text.Normalizer.Form.NFC);
        if (normal.codePointCount(0, normal.length()) > maximo || normal.codePoints().anyMatch(Character::isISOControl)) {
            throw new ErrorCuenta(DATOS);
        }
        return normal;
    }

    @FunctionalInterface
    private interface Confirmacion<T> {
        T ejecutar(Cuenta cuenta, Prueba prueba);
    }

    public record Perfil(UUID usuarioId, String nombres, String apellidos, String telefono,
            String correo, boolean correoVerificado, boolean contrasenaLocal, boolean googleVinculado,
            Instant transicionHasta) {}
    public record SesionVisible(UUID id, boolean actual, Instant creadaEn, Instant venceEn,
            Instant actividadEn, String dispositivo) {}
    public record Politica(boolean activa, boolean altaPublica, Duration verificacion, Duration recuperacion,
            Duration cambioCorreo, Duration desafioGoogle, Duration reautenticacion, int intervaloEnvio,
            int recuperaciones, int verificaciones, int maximoIp, boolean claveInicialPorCorreo) {}
}
