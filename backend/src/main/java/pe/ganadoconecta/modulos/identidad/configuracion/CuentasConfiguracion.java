package pe.ganadoconecta.modulos.identidad.configuracion;

import java.net.URI;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.transaction.support.TransactionTemplate;
import pe.ganadoconecta.modulos.identidad.adaptadores.salida.CorreoIdentidadPostgres;
import pe.ganadoconecta.modulos.identidad.adaptadores.salida.CriptografiaCuenta;
import pe.ganadoconecta.modulos.identidad.adaptadores.salida.CuentasIdentidadPostgres;
import pe.ganadoconecta.modulos.identidad.aplicacion.CodificadorContrasena;
import pe.ganadoconecta.modulos.identidad.aplicacion.CorreoCuenta;
import pe.ganadoconecta.modulos.identidad.aplicacion.CuentasIdentidad;
import pe.ganadoconecta.modulos.identidad.aplicacion.ErrorCuenta;
import pe.ganadoconecta.modulos.identidad.aplicacion.GestionCuenta;
import pe.ganadoconecta.modulos.identidad.aplicacion.RepositorioSesiones;
import pe.ganadoconecta.modulos.identidad.dominio.CorreoElectronico;

@Configuration(proxyBeanMethods = false)
@Profile("postgres")
@EnableScheduling
public class CuentasConfiguracion {
    @Bean
    CuentasIdentidad cuentasIdentidad(JdbcTemplate jdbc, TransactionTemplate tx) {
        return new CuentasIdentidadPostgres(jdbc, tx);
    }

    @Bean
    CriptografiaCuenta criptografiaCuenta(@Value("${ganadoconecta.cuentas.clave-cifrado:}") String clave,
            @Value("${ganadoconecta.cuentas.modo:desactivado}") String modo) {
        return new CriptografiaCuenta(clave, !"desactivado".equals(modo));
    }

    @Bean
    GestionCuenta gestionCuenta(CuentasIdentidad cuentas, CodificadorContrasena codificador,
            CorreoCuenta correo, CriptografiaCuenta secretos, RepositorioSesiones sesiones, Clock reloj, Environment env) {
        return new GestionCuenta(cuentas, codificador, correo, secretos, sesiones, reloj, new GestionCuenta.Politica(
                correo.disponible(), env.getProperty("ganadoconecta.cuentas.alta-publica", Boolean.class, true),
                duracion(env, "verificacion", Duration.ofHours(24)),
                duracion(env, "recuperacion", Duration.ofMinutes(30)),
                duracion(env, "cambio-correo", Duration.ofHours(24)),
                duracion(env, "desafio-google", Duration.ofMinutes(5)),
                duracion(env, "reautenticacion", Duration.ofMinutes(5)),
                entero(env, "intervalo-envio", 60), entero(env, "recuperaciones-hora", 3),
                entero(env, "verificaciones-hora", 5), entero(env, "solicitudes-ip-hora", 20),
                env.getProperty("ganadoconecta.cuentas.clave-inicial-por-correo", Boolean.class, false)));
    }

    @Bean
    CorreoCuenta correoCuenta(JdbcTemplate jdbc, CriptografiaCuenta secretos, Clock reloj, Environment env) {
        String modo = env.getProperty("ganadoconecta.cuentas.modo", "desactivado");
        String lista = env.getProperty("ganadoconecta.cuentas.mailpit-destinatarios", "");
        boolean local = "mailpit".equals(modo);
        boolean externo = env.getProperty("ganadoconecta.cuentas.correo-externo-activo", Boolean.class, false);
        if (externo != "produccion".equals(modo)) {
            throw new IllegalArgumentException("El modo SMTP externo requiere autorización explícita");
        }
        if (local && env.acceptsProfiles(Profiles.of("prod"))) {
            throw new IllegalArgumentException("Mailpit no se admite en el perfil de producción");
        }
        if (!lista.isBlank() && !local) {
            throw new IllegalArgumentException("La lista de destinatarios es exclusiva de Mailpit local");
        }
        if ("desactivado".equals(modo)) {
            return new CorreoCuenta() {
                @Override public boolean disponible() { return false; }
                @Override public void encolar(Plantilla p, String correo, String token, UUID prueba, Instant vence) {
                    throw new ErrorCuenta(ErrorCuenta.Tipo.INDISPONIBLE);
                }
            };
        }
        if (!local && !"produccion".equals(modo)) throw new IllegalArgumentException("Modo de correo desconocido");
        String host = requerido(env, "smtp-host");
        URI origen = origenPublico(requerido(env, "base-publica"));
        if (local && (!esLoopback(host) || !esLoopback(origen.getHost()))) {
            throw new IllegalArgumentException("Mailpit y su origen HTTPS deben estar en loopback");
        }
        if (!local && (!nombreDns(host) || !nombreDns(origen.getHost()))) {
            throw new IllegalArgumentException("Se requieren nombres DNS para SMTP y el origen público");
        }
        Set<String> destinatarios = Arrays.stream(lista.split(","))
                .filter(entrada -> !entrada.isBlank())
                .map(entrada -> CorreoElectronico.desde(entrada).valor())
                .collect(Collectors.toUnmodifiableSet());
        var smtp = new JavaMailSenderImpl();
        smtp.setHost(host);
        int puerto = entero(env, "smtp-port", local ? 1025 : 587);
        if (puerto > 65535) throw new IllegalArgumentException("Puerto SMTP fuera de rango");
        smtp.setPort(puerto);
        smtp.setDefaultEncoding("UTF-8");
        smtp.getJavaMailProperties().putAll(Map.of(
                "mail.debug", "false",
                "mail.smtp.connectiontimeout", timeout(env, "smtp-timeout-conexion", 2000),
                "mail.smtp.timeout", timeout(env, "smtp-timeout-lectura", 3000),
                "mail.smtp.writetimeout", timeout(env, "smtp-timeout-escritura", 3000)));
        if (!local) {
            smtp.setUsername(requerido(env, "smtp-usuario"));
            smtp.setPassword(requerido(env, "smtp-clave"));
            smtp.getJavaMailProperties().putAll(Map.of("mail.smtp.auth", "true",
                    "mail.smtp.starttls.enable", "true", "mail.smtp.starttls.required", "true",
                    "mail.smtp.ssl.checkserveridentity", "true"));
        }
        String remitente = CorreoElectronico.desde(requerido(env, "remitente")).valor();
        String nombre = env.getProperty("ganadoconecta.cuentas.remitente-nombre", "GanadoConecta").strip();
        if (nombre.isEmpty() || nombre.length() > 80 || nombre.chars().anyMatch(Character::isISOControl)) {
            throw new IllegalArgumentException("Nombre del remitente inválido");
        }
        return new CorreoIdentidadPostgres(jdbc, secretos, smtp, reloj, origen.toString(),
                remitente, nombre, local, destinatarios);
    }

