package pe.ganadoconecta.modulos.ganado.aplicacion;

import java.time.Instant;
import java.math.BigDecimal;
import java.util.Map;
import java.util.UUID;
import java.util.List;
import java.util.Objects;
import pe.ganadoconecta.modulos.ganado.dominio.Animal;

public record PaginaAnimales(
        List<Animal> items,
        CursorListadoAnimales siguienteCursor,
        Instant consultadoEn, Map<UUID, DatosListado> datosListado) {
    public record DatosListado(UUID fotoPrincipalId, BigDecimal ultimoPeso) {}
    public PaginaAnimales {
        items = List.copyOf(items);
        datosListado = Map.copyOf(datosListado);
        Objects.requireNonNull(consultadoEn);
    }
}
