package pe.ganadoconecta.modulos.ganado.adaptadores.entrada.http;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.databind.exc.UnrecognizedPropertyException;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Profile;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.transaction.TransactionException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import pe.ganadoconecta.modulos.ganado.aplicacion.AnimalNoEncontradoException;
import pe.ganadoconecta.modulos.ganado.aplicacion.ConflictoRegistroAnimalException;
import pe.ganadoconecta.modulos.ganado.aplicacion.ConsultaAnimalesInvalidaException;
import pe.ganadoconecta.modulos.ganado.aplicacion.ContratoOperacionInvalidoException;
import pe.ganadoconecta.modulos.ganado.aplicacion.PersistenciaAnimalException;
import pe.ganadoconecta.modulos.ganado.dominio.DatoAnimalInvalidoException;
import pe.ganadoconecta.modulos.identidad.aplicacion.AccesoGanaderiaDenegadoException;
import pe.ganadoconecta.modulos.identidad.aplicacion.PersistenciaGanaderiaException;
import pe.ganadoconecta.modulos.identidad.aplicacion.PersistenciaIdentidadException;

@RestControllerAdvice(assignableTypes = {
        AnimalesControlador.class, ConsultasAnimalesControlador.class, GestionFichaControlador.class})
@Profile("postgres")
public class ErroresAnimalesControlador {
    private static final Logger LOGGER = LoggerFactory.getLogger(
            ErroresAnimalesControlador.class);

    @ExceptionHandler(pe.ganadoconecta.modulos.ganado.aplicacion.GestionFichaAnimal.Fallo.class)
    ResponseEntity<RespuestaErrorAnimal> falloFicha(
            pe.ganadoconecta.modulos.ganado.aplicacion.GestionFichaAnimal.Fallo fallo) {
        return switch (fallo.motivo()) {
            case VERSION -> respuesta(HttpStatus.CONFLICT, "VERSION_INCOMPATIBLE",
                    "La ficha cambió desde que la abriste. Revisa la versión actual.", Map.of());
            case FOTO_INVALIDA -> respuesta(HttpStatus.UNPROCESSABLE_ENTITY, "FOTO_INVALIDA",
                    "La imagen debe ser JPEG o PNG y cumplir los límites de tamaño.", Map.of());
            case LIMITE_FOTOS -> respuesta(HttpStatus.CONFLICT, "LIMITE_FOTOS",
                    "La ficha ya tiene cinco fotografías.", Map.of());
            case ALMACEN -> respuesta(HttpStatus.SERVICE_UNAVAILABLE, "RECURSO_NO_DISPONIBLE",
                    "El recurso privado no está disponible.", Map.of());
        };
    }

    @ExceptionHandler(DatoAnimalInvalidoException.class)
    ResponseEntity<RespuestaErrorAnimal> datoInvalido(
            DatoAnimalInvalidoException exception) {
        return respuesta(HttpStatus.UNPROCESSABLE_ENTITY, "DATOS_INVALIDOS",
                "Revise los datos enviados.",
                Map.of(exception.campo(), "El campo no es válido."));
    }

    @ExceptionHandler(ContratoOperacionInvalidoException.class)
    ResponseEntity<RespuestaErrorAnimal> contratoInvalido(
            ContratoOperacionInvalidoException exception) {
        if ("schemaVersion".equals(exception.campo())) {
            return respuesta(HttpStatus.UNPROCESSABLE_ENTITY,
                    "ESQUEMA_NO_SOPORTADO", "La versión del esquema no es compatible.",
                    Map.of("schemaVersion", "La versión no está soportada."));
        }
        if ("baseVersion".equals(exception.campo())) {
            return respuesta(HttpStatus.CONFLICT, "VERSION_INCOMPATIBLE",
                    "La versión base no es compatible.", Map.of());
        }
        return respuesta(HttpStatus.UNPROCESSABLE_ENTITY, "DATOS_INVALIDOS",
                "Revise los datos enviados.",
                Map.of(exception.campo(), "El campo no es válido."));
    }

    @ExceptionHandler(ConflictoRegistroAnimalException.class)
    ResponseEntity<RespuestaErrorAnimal> conflicto() {
        return respuesta(HttpStatus.CONFLICT, "CONFLICTO",
                "La operación entra en conflicto con un registro existente.", Map.of());
    }

