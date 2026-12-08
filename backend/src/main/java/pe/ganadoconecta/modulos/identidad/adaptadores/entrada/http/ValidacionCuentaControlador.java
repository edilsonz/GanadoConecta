package pe.ganadoconecta.modulos.identidad.adaptadores.entrada.http;

import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import pe.ganadoconecta.modulos.identidad.aplicacion.CredencialesInvalidasException;
import pe.ganadoconecta.modulos.identidad.dominio.DatoRegistroInvalidoException;

@RestControllerAdvice(assignableTypes = CuentasControlador.class)
public class ValidacionCuentaControlador {
    @ExceptionHandler({DatoRegistroInvalidoException.class, HttpMessageNotReadableException.class})
    ResponseEntity<RespuestaError> datos() {
        return ErroresCuentaControlador.respuesta(422, "DATOS_INVALIDOS", "Revisa los datos enviados.");
    }

    @ExceptionHandler(CredencialesInvalidasException.class)
    ResponseEntity<RespuestaError> credenciales() {
        return ErroresCuentaControlador.respuesta(401, "AUTENTICACION_REQUERIDA", "Se requiere una sesión válida.");
    }
}
