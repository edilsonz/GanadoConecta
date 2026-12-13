package pe.ganadoconecta.modulos.ganado.aplicacion;

import java.text.Normalizer;
import pe.ganadoconecta.modulos.ganado.dominio.Categoria;
import pe.ganadoconecta.modulos.ganado.dominio.EstadoAnimal;
import pe.ganadoconecta.modulos.ganado.dominio.Sexo;

public record FiltroAnimales(String buscar, String nombre, String arete, String raza,
        Categoria categoria, Sexo sexo, EstadoAnimal estado) {
    public FiltroAnimales {
        buscar = normalizar(buscar);
        nombre = normalizar(nombre);
        arete = normalizar(arete);
        raza = normalizar(raza);
    }

    private static String normalizar(String texto) {
        if (texto == null) return null;
        String valor = Normalizer.normalize(texto, Normalizer.Form.NFC).strip();
        if (valor.codePointCount(0, valor.length()) > 100
                || valor.codePoints().anyMatch(Character::isISOControl)) {
            throw new ConsultaAnimalesInvalidaException();
        }
        return valor.isEmpty() ? null : valor;
    }
}
