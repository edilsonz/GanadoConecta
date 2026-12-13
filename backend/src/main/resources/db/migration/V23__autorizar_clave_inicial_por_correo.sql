ALTER TABLE identidad.prueba_cuenta
    DROP CONSTRAINT prueba_cuenta_finalidad_check,
    ADD CONSTRAINT prueba_cuenta_finalidad_check CHECK (finalidad IN (
        'VERIFICAR', 'RECUPERAR', 'CORREO_ANTERIOR', 'CORREO_NUEVO', 'REAUTENTICAR', 'CLAVE_INICIAL_CORREO'
    )),
    ADD CONSTRAINT ck_prueba_clave_inicial_correo CHECK (
        finalidad <> 'CLAVE_INICIAL_CORREO' OR (operacion_id IS NOT NULL AND correo IS NOT NULL)
    );
