package pe.ganadoconecta.modulos.analisis.aplicacion;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Semaphore;
import pe.ganadoconecta.modulos.identidad.aplicacion.RepositorioSesiones;
import pe.ganadoconecta.modulos.identidad.aplicacion.SesionNoValidaException;
import pe.ganadoconecta.modulos.reportes.aplicacion.ConsultarReportesGanaderos.Periodo;

public final class ConsultarAsistente {
    public enum Tema { PESO, SANIDAD, REPRODUCCION, AGENDA, INVENTARIO }
    public enum Tipo { ULTIMO_PESAJE, PAREJA_PESAJES, VARIACION, SANIDAD, REPRODUCCION, AGENDA, INVENTARIO }
    public enum Estado { RESPUESTA, INSUFICIENTE }
    public enum Estilo { REGISTROS, DIRECTO }
    public enum Seguimiento { PESAJE_CONFIRMADO }
    public record Solicitud(String pregunta, Tema tema, LocalDate desde, LocalDate hasta, UUID animalId,
            Seguimiento seguimiento) {
        public Solicitud(String pregunta, Tema tema, LocalDate desde, LocalDate hasta, UUID animalId) {
            this(pregunta, tema, desde, hasta, animalId, null);
        }
        @Override public String toString() { return "Solicitud[datos protegidos]"; }
    }
    public record Fuente(UUID registroId, String tipo, LocalDate fecha) {}
    public record Medicion(LocalDate fecha, BigDecimal kilos) {}
    public record Pesaje(Medicion ultimo, Medicion anterior, BigDecimal variacionKilos) {}
    public record Evidencia(Tipo tipo, String texto, List<Fuente> fuentes, Pesaje pesaje) {
        public Evidencia(Tipo tipo, String texto, List<Fuente> fuentes) {
            this(tipo, texto, fuentes, null);
        }
    }
    public record Hecho(String id, Tipo tipo, String texto) {}
    public record Seleccion(Estado estado, Estilo estilo, List<String> referencias) {}
    public record Respuesta(Estado estado, String texto, List<Fuente> fuentes, Seguimiento seguimiento, String origen,
            Pesaje pesaje) {}
    private static final Respuesta FUERA_DE_ALCANCE = new Respuesta(Estado.INSUFICIENTE,
            "Consulta sobre el animal, tema y período seleccionados. Para otra ficha cambia la selección del análisis.",
            List.of(), null, null, null);

    public interface Datos {
        String autorizar(UUID actor, UUID ganaderia, UUID animal);
        List<Evidencia> recuperar(UUID actor, UUID ganaderia, UUID animal, Tema tema, Periodo periodo);
    }

    public interface Motor {
        Seleccion inferir(String pregunta, List<Hecho> hechos);
    }

    public static final class Indisponible extends RuntimeException {}
    public static final class Ocupado extends RuntimeException {}

    private static final Respuesta INSUFICIENTE = new Respuesta(Estado.INSUFICIENTE,
            "No hay información suficiente para responder con los registros seleccionados.", List.of(), null, null, null);
    private final Datos datos;
    private final Motor motor;
    private final RepositorioSesiones sesiones;
    private final Clock reloj;
    private final Semaphore concurrencia = new Semaphore(1);

    public ConsultarAsistente(Datos datos, Motor motor, RepositorioSesiones sesiones, Clock reloj) {
        this.datos = datos;
        this.motor = motor;
        this.sesiones = sesiones;
        this.reloj = reloj;
    }

