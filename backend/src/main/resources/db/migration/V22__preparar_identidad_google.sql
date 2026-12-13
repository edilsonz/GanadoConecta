CREATE TABLE identidad.identidad_externa (
    proveedor VARCHAR(16) NOT NULL CHECK (proveedor = 'GOOGLE'),
    subject VARCHAR(255) NOT NULL CHECK (length(subject) > 0),
    usuario_id UUID NOT NULL REFERENCES identidad.usuario(id),
    creado_en TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (proveedor, subject),
    UNIQUE (usuario_id, proveedor)
);

CREATE TABLE identidad.intento_google (
    id UUID PRIMARY KEY,
    finalidad VARCHAR(24) NOT NULL CHECK (finalidad IN ('ACCESO','ALTA','VINCULAR','REAUTENTICAR')),
    nonce_huella BYTEA NOT NULL CHECK (octet_length(nonce_huella) = 32),
    navegador_huella BYTEA NOT NULL CHECK (octet_length(navegador_huella) = 32),
    usuario_id UUID REFERENCES identidad.usuario(id),
    sesion_id UUID REFERENCES identidad.sesion_dispositivo(id),
    version_seguridad BIGINT,
    proposito VARCHAR(24),
    creado_en TIMESTAMPTZ NOT NULL,
    vence_en TIMESTAMPTZ NOT NULL CHECK (vence_en > creado_en),
    consumido_en TIMESTAMPTZ,
    CHECK ((usuario_id IS NULL) = (sesion_id IS NULL) AND (usuario_id IS NULL) = (version_seguridad IS NULL)),
    CHECK ((finalidad IN ('VINCULAR','REAUTENTICAR')) = (usuario_id IS NOT NULL))
);
CREATE INDEX ix_intento_google_vence ON identidad.intento_google (vence_en);

ALTER TABLE identidad.usuario ALTER COLUMN password_hash DROP NOT NULL;

CREATE FUNCTION identidad.comprobar_metodo_acceso() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE cuenta UUID;
BEGIN
    IF TG_TABLE_NAME = 'usuario' THEN
        cuenta := NEW.id;
    ELSE
        cuenta := OLD.usuario_id;
    END IF;
    IF EXISTS (SELECT 1 FROM identidad.usuario u WHERE u.id = cuenta AND u.password_hash IS NULL)
        AND NOT EXISTS (SELECT 1 FROM identidad.identidad_externa e WHERE e.usuario_id = cuenta) THEN
        RAISE EXCEPTION 'La cuenta requiere un método de acceso' USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER ck_usuario_metodo_acceso
AFTER INSERT OR UPDATE OF password_hash ON identidad.usuario
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION identidad.comprobar_metodo_acceso();

CREATE CONSTRAINT TRIGGER ck_identidad_metodo_acceso
AFTER DELETE OR UPDATE OF usuario_id ON identidad.identidad_externa
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION identidad.comprobar_metodo_acceso();