    @ExceptionHandler(AccesoGanaderiaDenegadoException.class)
    ResponseEntity<RespuestaErrorAnimal> accesoDenegado(
            AccesoGanaderiaDenegadoException exception) {
        String codigo = switch (exception.motivo()) {
            case MEMBRESIA_REVOCADA -> "MEMBRESIA_REVOCADA";
            case ROL_INSUFICIENTE -> "ROL_INSUFICIENTE";
            case ACCESO_DENEGADO -> "ACCESO_GANADERIA_DENEGADO";
        };
        return respuesta(HttpStatus.FORBIDDEN, codigo,
                "No tiene acceso a los animales de esta ganadería.", Map.of());
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    ResponseEntity<RespuestaErrorAnimal> identificadorRutaInvalido() {
        return respuesta(HttpStatus.BAD_REQUEST, "SOLICITUD_INVALIDA",
                "La solicitud no tiene un identificador válido.", Map.of());
    }

    @ExceptionHandler(ConsultaAnimalesInvalidaException.class)
    ResponseEntity<RespuestaErrorAnimal> consultaInvalida() {
        return respuesta(HttpStatus.BAD_REQUEST, "SOLICITUD_INVALIDA",
                "Los parámetros de consulta no son válidos.", Map.of());
    }

    @ExceptionHandler(AnimalNoEncontradoException.class)
    ResponseEntity<RespuestaErrorAnimal> animalNoEncontrado() {
        return respuesta(HttpStatus.NOT_FOUND, "ANIMAL_NO_ENCONTRADO",
                "No se encontró el animal solicitado.", Map.of());
    }

    @ExceptionHandler(SolicitudAnimalHttpInvalidaException.class)
    ResponseEntity<RespuestaErrorAnimal> parametrosNoAdmitidos() {
        return respuesta(HttpStatus.BAD_REQUEST, "SOLICITUD_INVALIDA",
                "La solicitud contiene parámetros no admitidos.", Map.of());
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<RespuestaErrorAnimal> cuerpoInvalido(
            HttpMessageNotReadableException exception) {
        UnrecognizedPropertyException desconocido = buscarCausa(
                exception, UnrecognizedPropertyException.class);
        if (desconocido != null) {
            return respuesta(HttpStatus.UNPROCESSABLE_ENTITY, "CAMPO_NO_ADMITIDO",
                    "La solicitud contiene campos no admitidos.",
                    Map.of(desconocido.getPropertyName(), "Este campo no está permitido."));
        }
        return respuesta(HttpStatus.BAD_REQUEST, "SOLICITUD_INVALIDA",
                "La solicitud no tiene un formato JSON válido.", Map.of());
    }

    @ExceptionHandler({PersistenciaAnimalException.class,
            PersistenciaGanaderiaException.class, PersistenciaIdentidadException.class,
            TransactionException.class, org.springframework.dao.DataAccessException.class})
    ResponseEntity<RespuestaErrorAnimal> persistenciaNoDisponible() {
        String correlacionId = UUID.randomUUID().toString();
        LOGGER.error("Fallo de persistencia de animales; correlacionId={}",
                correlacionId);
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .cacheControl(CacheControl.noStore())
                .body(new RespuestaErrorAnimal("REGISTRO_ANIMAL_NO_DISPONIBLE",
                        "No fue posible procesar la solicitud de animales.",
                        Map.of(), correlacionId));
    }

    private ResponseEntity<RespuestaErrorAnimal> respuesta(HttpStatus estado,
            String codigo, String mensaje, Map<String, String> errores) {
        return ResponseEntity.status(estado)
                .cacheControl(CacheControl.noStore())
                .body(new RespuestaErrorAnimal(codigo, mensaje, errores,
                        UUID.randomUUID().toString()));
    }

    private static <T extends Throwable> T buscarCausa(Throwable error, Class<T> tipo) {
        Throwable actual = error;
        while (actual != null) {
            if (tipo.isInstance(actual)) {
                return tipo.cast(actual);
            }
            actual = actual.getCause();
        }
        return null;
    }

    @JsonInclude(JsonInclude.Include.NON_EMPTY)
    record RespuestaErrorAnimal(
            String codigo,
            String mensajeSeguro,
            Map<String, String> erroresPorCampo,
            String correlacionId) {
    }
}