    public Respuesta ejecutar(UUID actor, UUID sesion, UUID ganaderia, Solicitud solicitud) {
        String pregunta = validar(solicitud);
        UUID animal = solicitud.animalId();
        var periodo = new Periodo(solicitud.desde(), solicitud.hasta());
        String nombre = verificarAcceso(actor, sesion, ganaderia, animal);
        String preguntaAcotada = AlcanceAsistente.acotar(pregunta, solicitud.tema(), nombre, solicitud.seguimiento());
        if (preguntaAcotada == null) return FUERA_DE_ALCANCE;
        if (solicitud.tema() == Tema.INVENTARIO) {
            var conteo = datos.recuperar(actor, ganaderia, animal, Tema.INVENTARIO, periodo);
            verificarAcceso(actor, sesion, ganaderia, animal);
            if (conteo.isEmpty()) return INSUFICIENTE;
            var resumen = conteo.getFirst();
            return new Respuesta(Estado.RESPUESTA, resumen.texto(), resumen.fuentes(), null, "REGISTROS", null);
        }
        if (!concurrencia.tryAcquire()) throw new Ocupado();
        try {
            var evidencias = datos.recuperar(actor, ganaderia, animal, solicitud.tema(), periodo);
            if (evidencias.isEmpty()) return INSUFICIENTE;
            var porReferencia = new LinkedHashMap<String, Evidencia>();
            for (Evidencia evidencia : evidencias) porReferencia.put("H" + (porReferencia.size() + 1), evidencia);
            var hechos = porReferencia.entrySet().stream()
                    .map(item -> new Hecho(item.getKey(), item.getValue().tipo(), item.getValue().texto())).toList();
            Tipo requerida = tipoPeso(preguntaAcotada, solicitud.tema());
            if (requerida != null && evidencias.stream().noneMatch(e -> e.tipo() == requerida)) return INSUFICIENTE;
            return fundamentar(motor.inferir(preguntaAcotada, hechos), porReferencia, requerida);
        } finally {
            concurrencia.release();
            verificarAcceso(actor, sesion, ganaderia, animal);
        }
    }

    private String verificarAcceso(UUID actor, UUID sesion, UUID ganaderia, UUID animal) {
        if (!sesiones.estaVigente(sesion, actor, reloj.instant())) throw new SesionNoValidaException();
        return datos.autorizar(actor, ganaderia, animal);
    }

    private static String validar(Solicitud entrada) {
        if (entrada == null || entrada.tema() == null || entrada.pregunta() == null
                || (entrada.tema() != Tema.AGENDA && entrada.tema() != Tema.INVENTARIO && entrada.animalId() == null)
                || (entrada.tema() == Tema.INVENTARIO && entrada.animalId() != null)
                || (entrada.seguimiento() != null && entrada.tema() != Tema.PESO)
                || (entrada.animalId() != null && (entrada.animalId().version() != 4 || entrada.animalId().variant() != 2))) {
            throw new IllegalArgumentException();
        }
        String pregunta = entrada.pregunta().strip();
        if (pregunta.isBlank() || pregunta.codePointCount(0, pregunta.length()) > 400
                || pregunta.codePoints().anyMatch(Character::isISOControl)) throw new IllegalArgumentException();
        return pregunta;
    }

    private static Tipo tipoPeso(String pregunta, Tema tema) {
        if (tema != Tema.PESO) return null;
        if (pregunta.contains("cambió")) return Tipo.VARIACION;
        if (pregunta.contains("dos últimos")) return Tipo.PAREJA_PESAJES;
        return Tipo.ULTIMO_PESAJE;
    }

    private static Respuesta fundamentar(Seleccion seleccion, LinkedHashMap<String, Evidencia> hechos, Tipo requerida) {
        if (seleccion == null || seleccion.estado() == null || seleccion.estilo() == null
                || seleccion.referencias() == null) throw new Indisponible();
        var ids = seleccion.referencias();
        if (ids.size() > hechos.size() || ids.stream().distinct().count() != ids.size()
                || ids.stream().anyMatch(id -> !hechos.containsKey(id))
                || ids.isEmpty() != (seleccion.estado() == Estado.INSUFICIENTE)) throw new Indisponible();
        if (ids.isEmpty()) return INSUFICIENTE;
        var elegidos = ids.stream().map(hechos::get).toList();
        if (requerida != null && (elegidos.size() != 1 || elegidos.getFirst().tipo() != requerida)) throw new Indisponible();
        var frases = elegidos.stream().map(Evidencia::texto).toList();
        var fuentes = elegidos.stream().flatMap(e -> e.fuentes().stream()).distinct().toList();
        String inicio = seleccion.estilo() == Estilo.REGISTROS ? "Según los registros confirmados: " : "";
        Seguimiento seguimiento = elegidos.stream().allMatch(e -> switch (e.tipo()) {
            case ULTIMO_PESAJE, PAREJA_PESAJES, VARIACION -> true;
            default -> false;
        }) ? Seguimiento.PESAJE_CONFIRMADO : null;
        return new Respuesta(Estado.RESPUESTA, inicio + String.join(" ", frases), fuentes, seguimiento, "MODELO_LOCAL",
                requerida == null ? null : elegidos.getFirst().pesaje());
    }
}
