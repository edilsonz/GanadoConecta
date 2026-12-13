package pe.ganadoconecta.modulos.ganado.adaptadores.salida;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Map;
import pe.ganadoconecta.modulos.ganado.aplicacion.FiltroAnimales;
import pe.ganadoconecta.modulos.ganado.aplicacion.PaginaAnimales.DatosListado;
import java.util.Optional;
import java.util.UUID;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import pe.ganadoconecta.modulos.ganado.aplicacion.ConsultasAnimales;
import pe.ganadoconecta.modulos.ganado.aplicacion.CursorListadoAnimales;
import pe.ganadoconecta.modulos.ganado.aplicacion.PersistenciaAnimalException;
import pe.ganadoconecta.modulos.ganado.dominio.Animal;
import pe.ganadoconecta.modulos.ganado.dominio.AnimalId;
import pe.ganadoconecta.modulos.ganado.dominio.Categoria;
import pe.ganadoconecta.modulos.ganado.dominio.DatosAnimal;
import pe.ganadoconecta.modulos.ganado.dominio.EstadoAnimal;
import pe.ganadoconecta.modulos.ganado.dominio.GanaderiaId;
import pe.ganadoconecta.modulos.ganado.dominio.Sexo;
import pe.ganadoconecta.modulos.ganado.dominio.UbicacionIdentificacionTextil;

public final class ConsultasAnimalesPostgres implements ConsultasAnimales {
    static final String COLUMNAS = """
            id, ganaderia_id, sexo, nombre, arete_frente, arete_reverso,
            colores_identificacion_textil, ubicacion_identificacion_textil,
            raza, fecha_nacimiento, nacimiento_estimado, categoria,
            observaciones, estado, version, creado_por, creado_en
            """;
    static final RowMapper<Animal> MAPEO = (resultado, fila) -> {
        String categoria = resultado.getString("categoria");
        return new Animal(
                new AnimalId(resultado.getObject("id", UUID.class)),
                new GanaderiaId(resultado.getObject("ganaderia_id", UUID.class)),
                new DatosAnimal(
                        Sexo.valueOf(resultado.getString("sexo")),
                        resultado.getString("nombre"),
                        resultado.getString("arete_frente"),
                        resultado.getString("arete_reverso"),
                        resultado.getString("colores_identificacion_textil"),
                        resultado.getString("ubicacion_identificacion_textil") == null
                                ? null : UbicacionIdentificacionTextil.valueOf(
                                        resultado.getString(
                                                "ubicacion_identificacion_textil")),
                        resultado.getString("raza"),
                        resultado.getObject("fecha_nacimiento", LocalDate.class),
                        resultado.getObject("nacimiento_estimado", Boolean.class),
                        categoria == null ? null : Categoria.valueOf(categoria),
                        resultado.getString("observaciones")),
                EstadoAnimal.valueOf(resultado.getString("estado")),
                resultado.getLong("version"),
                resultado.getObject("creado_por", UUID.class),
                resultado.getObject("creado_en", OffsetDateTime.class).toInstant());
    };

    private final JdbcTemplate jdbc;

    public ConsultasAnimalesPostgres(JdbcTemplate jdbc) {
        this.jdbc = java.util.Objects.requireNonNull(jdbc);
    }

    @Override
    public List<Animal> listar(GanaderiaId ganaderiaId, int cantidad, CursorListadoAnimales cursor) {
        return listar(ganaderiaId, cantidad, cursor, new FiltroAnimales(null, null, null, null, null, null, null));
    }

