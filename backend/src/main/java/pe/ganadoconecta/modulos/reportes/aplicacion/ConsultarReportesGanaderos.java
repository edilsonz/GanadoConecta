package pe.ganadoconecta.modulos.reportes.aplicacion;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import pe.ganadoconecta.modulos.ganado.aplicacion.AutorizarLecturaGanaderia;
import pe.ganadoconecta.modulos.identidad.aplicacion.AccesoGanaderiaDenegadoException;

public final class ConsultarReportesGanaderos {
    public record Periodo(LocalDate desde, LocalDate hasta) {
        public Periodo {
            if (desde == null || hasta == null || desde.isAfter(hasta)) throw new IllegalArgumentException();
        }
    }

    public record EventosPorTipo(String tipo, long total) {}
    public record Sanidad(long total, List<EventosPorTipo> porTipo) {}
    public record Reproduccion(long montas, long inseminaciones, long evaluaciones, long confirmadas,
            long noConfirmadas, long indeterminadas, long partos, long crias) {}
    public record Medicion(UUID id, LocalDate fecha, BigDecimal kilos, BigDecimal variacion) {}
    public record Peso(long total, Medicion ultimo, List<Medicion> mediciones) {}
    public record Inventario(long total, long activos, long vendidos, List<EventosPorTipo> categorias) {}
    public record Actividades(long total, long campanas, List<EventosPorTipo> estados,
            List<EventosPorTipo> estadosCampanas) {}
    public record Reporte(Sanidad sanidad, Reproduccion reproduccion, Peso peso, Inventario inventario,
            Actividades actividades, String ganaderia, String animal) {}
    public record AnimalConPeso(UUID animalId, String nombre, String areteFrente) {}
    public record Resumen(long totalBovinos, long activos, long vendidos, List<EventosPorTipo> categorias,
            boolean tieneSanidad, AnimalConPeso animalConPeso, long actividadesAbiertas,
            long actividadesPrioritarias, long campanasAbiertas) {}

    public interface Repositorio {
        Optional<Reporte> consultar(UUID ganaderia, UUID animal, Periodo periodo);
        Resumen resumir(UUID ganaderia);
    }

    private final AutorizarLecturaGanaderia autorizar;
    private final Repositorio repositorio;

    public ConsultarReportesGanaderos(AutorizarLecturaGanaderia autorizar, Repositorio repositorio) {
        this.autorizar = autorizar;
        this.repositorio = repositorio;
    }

    public Reporte ejecutar(UUID actor, UUID ganaderia, UUID animal, Periodo periodo) {
        autorizar.autorizar(actor, ganaderia);
        return repositorio.consultar(ganaderia, animal, periodo).orElseThrow(AccesoGanaderiaDenegadoException::new);
    }

    public Resumen resumir(UUID actor, UUID ganaderia) {
        autorizar.autorizar(actor, ganaderia);
        return repositorio.resumir(ganaderia);
    }
}
