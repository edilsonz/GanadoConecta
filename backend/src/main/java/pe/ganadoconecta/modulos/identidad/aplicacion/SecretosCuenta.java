package pe.ganadoconecta.modulos.identidad.aplicacion;

public interface SecretosCuenta {
    String aleatorio();
    byte[] huella(String valor);
    byte[] claveLimite(String valor);
}
