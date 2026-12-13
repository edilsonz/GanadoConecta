package pe.ganadoconecta.modulos.catalogo.adaptadores.salida;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import pe.ganadoconecta.modulos.catalogo.aplicacion.CatalogoAnuncios.*;
import pe.ganadoconecta.modulos.catalogo.aplicacion.CatalogoAnuncios.Error;

public final class AnunciosPostgres implements Repositorio {
    private static final String PRIVADO = """
            SELECT a.*,
                ARRAY(SELECT f.id FROM catalogo.foto f WHERE f.anuncio_id=a.id ORDER BY f.creada_en,f.id) fotos
            FROM catalogo.anuncio a
            """;
    private static final String FILAS = """
            SELECT a.id,a.ganaderia_id,a.animal_id,a.titulo,a.caracteristicas,x.categoria,x.raza,x.sexo,
                a.ubicacion_general,a.precio_pen,a.contacto,a.genealogia_autorizada,a.publicado_en,
                a.estado anuncio_estado,x.estado animal_estado,g.estado ganaderia_estado
            FROM catalogo.anuncio a
            JOIN ganado.animal x ON x.id=a.animal_id AND x.ganaderia_id=a.ganaderia_id
            JOIN identidad.ganaderia g ON g.id=a.ganaderia_id
            """;
    private static final String VIGENTE = """
             a.anuncio_estado='PUBLICADO' AND a.animal_estado='ACTIVO' AND a.ganaderia_estado='ACTIVA'
            """;
    private static final String CAMPOS_PUBLICOS = """
            a.id,a.titulo,a.caracteristicas,a.categoria,a.raza,a.sexo,a.ubicacion_general,a.precio_pen,a.contacto,
            ARRAY(SELECT fp.id FROM catalogo.foto fp WHERE fp.anuncio_id=a.id ORDER BY fp.creada_en,fp.id) fotos,
            madre.categoria madre_categoria,madre.raza madre_raza,
            padre.categoria padre_categoria,padre.raza padre_raza
            """;
    private static final String GENEALOGIA = """
            LEFT JOIN reproduccion.parentesco m ON a.genealogia_autorizada AND m.ganaderia_id=a.ganaderia_id
                AND m.animal_id=a.animal_id AND m.tipo='MADRE'
            LEFT JOIN ganado.animal madre ON madre.id=m.progenitor_animal_id AND madre.ganaderia_id=m.ganaderia_id
            LEFT JOIN reproduccion.parentesco p ON a.genealogia_autorizada AND p.ganaderia_id=a.ganaderia_id
                AND p.animal_id=a.animal_id AND p.tipo='PADRE'
            LEFT JOIN ganado.animal padre ON padre.id=p.progenitor_animal_id AND padre.ganaderia_id=p.ganaderia_id
            """;
    private static final String RECIENTES = "a.publicado_en DESC,a.id DESC";
    private static final int POR_PAGINA = 20;
    private final JdbcTemplate jdbc;
    public AnunciosPostgres(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @Override public void exigirAnimalActivo(UUID g, UUID animal) {
        if (!Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM ganado.animal WHERE ganaderia_id=? AND id=? AND estado='ACTIVO')
                """,Boolean.class,g,animal))) throw new Fallo(Error.AUSENTE);
    }

    @Override public List<Privado> privados(UUID g, UUID animal) {
        return jdbc.query(PRIVADO + "WHERE a.ganaderia_id=? AND a.animal_id=? ORDER BY a.actualizado_en DESC,a.id",
                (rs,n) -> privado(rs), g, animal);
    }

    @Override public Privado privado(UUID g, UUID animal, UUID id) {
        return jdbc.query(PRIVADO + "WHERE a.ganaderia_id=? AND a.animal_id=? AND a.id=? FOR UPDATE OF a",
                (rs,n) -> privado(rs), g, animal, id).stream().findFirst().orElse(null);
    }

    private static Privado privado(ResultSet r) throws SQLException {
        var datos = new Datos(r.getString("titulo"),r.getString("caracteristicas"),r.getString("ubicacion_general"),
                r.getBigDecimal("precio_pen"),r.getString("contacto"),r.getBoolean("genealogia_autorizada"));
        return new Privado(r.getObject("id",UUID.class),datos,Estado.valueOf(r.getString("estado")),
                r.getLong("version"),fotos(r));
    }

    @Override public void crear(Ambito a, UUID id, Datos d, Instant ahora) {
        int filas = jdbc.update("""
                INSERT INTO catalogo.anuncio(id,ganaderia_id,animal_id,titulo,caracteristicas,ubicacion_general,
                        precio_pen,contacto,genealogia_autorizada,estado,actualizado_en)
                VALUES (?,?,?,?,?,?,?,?,?,'BORRADOR',?) ON CONFLICT(id) DO NOTHING
                """,id,a.ganaderia(),a.animal(),d.titulo(),d.caracteristicas(),d.ubicacionGeneral(),
                d.precioPen(),d.contacto(),d.genealogiaAutorizada(),ahora.atOffset(ZoneOffset.UTC));
        if (filas == 0) throw new Fallo(Error.CONFLICTO);
    }

    @Override public void editar(UUID id, Datos d, Instant ahora) {
        jdbc.update("""
                UPDATE catalogo.anuncio SET titulo=?,caracteristicas=?,ubicacion_general=?,precio_pen=?,
                    contacto=?,genealogia_autorizada=?,version=version+1,actualizado_en=? WHERE id=?
                """, d.titulo(),d.caracteristicas(),d.ubicacionGeneral(),d.precioPen(),d.contacto(),
                d.genealogiaAutorizada(),ahora.atOffset(ZoneOffset.UTC),id);
    }

    @Override public void estado(UUID id, Estado nuevo, Instant ahora) {
        var fecha = ahora.atOffset(ZoneOffset.UTC);
        jdbc.update("""
                UPDATE catalogo.anuncio SET estado=?,version=version+1,actualizado_en=?,
                   publicado_en=CASE WHEN ?='PUBLICADO' THEN ? ELSE publicado_en END WHERE id=?
                """,nuevo.name(),fecha,nuevo.name(),fecha,id);
    }

    @Override public void agregarFoto(UUID anuncio, UUID foto, int bytes, Instant ahora) {
        var fecha = ahora.atOffset(ZoneOffset.UTC);
        jdbc.update("INSERT INTO catalogo.foto(id,anuncio_id,bytes,creada_en) VALUES(?,?,?,?)",foto,anuncio,bytes,fecha);
        jdbc.update("UPDATE catalogo.anuncio SET version=version+1,actualizado_en=? WHERE id=?",fecha,anuncio);
    }

    @Override public boolean fotoPublica(UUID anuncio, UUID foto) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM (" + FILAS
                + ") a JOIN catalogo.foto f ON f.anuncio_id=a.id WHERE a.id=? AND f.id=? AND "
                + VIGENTE + ")", Boolean.class, anuncio, foto));
    }

    @Override public Publico publico(UUID anuncio) {
        return proyectar("a.id=? AND " + VIGENTE, "", anuncio).stream().findFirst().orElse(null);
    }

    @Override public Publico vistaPrevia(UUID ganaderia, UUID animal, UUID anuncio) {
        return proyectar("a.id=? AND a.ganaderia_id=? AND a.animal_id=?", "", anuncio, ganaderia, animal)
                .stream().findFirst().orElse(null);
    }

    @Override public List<Publico> relacionados(Publico anuncio) {
        return proyectar("a.id<>? AND a.categoria=? AND " + VIGENTE, " ORDER BY " + RECIENTES + " LIMIT 3",
                anuncio.id(), anuncio.categoria());
    }

    private List<Publico> proyectar(String condicion, String orden, Object... parametros) {
        return jdbc.query("SELECT " + CAMPOS_PUBLICOS + " FROM (SELECT a.* FROM (" + FILAS
                + ") a WHERE " + condicion + orden + ") a " + GENEALOGIA + orden,
                (rs,n) -> publico(rs), parametros);
    }

    @Override public Pagina buscar(Filtros f, UUID favoritoDe) {
        var sql = new StringBuilder("WITH visibles AS (SELECT a.id,a.precio_pen,a.publicado_en FROM ("
                + FILAS + ") a WHERE " + VIGENTE);
        var parametros = new ArrayList<Object>();
        filtro(sql,parametros," AND a.categoria=?", f.categoria()==null?null:f.categoria().name());
        filtro(sql,parametros," AND a.sexo=?", f.sexo()==null?null:f.sexo().name());
        filtro(sql,parametros," AND lower(a.raza)=lower(?)", f.raza());
        filtro(sql,parametros," AND lower(a.ubicacion_general)=lower(?)", f.ubicacion());
        filtro(sql,parametros," AND a.precio_pen>=?", f.minimo());
        filtro(sql,parametros," AND a.precio_pen<=?", f.maximo());
        filtro(sql,parametros," AND EXISTS (SELECT 1 FROM catalogo.favorito f WHERE f.anuncio_id=a.id AND f.usuario_id=?)",
                favoritoDe);
        filtro(sql,parametros," AND strpos(lower(concat_ws(' ',a.titulo,a.caracteristicas,a.raza,a.ubicacion_general)),lower(?))>0",
                f.q());
        String orden = switch (f.orden()) {
            case PRECIO_ASC -> "a.precio_pen ASC," + RECIENTES;
            case PRECIO_DESC -> "a.precio_pen DESC," + RECIENTES;
            case RECIENTES -> RECIENTES;
        };
        int desde = (f.pagina() - 1) * POR_PAGINA;
        sql.append("), pagina AS MATERIALIZED (SELECT a.* FROM (").append(FILAS)
                .append(") a JOIN (SELECT a.id FROM visibles a ORDER BY ").append(orden)
                .append(" LIMIT ? OFFSET ?) ids ON ids.id=a.id) SELECT conteo.total,").append(CAMPOS_PUBLICOS)
                .append(" FROM (SELECT count(*) total FROM visibles) conteo LEFT JOIN pagina a ON true ")
                .append(GENEALOGIA).append(" ORDER BY ").append(orden);
        parametros.add(POR_PAGINA);
        parametros.add(desde);
        return jdbc.query(sql.toString(), rs -> {
            long total = 0;
            var items = new ArrayList<Publico>();
            while (rs.next()) {
                total = rs.getLong("total");
                if (rs.getObject("id") != null) items.add(publico(rs));
            }
            Integer siguiente = total > desde + POR_PAGINA && f.pagina() < 500 ? f.pagina() + 1 : null;
            return new Pagina(items, siguiente, total);
        }, parametros.toArray());
    }

    @Override public boolean guardarFavorito(UUID actor, UUID anuncio) {
        return jdbc.update("INSERT INTO catalogo.favorito(usuario_id,anuncio_id) SELECT ?,a.id FROM (" + FILAS
                + ") a WHERE a.id=? AND " + VIGENTE + " ON CONFLICT(usuario_id,anuncio_id)"
                + " DO UPDATE SET anuncio_id=EXCLUDED.anuncio_id", actor, anuncio) == 1;
    }

    @Override public void retirarFavorito(UUID actor, UUID anuncio) {
        jdbc.update("DELETE FROM catalogo.favorito WHERE usuario_id=? AND anuncio_id=?", actor, anuncio);
    }

    @Override public List<Publico> seleccion(List<UUID> anuncios) {
        return proyectar("a.id IN (" + marcadores(anuncios.size()) + ") AND " + VIGENTE, "", anuncios.toArray());
    }

    @Override public List<UUID> favoritosVisibles(UUID actor, List<UUID> anuncios) {
        var parametros = new ArrayList<Object>();
        parametros.add(actor);
        parametros.addAll(anuncios);
        return jdbc.query("SELECT a.id FROM (" + FILAS + ") a JOIN catalogo.favorito f ON f.anuncio_id=a.id"
                + " WHERE f.usuario_id=? AND a.id IN (" + marcadores(anuncios.size()) + ") AND " + VIGENTE,
                (rs,n) -> rs.getObject("id",UUID.class), parametros.toArray());
    }

    private static String marcadores(int cantidad) {
        return String.join(",", Collections.nCopies(cantidad, "?"));
    }

    private static Publico publico(ResultSet rs) throws SQLException {
        var genealogia = new ArrayList<Progenitor>();
        progenitor(rs,genealogia,"MADRE","madre");
        progenitor(rs,genealogia,"PADRE","padre");
        return new Publico(rs.getObject("id",UUID.class),rs.getString("titulo"),rs.getString("caracteristicas"),
                rs.getString("categoria"),rs.getString("raza"),rs.getString("sexo"),rs.getString("ubicacion_general"),
                rs.getBigDecimal("precio_pen"),rs.getString("contacto"),genealogia,fotos(rs));
    }

    private static void filtro(StringBuilder sql, List<Object> parametros, String clausula, Object valor) {
        if (valor != null) { sql.append(clausula); parametros.add(valor); }
    }

    private static List<UUID> fotos(ResultSet r) throws SQLException {
        return Arrays.asList((UUID[])r.getArray("fotos").getArray());
    }

    private static void progenitor(ResultSet r,List<Progenitor> resultado,String relacion,String prefijo) throws SQLException {
        String categoria = r.getString(prefijo+"_categoria"), raza = r.getString(prefijo+"_raza");
        if (categoria != null || raza != null) resultado.add(new Progenitor(relacion,categoria,raza));
    }
}
