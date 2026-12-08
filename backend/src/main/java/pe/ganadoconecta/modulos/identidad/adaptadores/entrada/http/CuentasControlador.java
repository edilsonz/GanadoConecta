package pe.ganadoconecta.modulos.identidad.adaptadores.entrada.http;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import pe.ganadoconecta.modulos.identidad.aplicacion.CuentasIdentidad.Finalidad;
import pe.ganadoconecta.modulos.identidad.aplicacion.ErrorCuenta;
import pe.ganadoconecta.modulos.identidad.aplicacion.GestionCuenta;

@RestController
@Profile("postgres")
@RequestMapping("/api/v1")
public class CuentasControlador {
    private final GestionCuenta cuentas;
    private final AutenticacionControlador auth;
    private final pe.ganadoconecta.modulos.identidad.aplicacion.AutenticacionGoogle google;
    private final boolean correoDePrueba;

    public CuentasControlador(GestionCuenta cuentas, AutenticacionControlador auth,
            pe.ganadoconecta.modulos.identidad.aplicacion.AutenticacionGoogle google,
            @Value("${ganadoconecta.cuentas.modo:desactivado}") String modoCorreo) {
        this.cuentas = cuentas;
        this.auth = auth;
        this.google = google;
        this.correoDePrueba = "mailpit".equals(modoCorreo);
    }

    @GetMapping("/auth/capacidades")
    ResponseEntity<Capacidades> capacidades() {
        return ok(new Capacidades(cuentas.politica().activa(), cuentas.politica().altaPublica(),
                google.clientId(), correoDePrueba, cuentas.claveInicialPorCorreoDisponible()));
    }

    @PostMapping("/auth/correo/verificacion/solicitar")
    ResponseEntity<Void> solicitarVerificacion(@RequestBody SolicitudCorreo datos, HttpServletRequest req) {
        cuentas.solicitarVerificacion(datos.correo(), datos.contrasena(), req.getRemoteAddr());
        return aceptada();
    }

    @PostMapping("/cuenta/correo/verificacion/solicitar")
    ResponseEntity<Void> reenviar(@AuthenticationPrincipal IdentidadAutenticada actor, HttpServletRequest req) {
        cuentas.reenviar(actor.usuarioId(), req.getRemoteAddr());
        return aceptada();
    }

    @PostMapping("/auth/correo/verificacion/confirmar")
    ResponseEntity<Void> verificar(@RequestBody Token prueba, HttpServletRequest req) {
        cuentas.limitarIp("confirmar-verificacion", req.getRemoteAddr());
        cuentas.confirmar(prueba.token());
        return sinContenido();
    }

    @PostMapping("/auth/contrasena/recuperar")
    ResponseEntity<Void> recuperar(@RequestBody Correo datos, HttpServletRequest req) {
        cuentas.solicitarRecuperacion(datos.correo(), req.getRemoteAddr());
        return aceptada();
    }

    @PostMapping("/auth/contrasena/restablecer")
    ResponseEntity<Void> restablecer(@RequestBody Restablecimiento datos, HttpServletRequest req) {
        cuentas.limitarIp("restablecer", req.getRemoteAddr());
        cuentas.restablecer(datos.token(), datos.nuevaContrasena());
        return sinContenido();
    }

    @PostMapping("/cuenta/contrasena/cambio")
    ResponseEntity<Void> cambiarClave(@AuthenticationPrincipal IdentidadAutenticada actor,
            @RequestBody Contrasenas datos, HttpServletRequest req) {
        cuentas.cambiarClave(actor.usuarioId(), datos.contrasenaActual(), datos.nuevaContrasena(), req.getRemoteAddr());
        return expirarCookie();
    }

    @PostMapping("/cuenta/contrasena/establecer")
    ResponseEntity<Void> establecerClave(@AuthenticationPrincipal IdentidadAutenticada actor,
            @RequestBody Restablecimiento datos, HttpServletRequest req) {
        cuentas.establecerClave(actor.usuarioId(), actor.sesionId(), datos.token(), datos.nuevaContrasena(), req.getRemoteAddr());
        return expirarCookie();
    }

    @PostMapping("/cuenta/contrasena/establecer/autorizar")
    ResponseEntity<Void> autorizarClaveInicial(@AuthenticationPrincipal IdentidadAutenticada actor,
            HttpServletRequest req) {
        cuentas.autorizarClaveInicial(actor.usuarioId(), actor.sesionId(), req.getRemoteAddr());
        return aceptada();
    }

