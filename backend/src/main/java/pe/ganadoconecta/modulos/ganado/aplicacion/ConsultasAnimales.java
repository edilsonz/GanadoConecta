package pe.ganadoconecta.modulos.ganado.aplicacion;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.Optional;
import pe.ganadoconecta.modulos.ganado.dominio.Animal;
import pe.ganadoconecta.modulos.ganado.dominio.AnimalId;
import pe.ganadoconecta.modulos.ganado.dominio.GanaderiaId;

public interface ConsultasAnimales {
    List<Animal> listar(GanaderiaId ganaderiaId, int cantidad,
            CursorListadoAnimales cursor);

    default List<Animal> listar(GanaderiaId ganaderiaId, int cantidad,
            CursorListadoAnimales cursor, FiltroAnimales filtro) {
        return listar(ganaderiaId, cantidad, cursor);
    }

    default Map<UUID, PaginaAnimales.DatosListado> datosListado(GanaderiaId ganaderiaId, List<Animal> animales) {
        return Map.of();
    }

    Optional<Animal> buscar(GanaderiaId ganaderiaId, AnimalId animalId);
}
