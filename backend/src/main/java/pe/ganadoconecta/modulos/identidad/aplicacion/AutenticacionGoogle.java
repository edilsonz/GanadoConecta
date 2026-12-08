package pe.ganadoconecta.modulos.identidad.aplicacion;

import java.security.MessageDigest;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import pe.ganadoconecta.modulos.identidad.aplicacion.CuentasIdentidad.Cuenta;
import pe.ganadoconecta.modulos.identidad.aplicacion.IdentidadesGoogle.Intencion;
import pe.ganadoconecta.modulos.identidad.aplicacion.IdentidadesGoogle.Intento;
import pe.ganadoconecta.modulos.identidad.dominio.CorreoElectronico;
import static pe.ganadoconecta.modulos.identidad.aplicacion.ErrorCuenta.Tipo.*;

public final class AutenticacionGoogle {
    private final IdentidadesGoogle identidades;
    private final CuentasIdentidad cuentas;
    private final GestionCuenta gestion;
    private final SecretosCuenta secretos;
    private final VerificarGoogle verificador;
    private final IniciarSesion login;
    private final RepositorioSesiones sesiones;
    private final Clock reloj;

    public AutenticacionGoogle(IdentidadesGoogle identidades, CuentasIdentidad cuentas, GestionCuenta gestion,
            SecretosCuenta secretos, VerificarGoogle verificador, IniciarSesion login,
            RepositorioSesiones sesiones, Clock reloj) {
        this.identidades = identidades;
        this.cuentas = cuentas;
        this.gestion = gestion;
        this.secretos = secretos;
        this.verificador = verificador;
        this.login = login;
        this.sesiones = sesiones;
        this.reloj = reloj;
    }

    public String clientId() { return verificador.clientId(); }

    public Desafio desafio(Intencion intencion, UUID usuario, UUID sesion, String clave, String proposito, String ip) {
        disponible();
        if (intencion == null) throw new ErrorCuenta(DATOS);
        if (intencion == Intencion.ALTA && !gestion.politica().altaPublica()) throw new ErrorCuenta(ALTA_CERRADA);
        gestion.limitarIp("google-desafio", ip);
        boolean autenticado = intencion == Intencion.VINCULAR || intencion == Intencion.REAUTENTICAR;
        if (autenticado && (usuario == null || sesion == null)) throw new ErrorCuenta(ACCESO);
        if (autenticado) gestion.limitarTitular("google-desafio", usuario);
        return cuentas.transaccion(() -> {
            Cuenta cuenta = autenticado ? gestion.cuenta(usuario, true) : null;
            if (autenticado && (!sesiones.estaVigente(sesion, usuario, reloj.instant()) || !cuenta.verificada())) {
                throw new ErrorCuenta(ACCESO);
            }
            if (intencion == Intencion.VINCULAR) gestion.comprobarClave(cuenta, clave);
            if (intencion == Intencion.REAUTENTICAR && (!cuentas.tieneGoogle(usuario)
                    || !("CORREO".equals(proposito) || "CLAVE".equals(proposito)))) throw new ErrorCuenta(ACCESO);
            String nonce = secretos.aleatorio();
            String navegador = secretos.aleatorio();
            Instant ahora = reloj.instant();
            UUID id = UUID.randomUUID();
            identidades.guardar(new Intento(id, intencion, secretos.huella(nonce), secretos.huella(navegador),
                    autenticado ? usuario : null, autenticado ? sesion : null,
                    autenticado ? cuenta.version() : null, intencion == Intencion.REAUTENTICAR ? proposito : null,
                    ahora, ahora.plus(gestion.politica().desafioGoogle())));
            return new Desafio(id, nonce, navegador);
        });
    }