    @PostMapping("/cuenta/contrasena/establecer/confirmar-correo")
    ResponseEntity<Void> establecerClavePorCorreo(@AuthenticationPrincipal IdentidadAutenticada actor,
            @RequestBody Restablecimiento datos, HttpServletRequest req) {
        cuentas.establecerClavePorCorreo(actor.usuarioId(), actor.sesionId(), datos.token(),
                datos.nuevaContrasena(), req.getRemoteAddr());
        return expirarCookie();
    }

    @PostMapping("/cuenta/correo/cambio")
    ResponseEntity<Void> iniciarCambio(@AuthenticationPrincipal IdentidadAutenticada actor,
            @RequestBody SolicitudCambio datos, HttpServletRequest req) {
        cuentas.solicitarCambio(actor.usuarioId(), actor.sesionId(), datos.nuevoCorreo(),
                datos.contrasenaActual(), datos.prueba(), req.getRemoteAddr());
        return aceptada();
    }

    @PostMapping("/auth/correo/cambio/confirmar")
    ResponseEntity<EstadoCambioCorreo> confirmarCambio(@RequestBody ConfirmarCambio datos, HttpServletRequest req) {
        cuentas.limitarIp("confirmar-cambio", req.getRemoteAddr());
        return ok(new EstadoCambioCorreo(cuentas.confirmarCambio(datos.token(), datos.lado())));
    }

    @GetMapping("/cuenta/perfil")
    ResponseEntity<GestionCuenta.Perfil> perfil(@AuthenticationPrincipal IdentidadAutenticada actor) {
        return ok(cuentas.perfil(actor.usuarioId()));
    }

    @PutMapping("/cuenta/perfil")
    ResponseEntity<GestionCuenta.Perfil> editar(@AuthenticationPrincipal IdentidadAutenticada actor,
            @RequestBody Perfil datos) {
        return ok(cuentas.editar(actor.usuarioId(), datos.nombres(), datos.apellidos(), datos.telefono()));
    }

    @GetMapping("/cuenta/sesiones")
    ResponseEntity<List<GestionCuenta.SesionVisible>> sesiones(@AuthenticationPrincipal IdentidadAutenticada actor) {
        return ok(cuentas.sesiones(actor.usuarioId(), actor.sesionId()));
    }

    @DeleteMapping("/cuenta/sesiones/{id}")
    ResponseEntity<Void> revocar(@AuthenticationPrincipal IdentidadAutenticada actor, @PathVariable UUID id) {
        if (!cuentas.revocar(actor.usuarioId(), id)) throw new ErrorCuenta(ErrorCuenta.Tipo.ACCESO);
        return actor.sesionId().equals(id) ? expirarCookie() : sinContenido();
    }

    @DeleteMapping("/cuenta/sesiones")
    ResponseEntity<Void> revocarTodas(@AuthenticationPrincipal IdentidadAutenticada actor) {
        cuentas.revocarTodas(actor.usuarioId());
        return expirarCookie();
    }

    private ResponseEntity<Void> expirarCookie() {
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore())
                .header(HttpHeaders.SET_COOKIE, auth.eliminarCookie().toString()).build();
    }

    private static <T> ResponseEntity<T> ok(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }

    private static ResponseEntity<Void> aceptada() {
        return ResponseEntity.accepted().cacheControl(CacheControl.noStore()).build();
    }

    private static ResponseEntity<Void> sinContenido() {
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    record Capacidades(boolean cuentas, boolean registro, String googleClientId, boolean correoDePrueba,
                       boolean claveInicialPorCorreo) {}
    record SolicitudCorreo(String correo, String contrasena) {
        @Override public String toString() { return "SolicitudCorreo[protegida]"; }
    }
    record Correo(String correo) {}
    record Token(String token) {
        @Override public String toString() { return "Token[protegido]"; }
    }
    record Restablecimiento(String token, String nuevaContrasena) {
        @Override public String toString() { return "Restablecimiento[protegido]"; }
    }
    record Contrasenas(String contrasenaActual, String nuevaContrasena) {
        @Override public String toString() { return "Contrasenas[protegidas]"; }
    }
    record SolicitudCambio(String nuevoCorreo, String contrasenaActual, String prueba) {
        @Override public String toString() { return "SolicitudCambio[protegida]"; }
    }
    record ConfirmarCambio(String token, Finalidad lado) {
        @Override public String toString() { return "ConfirmarCambio[protegido]"; }
    }
    record Perfil(String nombres, String apellidos, String telefono) {}
    record EstadoCambioCorreo(GestionCuenta.ProgresoCorreo estado) {}
}
