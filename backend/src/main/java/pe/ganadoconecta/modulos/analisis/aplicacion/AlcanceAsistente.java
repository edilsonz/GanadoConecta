package pe.ganadoconecta.modulos.analisis.aplicacion;

import java.text.Normalizer;
import java.util.Locale;
import java.util.regex.Pattern;
import pe.ganadoconecta.modulos.analisis.aplicacion.ConsultarAsistente.Tema;

final class AlcanceAsistente {
    private static final Pattern VARIACION = Pattern.compile(
            "cuanto (cambio|vario) (el |su )?peso( entre (los |sus )?ultimos (pesajes|pesos))?");
    private static final Pattern DOS_PESAJES = Pattern.compile(
            "cuales (fueron|son) (los |sus )?(dos )?ultimos (pesajes|pesos)( registrados)?");
    private static final Pattern ULTIMO_PESAJE = Pattern.compile(
            "cuanto pesa|cual (fue|es) (el |su )?ultimo (pesaje|peso)( registrado)?|y su peso");
    private static final Pattern SANIDAD = Pattern.compile(
            "que (registros sanitarios|eventos sanitarios)"
            + "( constan| hay| tiene registrados| tiene registradas| tiene)?");
    private static final Pattern REPRODUCCION = Pattern.compile(
            "que (registros|eventos) reproductivos( constan| hay| tiene registrados| tiene)?");
    private static final Pattern AGENDA = Pattern.compile(
            "que (actividades|tareas) pendientes( tengo| tiene| hay| constan)?");

    private AlcanceAsistente() {}

    static String acotar(String pregunta, Tema tema, String nombre) {
        return acotar(pregunta, tema, nombre, null);
    }

    static String acotar(String pregunta, Tema tema, String nombre, ConsultarAsistente.Seguimiento seguimiento) {
        String texto = normalizarNombre(pregunta).replaceFirst("^¿\\s*", "").replaceFirst("\\s*\\?$", "");
        String ambito = sinTildes(texto);
        if (ambito.contains("otra ganaderia") || ambito.contains("otro animal")) return null;
        if (nombre != null && !nombre.isBlank()) {
            String nombreSeleccionado = normalizarNombre(nombre);
            String sujetoSeleccionado = " (?:de|del animal|para) " + Pattern.quote(nombreSeleccionado);
            texto = texto.replaceFirst(sujetoSeleccionado + "(?=$| entre )", "");
            if (tema == Tema.PESO && texto.matches(
                    "(cuánto|cuanto) pesa (actualmente )?" + Pattern.quote(nombreSeleccionado))) texto = "cuanto pesa";
        }
        texto = sinTildes(texto);
        // Solo se envía al modelo una consulta acotada, sin referencias libres a otros sujetos.
        return switch (tema) {
            case PESO -> preguntaPeso(texto, seguimiento);
            case INVENTARIO -> texto.matches("cuantos (animales|bovinos)( hay| tengo| estan registrados)?|como se distribuye (el |mi )?ganado|cual es (el |mi )?inventario")
                    ? "¿Cuál es el inventario actual?" : null;
            case SANIDAD -> SANIDAD.matcher(texto).matches()
                    ? "¿Qué eventos sanitarios constan del animal seleccionado?" : null;
            case REPRODUCCION -> REPRODUCCION.matcher(texto).matches()
                    ? "¿Qué eventos reproductivos constan del animal seleccionado?" : null;
            case AGENDA -> AGENDA.matcher(texto).matches()
                    ? "¿Qué actividades pendientes hay en la selección?" : null;
        };
    }

    private static String preguntaPeso(String texto, ConsultarAsistente.Seguimiento seguimiento) {
        if (seguimiento == ConsultarAsistente.Seguimiento.PESAJE_CONFIRMADO
                && texto.matches("(y )?cuanto (aumento|subio|bajo|cambio)( respecto (al|del) (peso )?anterior)?|y (la variacion|la diferencia)")) {
            return "¿Cuánto cambió el peso entre los últimos pesajes?";
        }
        if (seguimiento == ConsultarAsistente.Seguimiento.PESAJE_CONFIRMADO
                && texto.matches("(y )?(cual (fue|era) )?(el )?(peso |pesaje )?anterior")) {
            return "¿Cuáles son los dos últimos pesajes?";
        }
        if (VARIACION.matcher(texto).matches()) return "¿Cuánto cambió el peso entre los últimos pesajes?";
        if (DOS_PESAJES.matcher(texto).matches()) return "¿Cuáles son los dos últimos pesajes?";
        if (ULTIMO_PESAJE.matcher(texto).matches()) return "¿Cuál fue el último pesaje?";
        return null;
    }

    private static String normalizarNombre(String texto) {
        return Normalizer.normalize(texto, Normalizer.Form.NFC).toLowerCase(Locale.ROOT)
                .replaceAll("(?U)\\s+", " ").strip();
    }

    private static String sinTildes(String texto) {
        return Normalizer.normalize(texto, Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
    }
}
