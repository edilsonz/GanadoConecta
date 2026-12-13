package pe.ganadoconecta.modulos.reportes.adaptadores.entrada.http;

import java.io.IOException;
import java.time.LocalDate;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.dao.DataAccessException;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.MediaType;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import pe.ganadoconecta.modulos.identidad.adaptadores.entrada.http.IdentidadAutenticada;
import pe.ganadoconecta.modulos.identidad.aplicacion.AccesoGanaderiaDenegadoException;
import pe.ganadoconecta.modulos.identidad.aplicacion.PersistenciaIdentidadException;
import pe.ganadoconecta.modulos.reportes.aplicacion.ConsultarReportesGanaderos;
import pe.ganadoconecta.modulos.reportes.aplicacion.ExportarReporte;
import pe.ganadoconecta.modulos.reportes.aplicacion.ConsultarReportesGanaderos.Periodo;
import pe.ganadoconecta.modulos.reportes.aplicacion.ConsultarReportesGanaderos.Reporte;
import pe.ganadoconecta.modulos.reportes.aplicacion.ConsultarReportesGanaderos.Resumen;

@RestController
@RequestMapping("/api/v1/ganaderias/{ganaderiaId}/reportes")
@Profile("postgres")
class ReportesControlador {
    private final ConsultarReportesGanaderos consulta;

    private final ExportarReporte exportar;

    ReportesControlador(ConsultarReportesGanaderos consulta, ExportarReporte exportar) {
        this.consulta = consulta;
        this.exportar = exportar;
    }

    @GetMapping("/resumen")
    ResponseEntity<Resumen> resumen(@PathVariable UUID ganaderiaId,
            @RequestParam MultiValueMap<String, String> parametros,
            @AuthenticationPrincipal IdentidadAutenticada identidad) {
        if (!parametros.isEmpty()) throw new IllegalArgumentException();
        return respuesta(200, consulta.resumir(identidad.usuarioId(), ganaderiaId));
    }

    @GetMapping
    ResponseEntity<Reporte> reporte(@PathVariable UUID ganaderiaId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate desde,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate hasta,
            @RequestParam(required = false) UUID animalId,
            @RequestParam MultiValueMap<String, String> parametros,
            @AuthenticationPrincipal IdentidadAutenticada identidad) {
        validarFiltros(parametros);
        return respuesta(200, consulta.ejecutar(identidad.usuarioId(), ganaderiaId, animalId, new Periodo(desde, hasta)));
    }

    @GetMapping("/exportaciones/{formato}")
    ResponseEntity<byte[]> descargar(@PathVariable UUID ganaderiaId, @PathVariable String formato,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate desde,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate hasta,
            @RequestParam(required=false) UUID animalId, @RequestParam MultiValueMap<String,String> parametros,
            @AuthenticationPrincipal IdentidadAutenticada identidad) throws IOException {
        validarFiltros(parametros);
        var tipo = switch (formato) {
            case "pdf" -> ExportarReporte.Formato.PDF;
            case "xlsx" -> ExportarReporte.Formato.XLSX;
            default -> throw new IllegalArgumentException();
        };
        var datos = exportar.ejecutar(identidad.usuarioId(), ganaderiaId, animalId, new Periodo(desde,hasta), tipo);
        var mime = tipo == ExportarReporte.Formato.PDF ? MediaType.APPLICATION_PDF
                : MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate()).contentType(mime)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                        .filename("GanadoConecta-reporte-" + desde + "-" + hasta + "." + formato).build().toString())
                .body(datos);
    }

    private static void validarFiltros(MultiValueMap<String, String> parametros) {
        if (!Set.of("desde", "hasta", "animalId").containsAll(parametros.keySet())
                || parametros.values().stream().anyMatch(valores -> valores.size() != 1)) {
            throw new IllegalArgumentException();
        }
    }

    @ExceptionHandler(AccesoGanaderiaDenegadoException.class)
    ResponseEntity<Void> denegado() { return respuesta(403, null); }

    @ExceptionHandler({IllegalArgumentException.class, MethodArgumentTypeMismatchException.class,
            MissingServletRequestParameterException.class})
    ResponseEntity<Void> invalido() { return respuesta(400, null); }

    @ExceptionHandler({DataAccessException.class, PersistenciaIdentidadException.class, IOException.class})
    ResponseEntity<Void> servicio() { return respuesta(503, null); }

    private static <T> ResponseEntity<T> respuesta(int estado, T datos) {
        return ResponseEntity.status(estado).cacheControl(CacheControl.noStore()).body(datos);
    }
}
