package pe.ganadoconecta.modulos.identidad.adaptadores.entrada.http;

import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import pe.ganadoconecta.modulos.catalogo.adaptadores.entrada.http.ModeracionControlador;
import pe.ganadoconecta.modulos.identidad.aplicacion.CredencialesInvalidasException;
import pe.ganadoconecta.modulos.identidad.aplicacion.ErrorCuenta;
import pe.ganadoconecta.modulos.identidad.dominio.DatoRegistroInvalidoException;

@RestControllerAdvice(assignableTypes = { CuentasControlador.class,
        RegistroUsuarioControlador.class, AutenticacionControlador.class, GoogleControlador.class,
        AdministracionControlador.class, ModeracionControlador.class })
public class ErroresCuentaControlador {
    private static final Logger LOG = LoggerFactory.getLogger(ErroresCuentaControlador.class);
    @ExceptionHandler(ErrorCuenta.class)
    ResponseEntity<RespuestaError> manejar(ErrorCuenta error) {
        return switch (error.tipo()) {
            case DATOS -> respuesta(422, "DATOS_INVALIDOS", "Revisa los datos enviados.");
            case ENLACE -> respuesta(400, "ENLACE_INVALIDO", "El enlace es inválido, venció o ya fue utilizado.");
            case ACCESO -> respuesta(403, "ACCESO_DENEGADO", "No se pudo autorizar esta operación.");
            case PENDIENTE -> respuesta(403, "CORREO_PENDIENTE", "Verifica tu correo para continuar.");
            case ALTA_CERRADA -> respuesta(403, "REGISTRO_CERRADO", "El registro está deshabilitado.");
            case CORREO_ENTORNO -> respuesta(422, "CORREO_ENTORNO_PRUEBA",
                    "Usa una dirección .invalid o autorizada en Mailpit local.");
            case CLAVE_ACTUAL_INCORRECTA -> respuesta(403, "CLAVE_ACTUAL_INCORRECTA", "La contraseña actual es incorrecta.");
            case CLAVE_LOCAL_REQUERIDA -> respuesta(403, "CLAVE_LOCAL_REQUERIDA",
                    "Configura una contraseña en Mi cuenta para confirmar esta acción.");
            case PRUEBA_ADMIN_REQUERIDA -> respuesta(403, "PRUEBA_ADMIN_REQUERIDA",
                    "Confirma de nuevo la acción con tu contraseña actual.");
            case GOOGLE_TIEMPO_AUSENTE, GOOGLE_TIEMPO_ANTIGUO, GOOGLE_TIEMPO_INVALIDO -> {
                LOG.info("Reautenticación Google rechazada por {}", error.tipo());
                yield respuesta(403, "GOOGLE_REAUTENTICACION_NECESARIA",
                        "Google no acreditó un inicio reciente. Para la primera contraseña puedes usar el correo verificado si está habilitado.");
            }
            case CONFLICTO -> respuesta(409, "CUENTA_NO_DISPONIBLE", "No se pudo completar la operación.");
            case LIMITE -> respuesta(429, "LIMITE_SOLICITUDES", "Intenta de nuevo más tarde.",
                    error.reintentoEnSegundos());
            case INDISPONIBLE -> respuesta(503, "CUENTA_SERVICIO_NO_DISPONIBLE", "El servicio no está disponible.");
        };
    }

    @ExceptionHandler(DataAccessException.class)
    ResponseEntity<RespuestaError> persistencia() {
        return respuesta(503, "CUENTA_SERVICIO_NO_DISPONIBLE", "El servicio no está disponible.");
    }

    static ResponseEntity<RespuestaError> respuesta(int status, String codigo, String mensaje) {
        return respuesta(status, codigo, mensaje, 0);
    }

    private static ResponseEntity<RespuestaError> respuesta(int status, String codigo, String mensaje,
            long reintentoEnSegundos) {
        var builder = ResponseEntity.status(status).cacheControl(CacheControl.noStore());
        if (reintentoEnSegundos > 0) builder.header(HttpHeaders.RETRY_AFTER, Long.toString(reintentoEnSegundos));
        return builder.body(new RespuestaError(codigo, mensaje, Map.of(), UUID.randomUUID().toString()));
    }
}