    @Override
    public List<Animal> listar(GanaderiaId ganaderiaId, int cantidad,
            CursorListadoAnimales cursor, FiltroAnimales filtro) {
        var sql = new StringBuilder("SELECT ").append(COLUMNAS)
                .append(" FROM ganado.animal WHERE ganaderia_id = ?");
        var parametros = new ArrayList<Object>();
        parametros.add(ganaderiaId.valor());
        if (cursor != null) {
            sql.append(" AND (creado_en, id) < (?, ?)");
            parametros.add(OffsetDateTime.ofInstant(cursor.creadoEn(), ZoneOffset.UTC));
            parametros.add(cursor.animalId().valor());
        }
        if (filtro.buscar() != null) {
            sql.append("""
                     AND (strpos(lower(nombre), lower(?)) > 0
                       OR strpos(lower(arete_frente), lower(?)) > 0
                       OR strpos(lower(arete_reverso), lower(?)) > 0
                       OR strpos(lower(raza), lower(?)) > 0)
                    """);
            for (int i = 0; i < 4; i++) parametros.add(filtro.buscar());
        }
        texto(sql, parametros, "strpos(lower(nombre), lower(?)) > 0", filtro.nombre());
        texto(sql, parametros, "(strpos(lower(arete_frente), lower(?)) > 0"
                + " OR strpos(lower(arete_reverso), lower(?)) > 0)", filtro.arete());
        if (filtro.arete() != null) parametros.add(filtro.arete());
        texto(sql, parametros, "strpos(lower(raza), lower(?)) > 0", filtro.raza());
        texto(sql, parametros, "categoria = ?", nombre(filtro.categoria()));
        texto(sql, parametros, "sexo = ?", nombre(filtro.sexo()));
        texto(sql, parametros, "estado = ?", nombre(filtro.estado()));
        sql.append(" ORDER BY creado_en DESC, id DESC LIMIT ?");
        parametros.add(cantidad);
        try {
            return jdbc.query(sql.toString(), MAPEO, parametros.toArray());
        } catch (DataAccessException exception) {
            throw new PersistenciaAnimalException(exception);
        }
    }

    @Override
    public Map<UUID, DatosListado> datosListado(GanaderiaId ganaderia, List<Animal> animales) {
        String marcadores = String.join(",", java.util.Collections.nCopies(animales.size(), "?"));
        var parametros = new ArrayList<Object>();
        parametros.add(ganaderia.valor());
        animales.forEach(animal -> parametros.add(animal.id().valor()));
        return jdbc.query("""
                SELECT a.id, f.id AS foto_id, p.kilos
                FROM ganado.animal a
                LEFT JOIN ganado.foto_ficha f ON f.animal_id=a.id AND f.ganaderia_id=a.ganaderia_id AND f.principal
                LEFT JOIN LATERAL (
                    SELECT kilos FROM ganado.medicion_peso
                    WHERE ganaderia_id=a.ganaderia_id AND animal_id=a.id
                    ORDER BY fecha DESC, registrado_en DESC, id DESC LIMIT 1
                ) p ON true WHERE a.ganaderia_id=? AND a.id IN (%s)
                """.formatted(marcadores), r -> {
                    var datos = new HashMap<UUID, DatosListado>();
                    while (r.next()) datos.put(r.getObject("id", UUID.class),
                            new DatosListado(r.getObject("foto_id", UUID.class), r.getBigDecimal("kilos")));
                    return datos;
                }, parametros.toArray());
    }

    private static void texto(StringBuilder sql, List<Object> parametros, String condicion, String valor) {
        if (valor != null) {
            sql.append(" AND ").append(condicion);
            parametros.add(valor);
        }
    }

    private static String nombre(Enum<?> valor) { return valor == null ? null : valor.name(); }

    @Override
    public Optional<Animal> buscar(GanaderiaId ganaderiaId, AnimalId animalId) {
        try {
            return jdbc.query("""
                    SELECT %s
                    FROM ganado.animal
                    WHERE ganaderia_id = ? AND id = ?
                    """.formatted(COLUMNAS), MAPEO,
                    ganaderiaId.valor(), animalId.valor()).stream().findFirst();
        } catch (DataAccessException exception) {
            throw new PersistenciaAnimalException(exception);
        }
    }
}
