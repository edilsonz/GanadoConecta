package pe.ganadoconecta.modulos.reportes.adaptadores.salida;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.SQLException;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import pe.ganadoconecta.modulos.reportes.aplicacion.ConsultarReportesGanaderos.*;

public final class ReportesPostgres implements Repositorio {
    private static final String CONSULTA = """
            WITH sanidad_por_tipo AS (
                SELECT tipo, count(*) AS total FROM sanidad.evento_sanitario
                WHERE ganaderia_id=:ganaderia AND fecha_evento BETWEEN :desde AND :hasta %s
                GROUP BY tipo
            ), reproduccion_por_tipo AS (
                SELECT count(*) FILTER (WHERE tipo='MONTA') montas,
                       count(*) FILTER (WHERE tipo='INSEMINACION') inseminaciones,
                       count(*) FILTER (WHERE tipo='EVALUACION_GESTACION') evaluaciones,
                       count(*) FILTER (WHERE estado_gestacion='CONFIRMADA') confirmadas,
                       count(*) FILTER (WHERE estado_gestacion='NO_CONFIRMADA') no_confirmadas,
                       count(*) FILTER (WHERE estado_gestacion='INDETERMINADA') indeterminadas
                FROM reproduccion.evento_reproductivo
                WHERE ganaderia_id=:ganaderia AND fecha_evento BETWEEN :desde AND :hasta %s
            ), partos AS (
                SELECT id,ganaderia_id FROM reproduccion.parto
                WHERE ganaderia_id=:ganaderia AND fecha_parto BETWEEN :desde AND :hasta %s
            ), inventario AS (
                SELECT coalesce(categoria,'SIN_CATEGORIA') tipo, count(*) total,
                       count(*) FILTER (WHERE estado='ACTIVO') activos,
                       count(*) FILTER (WHERE estado='VENDIDO') vendidos
                FROM ganado.animal WHERE ganaderia_id=:ganaderia AND (CAST(:animal AS uuid) IS NULL OR id=:animal)
                GROUP BY categoria
            ), actividades AS (
                SELECT CASE WHEN a.estado<>'PENDIENTE' THEN a.estado
                            WHEN a.fecha_prevista < (CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')::date THEN 'VENCIDA'
                            WHEN a.fecha_prevista = (CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')::date THEN 'PENDIENTE'
                            ELSE 'PROGRAMADA' END estado,
                       count(*) total, count(*) FILTER (WHERE left(a.tipo,8) = 'CAMPANA_') campanas
                FROM sanidad.actividad_agenda a
                WHERE a.ganaderia_id=:ganaderia AND a.fecha_prevista BETWEEN :desde AND :hasta
                  AND (CAST(:animal AS uuid) IS NULL OR a.animal_id=:animal OR EXISTS (
                    SELECT 1 FROM sanidad.participante_agenda p
                    WHERE p.actividad_id=a.id AND p.ganaderia_id=a.ganaderia_id AND p.animal_id=:animal
                  ))
                GROUP BY 1
            ), diferencias_peso AS (
                SELECT id,fecha,kilos,registrado_en,
                       kilos - lag(kilos) OVER (ORDER BY fecha,registrado_en,id) AS variacion,
                       count(*) OVER () AS total
                FROM ganado.medicion_peso
                WHERE ganaderia_id=:ganaderia AND animal_id=CAST(:animal AS uuid)
                  AND fecha BETWEEN :desde AND :hasta
            ), pesos_recientes AS (
                SELECT * FROM diferencias_peso ORDER BY fecha DESC,registrado_en DESC,id DESC LIMIT 50
            ), serie AS (
                SELECT total, fecha, registrado_en, id,
                    jsonb_build_object('id',id,'fecha',fecha,'kilos',kilos,'variacion',variacion) punto
                FROM pesos_recientes
            )
            SELECT jsonb_build_object(
                'ganaderia', (SELECT nombre FROM identidad.ganaderia WHERE id=:ganaderia),
                'animal', (SELECT coalesce(nombre,arete_frente,'Animal sin nombre') FROM ganado.animal
                  WHERE ganaderia_id=:ganaderia AND id=CAST(:animal AS uuid)),
                'inventario', (SELECT jsonb_build_object(
                    'total',coalesce(sum(total),0),'activos',coalesce(sum(activos),0),'vendidos',coalesce(sum(vendidos),0),
                    'categorias',coalesce(jsonb_agg(jsonb_build_object('tipo',tipo,'total',total) ORDER BY tipo),'[]'::jsonb)
                ) FROM inventario),
                'actividades', (SELECT jsonb_build_object(
                    'total',coalesce(sum(total),0),'campanas',coalesce(sum(campanas),0),
                    'estados',coalesce(jsonb_agg(jsonb_build_object('tipo',estado,'total',total) ORDER BY estado),'[]'::jsonb),
                    'estadosCampanas',coalesce(jsonb_agg(jsonb_build_object('tipo',estado,'total',campanas)
                        ORDER BY estado) FILTER (WHERE campanas>0),'[]'::jsonb)
                ) FROM actividades),
                'sanidad', jsonb_build_object(
                    'total', (SELECT coalesce(sum(total),0) FROM sanidad_por_tipo),
                    'porTipo', (SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY tipo),'[]'::jsonb) FROM sanidad_por_tipo s)
                ),
                'reproduccion', (SELECT jsonb_build_object(
                    'montas',montas,'inseminaciones',inseminaciones,'evaluaciones',evaluaciones,
                    'confirmadas',confirmadas,'noConfirmadas',no_confirmadas,'indeterminadas',indeterminadas,
                    'partos',(SELECT count(*) FROM partos),
                    'crias',(SELECT count(*) FROM reproduccion.parto_cria c JOIN partos p
                             ON p.id=c.parto_id AND p.ganaderia_id=c.ganaderia_id)
                ) FROM reproduccion_por_tipo),
                'peso', jsonb_build_object(
                    'total',(SELECT coalesce(max(total),0) FROM serie),
                    'ultimo',(SELECT punto FROM serie ORDER BY fecha DESC,registrado_en DESC,id DESC LIMIT 1),
                    'mediciones',(SELECT coalesce(jsonb_agg(punto ORDER BY fecha,registrado_en,id),'[]'::jsonb) FROM serie)
                )
            ) %s
            """;
    private static final String SIN_ANIMAL = CONSULTA.formatted("", "", "", "");
    private static final String POR_ANIMAL = CONSULTA.formatted("AND animal_id=:animal", "AND animal_id=:animal",
            "AND madre_id=:animal", "WHERE EXISTS (SELECT 1 FROM ganado.animal WHERE id=:animal AND ganaderia_id=:ganaderia)");
    private static final String RESUMEN = """
            WITH categorias AS (
                SELECT coalesce(categoria,'SIN_CATEGORIA') tipo, count(*) total,
                       count(*) FILTER (WHERE estado='ACTIVO') activos,
                       count(*) FILTER (WHERE estado='VENDIDO') vendidos
                FROM ganado.animal WHERE ganaderia_id=:ganaderia GROUP BY categoria
            )
            SELECT jsonb_build_object(
                'totalBovinos', coalesce(sum(total),0),
                'activos', coalesce(sum(activos),0),
                'vendidos', coalesce(sum(vendidos),0),
                'categorias', coalesce(jsonb_agg(jsonb_build_object('tipo',tipo,'total',total) ORDER BY tipo),'[]'::jsonb),
                'actividadesAbiertas', (SELECT count(*) FROM sanidad.actividad_agenda
                  WHERE ganaderia_id=:ganaderia AND estado='PENDIENTE'),
                'actividadesPrioritarias', (SELECT count(*) FROM sanidad.actividad_agenda
                  WHERE ganaderia_id=:ganaderia AND estado='PENDIENTE'
                    AND fecha_prevista <= (CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')::date),
                'campanasAbiertas', (SELECT count(*) FROM sanidad.actividad_agenda
                  WHERE ganaderia_id=:ganaderia AND estado='PENDIENTE' AND tipo LIKE 'CAMPANA%'),
                'tieneSanidad', EXISTS(SELECT 1 FROM sanidad.evento_sanitario WHERE ganaderia_id=:ganaderia),
                'animalConPeso', (SELECT jsonb_build_object('animalId',a.id,'nombre',a.nombre,'areteFrente',a.arete_frente)
                  FROM ganado.medicion_peso p JOIN ganado.animal a ON a.id=p.animal_id AND a.ganaderia_id=p.ganaderia_id
                  WHERE p.ganaderia_id=:ganaderia ORDER BY p.fecha DESC, p.registrado_en DESC, p.id DESC LIMIT 1)
            ) FROM categorias
            """;

    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper json;

    public ReportesPostgres(JdbcTemplate jdbc, ObjectMapper json) {
        this.jdbc = new NamedParameterJdbcTemplate(jdbc);
        this.json = json;
    }

    @Override public Optional<Reporte> consultar(UUID ganaderia, UUID animal, Periodo periodo) {
        var params = new MapSqlParameterSource().addValue("ganaderia", ganaderia).addValue("animal", animal)
                .addValue("desde", periodo.desde()).addValue("hasta", periodo.hasta());
        return jdbc.query(animal == null ? SIN_ANIMAL : POR_ANIMAL, params, (r,n) -> {
            try { return json.readValue(r.getString(1), Reporte.class); }
            catch (JsonProcessingException e) { throw new SQLException("Respuesta de reportes inválida", e); }
        }).stream().findFirst();
    }

    @Override public Resumen resumir(UUID ganaderia) {
        return jdbc.queryForObject(RESUMEN, new MapSqlParameterSource("ganaderia", ganaderia), (r, n) -> {
            try { return json.readValue(r.getString(1), Resumen.class); }
            catch (JsonProcessingException e) { throw new SQLException("Resumen ganadero inválido", e); }
        });
    }
}