    private static boolean esLoopback(String host) {
        return "127.0.0.1".equals(host) || "localhost".equalsIgnoreCase(host);
    }

    private static boolean nombreDns(String host) {
        return host.matches("(?i)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}")
                && !host.matches("(?i).*\\.(?:localhost|local|invalid|test|example)");
    }

    private static URI origenPublico(String valor) {
        try {
            URI origen = URI.create(valor);
            if ("https".equalsIgnoreCase(origen.getScheme()) && origen.getHost() != null
                    && origen.getRawUserInfo() == null && origen.getRawQuery() == null && origen.getRawFragment() == null
                    && ("".equals(origen.getRawPath()) || "/".equals(origen.getRawPath()))
                    && (origen.getPort() == -1 || origen.getPort() > 0 && origen.getPort() <= 65535)) return origen;
        } catch (IllegalArgumentException e) {
            // No mostrar la configuración aportada en el error de arranque.
        }
        throw new IllegalArgumentException("Se requiere un origen HTTPS sin credenciales, ruta, parámetros ni fragmento");
    }

    private static String requerido(Environment env, String campo) {
        String valor = env.getProperty("ganadoconecta.cuentas." + campo, "");
        if (valor.isBlank() || valor.chars().anyMatch(Character::isISOControl)) {
            throw new IllegalArgumentException("Configuración de correo incompleta o inválida: " + campo);
        }
        return valor;
    }

    private static String timeout(Environment env, String campo, int defecto) {
        int valor = entero(env, campo, defecto);
        if (valor > 15000) throw new IllegalArgumentException("Timeout SMTP fuera de rango: " + campo);
        return Integer.toString(valor);
    }

    @Bean
    ApplicationRunner activarTransicionCorreo(JdbcTemplate jdbc, Clock reloj, Environment env, CorreoCuenta correo) {
        return args -> {
            if (!env.getProperty("ganadoconecta.cuentas.correo-externo-activo", Boolean.class, false)) return;
            String activacion = env.getProperty("ganadoconecta.cuentas.correo-real-desde", "");
            if (activacion.isBlank()) return;
            Instant inicio = Instant.parse(activacion);
            if (inicio.isAfter(reloj.instant())) throw new IllegalArgumentException("Activación de correo en el futuro");
            if (Boolean.TRUE.equals(jdbc.queryForObject(
                    "SELECT EXISTS (SELECT 1 FROM identidad.activacion_correo)", Boolean.class))) return;
            if (!(correo instanceof CorreoIdentidadPostgres adaptador)) {
                throw new IllegalStateException("Falta el adaptador de correo de producción");
            }
            adaptador.comprobarConexion();
            Instant fin = inicio.plus(duracion(env, "transicion", Duration.ofDays(30)));
            jdbc.update("""
                    INSERT INTO identidad.activacion_correo (unica, activado_en, transicion_vence_en)
                    VALUES (true,?,?) ON CONFLICT (unica) DO NOTHING
                    """, CuentasIdentidadPostgres.fecha(inicio), CuentasIdentidadPostgres.fecha(fin));
        };
    }

    private static int entero(Environment env, String campo, int defecto) {
        int valor = env.getProperty("ganadoconecta.cuentas." + campo, Integer.class, defecto);
        if (valor < 1) throw new IllegalArgumentException("Configuración de cuentas fuera de rango: " + campo);
        return valor;
    }

    private static Duration duracion(Environment env, String campo, Duration defecto) {
        Duration valor = Duration.parse(env.getProperty("ganadoconecta.cuentas." + campo, defecto.toString()));
        if (valor.isNegative() || valor.isZero()) throw new IllegalArgumentException("Vigencia de cuenta inválida");
        return valor;
    }
}
