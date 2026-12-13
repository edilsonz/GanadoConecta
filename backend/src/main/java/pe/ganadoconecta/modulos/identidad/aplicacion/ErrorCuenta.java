package pe.ganadoconecta.modulos.identidad.aplicacion;

public final class ErrorCuenta extends RuntimeException {
    private final Tipo tipo;
    private final long reintentoEnSegundos;

    public enum Tipo {
        DATOS, ENLACE, ACCESO, PENDIENTE, CONFLICTO, LIMITE, INDISPONIBLE, ALTA_CERRADA, CORREO_ENTORNO,
        CLAVE_ACTUAL_INCORRECTA, CLAVE_LOCAL_REQUERIDA, PRUEBA_ADMIN_REQUERIDA,
        GOOGLE_TIEMPO_AUSENTE, GOOGLE_TIEMPO_ANTIGUO, GOOGLE_TIEMPO_INVALIDO
    }

    public ErrorCuenta(Tipo tipo) {
        this(tipo, 0);
    }

    public ErrorCuenta(Tipo tipo, long reintentoEnSegundos) {
        super(tipo.name());
        this.tipo = tipo;
        this.reintentoEnSegundos = reintentoEnSegundos;
    }

    public Tipo tipo() { return tipo; }
    public long reintentoEnSegundos() { return reintentoEnSegundos; }
}
