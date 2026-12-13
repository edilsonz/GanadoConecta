CREATE TABLE catalogo.favorito (
    usuario_id UUID NOT NULL REFERENCES identidad.usuario(id),
    anuncio_id UUID NOT NULL REFERENCES catalogo.anuncio(id),
    PRIMARY KEY (usuario_id, anuncio_id)
);

CREATE INDEX ix_anuncio_publico_precio_asc ON catalogo.anuncio(precio_pen, publicado_en DESC, id DESC)
    WHERE estado = 'PUBLICADO';
CREATE INDEX ix_anuncio_publico_precio_desc ON catalogo.anuncio(precio_pen DESC, publicado_en DESC, id DESC)
    WHERE estado = 'PUBLICADO';
