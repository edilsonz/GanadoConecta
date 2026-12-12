package pe.ganadoconecta.modulos.reportes.aplicacion;

import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import pe.ganadoconecta.modulos.reportes.aplicacion.ConsultarReportesGanaderos.Periodo;
import pe.ganadoconecta.modulos.reportes.aplicacion.ConsultarReportesGanaderos.Reporte;

public final class ExportarReporte {
    public enum Formato { PDF, XLSX }
    public interface Generador {
        byte[] generar(Reporte reporte, Periodo periodo, Instant generado, Formato formato) throws IOException;
    }

    private final ConsultarReportesGanaderos consulta;
    private final Generador generador;
    private final Clock reloj;

    public ExportarReporte(ConsultarReportesGanaderos consulta, Generador generador, Clock reloj) {
        this.consulta = consulta;
        this.generador = generador;
        this.reloj = reloj;
    }

    public byte[] ejecutar(UUID actor, UUID ganaderia, UUID animal, Periodo periodo, Formato formato) throws IOException {
        return generador.generar(consulta.ejecutar(actor, ganaderia, animal, periodo), periodo, reloj.instant(), formato);
    }
}