    public Resultado confirmar(UUID id, String cookie, String jwt, UUID usuario, UUID sesion, String ip) {
        disponible();
        gestion.limitarIp("google-confirmar", ip);
        if (id == null) throw new ErrorCuenta(DATOS);
        Intento intento = identidades.intento(id).orElseThrow(() -> new ErrorCuenta(ACCESO));
        Instant ahora = reloj.instant();
        if (!intento.vence().isAfter(ahora) || cookie == null ||
                !MessageDigest.isEqual(intento.navegador(), secretos.huella(cookie))
                || (intento.usuario() != null && (!intento.usuario().equals(usuario) || !intento.sesion().equals(sesion)))) {
            throw new ErrorCuenta(ACCESO);
        }
        var google = verificador.verificar(jwt);
        if (google.nonce() == null || !MessageDigest.isEqual(intento.nonce(), secretos.huella(google.nonce()))
                || google.emitido().isBefore(intento.creado().minusSeconds(60))) throw new ErrorCuenta(ACCESO);
        return cuentas.transaccion(() -> {
            if (!identidades.consumir(id, reloj.instant())) throw new ErrorCuenta(ACCESO);
            UUID vinculado = identidades.usuario(google.subject()).orElse(null);
            return switch (intento.intencion()) {
                case ACCESO -> {
                    if (vinculado == null) throw new ErrorCuenta(CONFLICTO);
                    Cuenta cuenta = gestion.cuenta(vinculado, true);
                    if (!identidades.usuario(google.subject()).filter(vinculado::equals).isPresent()) {
                        throw new ErrorCuenta(ACCESO);
                    }
                    gestion.exigirAcceso(cuenta);
                    yield new Resultado(login.emitir(vinculado, cuenta.correo(), reloj.instant()), false, null);
                }
                case ALTA -> {
                    if (!gestion.politica().altaPublica()) throw new ErrorCuenta(ALTA_CERRADA);
                    if (!google.verificado() || vinculado != null) throw new ErrorCuenta(CONFLICTO);
                    String correo = CorreoElectronico.desde(google.correo()).valor();
                    if (cuentas.porCorreo(correo, false).isPresent()) throw new ErrorCuenta(CONFLICTO);
                    UUID nueva = UUID.randomUUID();
                    identidades.crearUsuario(nueva, correo);
                    identidades.vincular(nueva, google.subject(), ahora);
                    gestion.altaExterna(gestion.cuenta(nueva, true));
                    yield new Resultado(null, true, null);
                }
                case VINCULAR -> {
                    comprobarActor(intento);
                    if (vinculado != null && !vinculado.equals(usuario)) throw new ErrorCuenta(CONFLICTO);
                    if (vinculado == null) identidades.vincular(usuario, google.subject(), ahora);
                    yield new Resultado(null, false, null);
                }
                case REAUTENTICAR -> {
                    Cuenta cuenta = comprobarActor(intento);
                    Instant autenticado = google.autenticado();
                    if (!usuario.equals(vinculado)) throw new ErrorCuenta(ACCESO);
                    if (!google.declaraTiempoAutenticacion()) throw new ErrorCuenta(GOOGLE_TIEMPO_AUSENTE);
                    if (autenticado == null || autenticado.isAfter(ahora.plusSeconds(60))) {
                        throw new ErrorCuenta(GOOGLE_TIEMPO_INVALIDO);
                    }
                    if (!autenticado.isAfter(ahora.minus(gestion.politica().reautenticacion()))) {
                        throw new ErrorCuenta(GOOGLE_TIEMPO_ANTIGUO);
                    }
                    yield new Resultado(null, false, gestion.pruebaReautenticacion(cuenta, sesion, intento.proposito()));
                }
            };
        });
    }

    private Cuenta comprobarActor(Intento intento) {
        Cuenta actual = gestion.cuenta(intento.usuario(), true);
        if (!actual.verificada() || actual.version() != intento.version()
                || !sesiones.estaVigente(intento.sesion(), intento.usuario(), reloj.instant())) throw new ErrorCuenta(ACCESO);
        return actual;
    }

    public void desvincular(UUID usuario, String clave, String ip) {
        gestion.limitarIp("google-desvincular", ip);
        gestion.limitarTitular("google-desvincular", usuario);
        cuentas.transaccion(() -> {
            Cuenta cuenta = gestion.cuenta(usuario, true);
            if (!cuenta.verificada() || cuenta.hash() == null) throw new ErrorCuenta(ACCESO);
            gestion.comprobarClave(cuenta, clave);
            if (identidades.desvincular(usuario)) gestion.revocarTodas(usuario);
            return null;
        });
    }

    private void disponible() {
        if (verificador.clientId() == null) throw new ErrorCuenta(INDISPONIBLE);
    }

    public record Desafio(UUID intentoId, String nonce, String navegador) {
        @Override public String toString() { return "DesafioGoogle[protegido]"; }
    }
    public record Resultado(IniciarSesion.Resultado acceso, boolean alta, String prueba) {
        @Override public String toString() { return "ResultadoGoogle[protegido]"; }
    }
}
