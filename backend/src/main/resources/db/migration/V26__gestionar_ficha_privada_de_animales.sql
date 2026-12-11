ALTER TABLE ganado.animal DROP CONSTRAINT ck_animal_version;
ALTER TABLE ganado.animal ADD CONSTRAINT ck_animal_version CHECK (version >= 1);

CREATE TABLE ganado.edicion_animal (
    ganaderia_id UUID NOT NULL,
    animal_id UUID NOT NULL,
    version BIGINT NOT NULL CHECK (version > 1),
    actor_id UUID NOT NULL REFERENCES identidad.usuario(id),
    editado_en TIMESTAMPTZ NOT NULL,
    cambios JSONB NOT NULL CHECK (jsonb_typeof(cambios) = 'object' AND cambios <> '{}'::jsonb),
    PRIMARY KEY (animal_id, version),
    FOREIGN KEY (animal_id, ganaderia_id) REFERENCES ganado.animal(id, ganaderia_id)
);

CREATE TABLE ganado.foto_ficha (
    id UUID PRIMARY KEY,
    ganaderia_id UUID NOT NULL,
    animal_id UUID NOT NULL,
    posicion SMALLINT NOT NULL CHECK (posicion BETWEEN 1 AND 5),
    principal BOOLEAN NOT NULL,
    creada_en TIMESTAMPTZ NOT NULL,
    creada_por UUID NOT NULL REFERENCES identidad.usuario(id),
    UNIQUE (animal_id, posicion),
    FOREIGN KEY (animal_id, ganaderia_id) REFERENCES ganado.animal(id, ganaderia_id)
);
CREATE UNIQUE INDEX uq_foto_ficha_principal ON ganado.foto_ficha(animal_id) WHERE principal;

-- Solo identificadores retirados de la galería privada. Ninguna ruta viene del cliente.
CREATE TABLE ganado.foto_ficha_retirada (
    id UUID PRIMARY KEY,
    retirada_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
