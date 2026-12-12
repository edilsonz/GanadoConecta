package pe.ganadoconecta.modulos.identidad.adaptadores.entrada.http;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.dao.DataAccessException;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import pe.ganadoconecta.modulos.identidad.aplicacion.ConsultarAdministracion;
import pe.ganadoconecta.modulos.identidad.aplicacion.ConsultarAdministracion.*;
import pe.ganadoconecta.modulos.identidad.aplicacion.ReautenticacionAdministrativa.Autorizacion;

@RestController
@RequestMapping("/api/v1/administracion")
@Profile("postgres")
public class AdministracionControlador {
    private final ConsultarAdministracion consulta;

    AdministracionControlador(ConsultarAdministracion consulta) { this.consulta = consulta; }

    @GetMapping("/acceso")
    ResponseEntity<Map<String, Boolean>> acceso(@AuthenticationPrincipal IdentidadAutenticada identidad) {
        return respuesta(200, Map.of("permitido", consulta.acceso(identidad.usuarioId(), identidad.sesionId())));
    }

    @GetMapping("/usuarios")
    ResponseEntity<Pagina> usuarios(@AuthenticationPrincipal IdentidadAutenticada identidad,
            @RequestParam(required = false) String buscar, @RequestParam(required = false) Estado estado,
            @RequestParam(required = false) UUID cursor, @RequestParam MultiValueMap<String, String> parametros) {
        if (!Set.of("buscar", "estado", "cursor").containsAll(parametros.keySet())
                || parametros.values().stream().anyMatch(v -> v.size() != 1)) throw new IllegalArgumentException();
        return respuesta(200, consulta.usuarios(identidad.usuarioId(), identidad.sesionId(), Filtro.de(buscar, estado, cursor)));
    }

    @GetMapping("/estadisticas")
    ResponseEntity<Estadisticas> estadisticas(@AuthenticationPrincipal IdentidadAutenticada identidad) {
        return respuesta(200, consulta.estadisticas(identidad.usuarioId(), identidad.sesionId()));
    }

    @PostMapping("/usuarios/{usuarioId}/acciones/reautenticacion")
    ResponseEntity<Autorizacion> reautenticar(@PathVariable UUID usuarioId, @RequestBody SolicitudReautenticacion datos,
            @RequestParam MultiValueMap<String, String> parametros, @AuthenticationPrincipal IdentidadAutenticada identidad,
            HttpServletRequest solicitud) {
        if (!parametros.isEmpty()) throw new IllegalArgumentException();
        return respuesta(200, consulta.reautenticar(identidad.usuarioId(), identidad.sesionId(), usuarioId,
                new Cambio(datos.accion(), datos.motivo()), datos.contrasenaActual(), solicitud.getRemoteAddr()));
    }

    @PostMapping("/usuarios/{usuarioId}/acciones")
    ResponseEntity<Void> cambiar(@PathVariable UUID usuarioId, @RequestBody CambioAutorizado cambio,
            @RequestParam MultiValueMap<String, String> parametros,
            @AuthenticationPrincipal IdentidadAutenticada identidad) {
        if (!parametros.isEmpty()) throw new IllegalArgumentException();
        consulta.cambiar(identidad.usuarioId(), identidad.sesionId(), usuarioId,
                new Cambio(cambio.accion(), cambio.motivo()), cambio.autorizacion());
        return respuesta(204, null);
    }

    @GetMapping("/acciones")
    ResponseEntity<List<AccionAplicada>> historial(@RequestParam(required=false) Long antesDe,
            @RequestParam MultiValueMap<String, String> parametros,
            @AuthenticationPrincipal IdentidadAutenticada identidad) {
        if (!Set.of("antesDe").containsAll(parametros.keySet())
                || parametros.values().stream().anyMatch(v -> v.size() != 1)) throw new IllegalArgumentException();
        return respuesta(200, consulta.historial(identidad.usuarioId(), identidad.sesionId(), antesDe));
    }

    record SolicitudReautenticacion(Accion accion, String motivo, String contrasenaActual) {
        @Override public String toString() { return "SolicitudReautenticacion[PROTEGIDA]"; }
    }

    record CambioAutorizado(Accion accion, String motivo, String autorizacion) {
        @Override public String toString() { return "CambioAutorizado[PROTEGIDO]"; }
    }

    @ExceptionHandler(CambioNoDisponible.class)
    ResponseEntity<Void> conflicto() { return respuesta(409, null); }

    @ExceptionHandler(AccesoDenegado.class)
    ResponseEntity<Void> denegado() { return respuesta(403, null); }

    @ExceptionHandler({IllegalArgumentException.class, MethodArgumentTypeMismatchException.class})
    ResponseEntity<Void> invalido() { return respuesta(400, null); }

    @ExceptionHandler(DataAccessException.class)
    ResponseEntity<Void> servicio() { return respuesta(503, null); }

    private static <T> ResponseEntity<T> respuesta(int estado, T datos) {
        return ResponseEntity.status(estado).cacheControl(CacheControl.noStore()).body(datos);
    }
}
