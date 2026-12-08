package pe.ganadoconecta.modulos.identidad.adaptadores.entrada.http;

import java.util.UUID;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.context.annotation.Profile;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import pe.ganadoconecta.modulos.identidad.aplicacion.AutenticacionGoogle;
import pe.ganadoconecta.modulos.identidad.aplicacion.CredencialesInvalidasException;
import pe.ganadoconecta.modulos.identidad.aplicacion.GestionCuenta;
import pe.ganadoconecta.modulos.identidad.aplicacion.IdentidadesGoogle.Intencion;
import pe.ganadoconecta.modulos.identidad.dominio.DatoRegistroInvalidoException;

@RestController
@Profile("postgres")
@RequestMapping("/api/v1")
public class GoogleControlador {
    private static final String COOKIE = "__Host-GC-Google";
    private final AutenticacionGoogle google;
    private final AutenticacionControlador auth;
    private final GestionCuenta cuentas;

    public GoogleControlador(AutenticacionGoogle google, AutenticacionControlador auth, GestionCuenta cuentas) {
        this.google = google;
        this.auth = auth;
        this.cuentas = cuentas;
    }

    @PostMapping("/auth/google/desafio")
    ResponseEntity<DesafioRespuesta> desafio(@RequestBody DesafioSolicitud datos,
            @AuthenticationPrincipal IdentidadAutenticada actor, HttpServletRequest req) {
        var desafio = google.desafio(datos.intencion(), usuario(actor), sesion(actor), datos.contrasenaActual(),
                datos.proposito(), req.getRemoteAddr());
        var cookie = ResponseCookie.from(COOKIE, desafio.navegador()).httpOnly(true).secure(true)
                .sameSite("Strict").path("/").maxAge(cuentas.politica().desafioGoogle()).build();
        return ResponseEntity.status(201).cacheControl(CacheControl.noStore())
                .header(HttpHeaders.SET_COOKIE, cookie.toString())
                .body(new DesafioRespuesta(desafio.intentoId(), desafio.nonce(),
                        cuentas.politica().desafioGoogle().toSeconds()));
    }

    @PostMapping("/auth/google")
    ResponseEntity<?> confirmar(@RequestBody Confirmacion datos, @CookieValue(name=COOKIE, required=false) String cookie,
            @AuthenticationPrincipal IdentidadAutenticada actor, HttpServletRequest req) {
        var resultado = google.confirmar(datos.intentoId(), cookie, datos.credential(), usuario(actor),
                sesion(actor), req.getRemoteAddr());
        if (resultado.acceso() != null) return auth.responderLogin(resultado.acceso());
        if (resultado.prueba() != null) return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new PruebaRespuesta(resultado.prueba()));
        return ResponseEntity.status(resultado.alta() ? 201 : 204).cacheControl(CacheControl.noStore()).build();
    }

    @DeleteMapping("/cuenta/google")
    ResponseEntity<Void> desvincular(@AuthenticationPrincipal IdentidadAutenticada actor,
            @RequestBody Desvinculacion datos, HttpServletRequest req) {
        google.desvincular(actor.usuarioId(), datos.contrasenaActual(), req.getRemoteAddr());
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore())
                .header(HttpHeaders.SET_COOKIE, auth.eliminarCookie().toString()).build();
    }

    @ExceptionHandler({CredencialesInvalidasException.class, DatoRegistroInvalidoException.class})
    ResponseEntity<RespuestaError> invalida() {
        return ErroresCuentaControlador.respuesta(403, "ACCESO_DENEGADO", "No se pudo autorizar esta operación.");
    }

    private static UUID usuario(IdentidadAutenticada actor) { return actor == null ? null : actor.usuarioId(); }
    private static UUID sesion(IdentidadAutenticada actor) { return actor == null ? null : actor.sesionId(); }

    record DesafioSolicitud(Intencion intencion, String contrasenaActual, String proposito) {
        @Override public String toString() { return "DesafioSolicitud[protegida]"; }
    }
    record DesafioRespuesta(UUID intentoId, String nonce, long vigenciaSegundos) {
        @Override public String toString() { return "DesafioRespuesta[protegida]"; }
    }
    record Confirmacion(UUID intentoId, String credential) {
        @Override public String toString() { return "ConfirmacionGoogle[protegida]"; }
    }
    record Desvinculacion(String contrasenaActual) {
        @Override public String toString() { return "Desvinculacion[protegida]"; }
    }
    record PruebaRespuesta(String prueba) {
        @Override public String toString() { return "PruebaRespuesta[protegida]"; }
    }
}
