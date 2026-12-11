package pe.ganadoconecta.modulos.ganado.adaptadores.salida;

import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import pe.ganadoconecta.modulos.ganado.aplicacion.AnimalNoEncontradoException;
import pe.ganadoconecta.modulos.ganado.aplicacion.GestionFichaAnimal.*;
import pe.ganadoconecta.modulos.ganado.dominio.*;

public final class GestionFichaPostgres implements Repositorio {
    private static final String FILTRO = " WHERE ganaderia_id = ? AND animal_id = ?";
    private final JdbcTemplate jdbc;

    public GestionFichaPostgres(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @Override public Optional<GanaderiaId> localizar(AnimalId animal) {
        return jdbc.query("SELECT ganaderia_id FROM ganado.animal WHERE id=?",
                (r, i) -> new GanaderiaId(r.getObject(1, UUID.class)), animal.valor()).stream().findFirst();
    }

    @Override public Animal bloquear(Ficha f) {
        return jdbc.query("SELECT " + ConsultasAnimalesPostgres.COLUMNAS + """
                 FROM ganado.animal WHERE ganaderia_id=? AND id=? FOR UPDATE
                """, ConsultasAnimalesPostgres.MAPEO, f.ganaderia().valor(), f.animal().valor())
                .stream().findFirst().orElseThrow(AnimalNoEncontradoException::new);
    }

    @Override public Confirmacion editar(Ficha f, Animal anterior, DatosAnimal datos, UUID actor, Instant ahora) {
        UUID ganaderia = f.ganaderia().valor(), animal = f.animal().valor();
        long version = anterior.version();
        if (!anterior.datos().equals(datos)) {
            boolean proyeccionCambio = !java.util.Objects.equals(anterior.datos().raza(), datos.raza())
                    || anterior.datos().categoria() != datos.categoria();
            // V19 invalida por actualizaciones de categoría y raza. Las ediciones puramente privadas
            // no ejecutan ese disparador.
            String columnasPublicas = proyeccionCambio ? ", raza=?, categoria=?" : "";
            var parametros = new java.util.ArrayList<Object>(java.util.Arrays.asList(
                    ganaderia, animal, datos.nombre(), datos.areteFrente(), datos.areteReverso(),
                    datos.coloresIdentificacionTextil(), nombre(datos.ubicacionIdentificacionTextil()),
                    datos.fechaNacimiento(), datos.nacimientoEstimado(), datos.observaciones()));
            if (proyeccionCambio) {
                parametros.add(datos.raza());
                parametros.add(nombre(datos.categoria()));
            }
            parametros.add(version);
            parametros.add(actor);
            parametros.add(OffsetDateTime.ofInstant(ahora, ZoneOffset.UTC));
            int auditadas = jdbc.update("""
                    WITH anterior AS MATERIALIZED (
                        SELECT a.id, a.ganaderia_id, to_jsonb(a) AS datos
                        FROM ganado.animal a WHERE a.ganaderia_id=? AND a.id=?
                    ), editado AS (
                        UPDATE ganado.animal a SET nombre=?, arete_frente=?, arete_reverso=?,
                            colores_identificacion_textil=?, ubicacion_identificacion_textil=?,
                            fecha_nacimiento=?, nacimiento_estimado=?, observaciones=?, version=a.version+1 %s
                        FROM anterior WHERE a.id=anterior.id AND a.ganaderia_id=anterior.ganaderia_id AND a.version=?
                        RETURNING a.id,a.ganaderia_id,a.version,to_jsonb(a) AS datos
                    )
                    INSERT INTO ganado.edicion_animal(ganaderia_id,animal_id,version,actor_id,editado_en,cambios)
                    SELECT e.ganaderia_id,e.id,e.version,?,?, (
                        SELECT jsonb_object_agg(n.key,jsonb_build_object('anterior',a.datos->n.key,'nuevo',n.value))
                        FROM jsonb_each(e.datos) n WHERE n.key <> 'version' AND n.value IS DISTINCT FROM a.datos->n.key
                    ) FROM editado e JOIN anterior a ON a.id=e.id
                    """.formatted(columnasPublicas), parametros.toArray());
            if (auditadas != 1) throw new Fallo(Motivo.VERSION);
            version++;
        }
        boolean coincide = datos.areteFrente() != null && Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM ganado.animal
                    WHERE ganaderia_id=? AND id<>? AND lower(arete_frente)=lower(?))
                """, Boolean.class, ganaderia, animal, datos.areteFrente()));
        return new Confirmacion(version, coincide ? List.of("ARETE_COINCIDENTE") : List.of());
    }

    @Override public Resumen resumen(Ficha f) {
        UUID ganaderia = f.ganaderia().valor(), animal = f.animal().valor();
        List<Peso> pesos = jdbc.query("""
                SELECT kilos,fecha FROM ganado.medicion_peso
                """ + FILTRO + " ORDER BY fecha DESC,registrado_en DESC,id DESC LIMIT 2",
                (r, i) -> new Peso(r.getBigDecimal(1), r.getObject(2, LocalDate.class)), ganaderia, animal);
        List<Hecho> sanidad = hechos(f, """
                SELECT tipo,fecha_evento,coalesce(nombre,descripcion) FROM sanidad.evento_sanitario
                """ + FILTRO + " ORDER BY fecha_evento DESC,creado_en DESC,id DESC LIMIT 3");
        List<Hecho> reproduccion = hechos(f, """
                SELECT tipo,fecha,detalle FROM (
                    SELECT tipo,fecha_evento AS fecha,estado_gestacion AS detalle,creado_en,id
                    FROM reproduccion.evento_reproductivo
                """ + FILTRO + """
                    UNION ALL
                    SELECT 'PARTO',fecha_parto,NULL,creado_en,id
                    FROM reproduccion.parto WHERE ganaderia_id=? AND madre_id=?
                ) eventos ORDER BY fecha DESC,creado_en DESC,id DESC LIMIT 3
                """, ganaderia, animal);
        List<Hecho> agenda = hechos(f, """
                SELECT a.tipo,a.fecha_prevista,a.descripcion FROM sanidad.actividad_agenda a
                WHERE a.ganaderia_id=? AND a.estado='PENDIENTE' AND (
                    a.animal_id=? OR EXISTS (SELECT 1 FROM sanidad.participante_agenda pa
                        WHERE pa.ganaderia_id=a.ganaderia_id AND pa.actividad_id=a.id AND pa.animal_id=?))
                ORDER BY a.fecha_prevista,a.id LIMIT 3
                """, animal);
        List<Hecho> parentescos = hechos(f, """
                SELECT p.tipo,(p.actualizado_en AT TIME ZONE 'America/Lima')::date,x.nombre
                FROM reproduccion.parentesco p JOIN ganado.animal x
                    ON x.id=p.progenitor_animal_id AND x.ganaderia_id=p.ganaderia_id
                WHERE p.ganaderia_id=? AND p.animal_id=? ORDER BY p.tipo
                """);
        List<Hecho> actividad = hechos(f, """
                SELECT 'EDICION', (editado_en AT TIME ZONE 'America/Lima')::date, 'Versión ' || version
                FROM ganado.edicion_animal
                """ + FILTRO + " ORDER BY version DESC LIMIT 3");
        return new Resumen(pesos, sanidad, reproduccion, agenda, parentescos, actividad);
    }

    private List<Hecho> hechos(Ficha f, String sql, Object... extras) {
        var parametros = new java.util.ArrayList<Object>(List.of(f.ganaderia().valor(), f.animal().valor()));
        java.util.Collections.addAll(parametros, extras);
        return jdbc.query(sql, (r, i) -> new Hecho(r.getString(1), r.getObject(2, LocalDate.class), r.getString(3)),
                parametros.toArray());
    }

    @Override public List<Foto> fotos(Ficha f) {
        return jdbc.query("SELECT id,principal,posicion FROM ganado.foto_ficha" + FILTRO + " ORDER BY posicion",
                (r,i) -> new Foto(r.getObject(1, UUID.class), r.getBoolean(2), r.getInt(3)),
                f.ganaderia().valor(), f.animal().valor());
    }

    @Override public void agregar(Ficha f, Foto foto, UUID actor, Instant ahora) {
        jdbc.update("""
                INSERT INTO ganado.foto_ficha(id,ganaderia_id,animal_id,posicion,principal,creada_en,creada_por)
                VALUES (?,?,?,?,?,?,?)
                """, foto.id(), f.ganaderia().valor(), f.animal().valor(), foto.posicion(), foto.principal(),
                OffsetDateTime.ofInstant(ahora, ZoneOffset.UTC), actor);
    }

    @Override public void elegir(Ficha f, UUID foto) {
        jdbc.update("UPDATE ganado.foto_ficha SET principal=false" + FILTRO + " AND principal",
                f.ganaderia().valor(), f.animal().valor());
        jdbc.update("UPDATE ganado.foto_ficha SET principal=true" + FILTRO + " AND id=?",
                f.ganaderia().valor(), f.animal().valor(), foto);
    }

    @Override public void retirar(Ficha f, UUID foto) {
        jdbc.update("DELETE FROM ganado.foto_ficha" + FILTRO + " AND id=?",
                f.ganaderia().valor(), f.animal().valor(), foto);
        jdbc.update("INSERT INTO ganado.foto_ficha_retirada(id) VALUES (?)", foto);
    }

    private static String nombre(Enum<?> valor) { return valor == null ? null : valor.name(); }
}
