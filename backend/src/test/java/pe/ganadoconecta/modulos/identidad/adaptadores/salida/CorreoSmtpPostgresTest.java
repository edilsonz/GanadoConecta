package pe.ganadoconecta.modulos.identidad.adaptadores.salida;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static pe.ganadoconecta.modulos.identidad.adaptadores.salida.CuentasIdentidadPostgres.fecha;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.io.PrintWriter;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.atomic.AtomicInteger;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.transaction.support.TransactionTemplate;
import pe.ganadoconecta.modulos.identidad.aplicacion.CorreoCuenta.Plantilla;

@EnabledIfSystemProperty(named = "ganadoconecta.postgres.integration-test", matches = "true")
@EnabledIfEnvironmentVariable(named = "POSTGRES_DB", matches = "ganadoconecta_(?:etapa2_pruebas|e2e_etapa2_[a-f0-9]+)")
class CorreoSmtpPostgresTest {
    @Test
    void protegeLaColaYRecuperaFallosSmtpSinEnviarPorInternet() throws Exception {
        var ds = new DriverManagerDataSource("jdbc:postgresql://127.0.0.1:" + System.getenv("POSTGRES_PORT")
                + "/" + System.getenv("POSTGRES_DB"), System.getenv("POSTGRES_USER"), System.getenv("POSTGRES_PASSWORD"));
        Flyway.configure().dataSource(ds).cleanDisabled(true).load().migrate();
        var jdbc = new JdbcTemplate(ds);
        var reloj = new Reloj();
        byte[] clave = new byte[32];
        new SecureRandom().nextBytes(clave);
        var cifrado = new CriptografiaCuenta(Base64.getEncoder().encodeToString(clave), true);

        try (var servidor = new ServidorSmtp()) {
            var smtp = smtp(servidor);
            var cola = new CorreoIdentidadPostgres(jdbc, cifrado, smtp, reloj, "https://app.example.org",
                    "correo@example.invalid", "GanadoConecta", false, Set.of());
            var tx = new TransactionTemplate(new DataSourceTransactionManager(ds));
            assertThatThrownBy(() -> tx.executeWithoutResult(estado -> {
                notificar(cola, reloj);
                throw new IllegalStateException("Fallo sintético antes del commit");
            })).isInstanceOf(IllegalStateException.class);
            assertThat(pendientes(jdbc)).isZero();

            notificar(cola, reloj);
            servidor.destinatario = 451;
            cola.despachar();
            cola.despachar();
            assertThat(servidor.intentos.get()).isEqualTo(1);
            assertThat(jdbc.queryForObject("""
                    SELECT intentos=1 AND position(convert_to('buzon@example.invalid','UTF8') IN cifrado)=0
                    FROM identidad.correo_pendiente_entrega WHERE canal='produccion'
                    """, Boolean.class)).isTrue();
            servidor.destinatario = 250;
            reloj.avanzar(15);
            cola.despachar();
            assertThat(servidor.aceptados.get()).isEqualTo(1);
            assertThat(pendientes(jdbc)).isZero();

            notificar(cola, reloj);
            servidor.destinatario = 550;
            cola.despachar();
            assertThat(pendientes(jdbc)).isZero();
            assertThat(servidor.aceptados.get()).isEqualTo(1);

            notificar(cola, reloj);
            servidor.destinatario = 451;
            jdbc.update("UPDATE identidad.correo_pendiente_entrega SET intentos=5 WHERE canal='produccion'");
            cola.despachar();
            assertThat(pendientes(jdbc)).isZero();
            int intentos = servidor.intentos.get();
            cola.encolar(Plantilla.VERIFICACION, "buzon@example.invalid", "secreto-sintetico-no-utilizable", null,
                    reloj.instant().plusSeconds(1));
            reloj.avanzar(2);
            cola.despachar();
            assertThat(pendientes(jdbc)).isZero();
            assertThat(servidor.intentos.get()).isEqualTo(intentos);

            notificar(cola, reloj);
            servidor.destinatario = 250;
            servidor.pausaDestinatarioMs = 1200;
            smtp.getJavaMailProperties().setProperty("mail.smtp.timeout", "800");
            cola.despachar();
            smtp.getJavaMailProperties().setProperty("mail.smtp.timeout", "5000");
            assertThat(pendientes(jdbc)).isEqualTo(1);
            assertThat(servidor.aceptados.get()).isEqualTo(1);
            servidor.pausaDestinatarioMs = 0;
            reloj.avanzar(15);
            var segundaCola = new CorreoIdentidadPostgres(jdbc, cifrado, smtp(servidor), reloj,
                    "https://app.example.org", "correo@example.invalid", "GanadoConecta", false, Set.of());
            CompletableFuture.allOf(CompletableFuture.runAsync(cola::despachar),
                    CompletableFuture.runAsync(segundaCola::despachar)).join();
            assertThat(servidor.aceptados.get()).isEqualTo(2);
            assertThat(pendientes(jdbc)).isZero();
        }
    }

    @Test
    void fallaEnAusenciaDeStarttlsYClasificaCredencialesInvalidas() throws Exception {
        try (var servidor = new ServidorSmtp()) {
            var smtp = smtp(servidor);
            smtp.setUsername("usuario-ensayo");
            smtp.setPassword("clave-sintetica");
            smtp.getJavaMailProperties().setProperty("mail.smtp.auth", "true");
            smtp.getJavaMailProperties().setProperty("mail.smtp.starttls.enable", "true");
            smtp.getJavaMailProperties().setProperty("mail.smtp.starttls.required", "true");
            assertThatThrownBy(smtp::testConnection).isInstanceOf(jakarta.mail.MessagingException.class);
            assertThat(servidor.autenticaciones.get()).isZero();
            smtp.getJavaMailProperties().setProperty("mail.smtp.starttls.required", "false");
            Throwable rechazo = org.assertj.core.api.Assertions.catchThrowable(smtp::testConnection);
            assertThat(rechazo).isInstanceOf(jakarta.mail.AuthenticationFailedException.class);
            assertThat(FalloEnvioSmtp.clasificar((Exception) rechazo)).isEqualTo(FalloEnvioSmtp.AUTENTICACION);
            assertThat(servidor.autenticaciones.get()).isEqualTo(1);
        }
    }

    private static JavaMailSenderImpl smtp(ServidorSmtp servidor) {
        var smtp = new JavaMailSenderImpl();
        smtp.setHost("127.0.0.1");
        smtp.setPort(servidor.socket.getLocalPort());
        smtp.getJavaMailProperties().setProperty("mail.smtp.localhost", "localhost");
        smtp.getJavaMailProperties().setProperty("mail.smtp.connectiontimeout", "5000");
        smtp.getJavaMailProperties().setProperty("mail.smtp.timeout", "5000");
        smtp.getJavaMailProperties().setProperty("mail.smtp.writetimeout", "5000");
        return smtp;
    }

    private static int pendientes(JdbcTemplate jdbc) {
        return jdbc.queryForObject("""
                SELECT count(*) FROM identidad.correo_pendiente_entrega WHERE canal='produccion'
                """, Integer.class);
    }

    private static void notificar(CorreoIdentidadPostgres cola, Reloj reloj) {
        cola.encolar(Plantilla.CONTRASENA_CAMBIADA, "buzon@example.invalid", null, null,
                reloj.instant().plusSeconds(900));
    }

    private static final class Reloj extends Clock {
        private Instant ahora = Instant.now();
        void avanzar(long segundos) { ahora = ahora.plusSeconds(segundos); }
        @Override public Instant instant() { return ahora; }
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zona) { return Clock.fixed(ahora, zona); }
    }

    private static final class ServidorSmtp implements AutoCloseable {
        private final ServerSocket socket = new ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"));
        private final AtomicInteger intentos = new AtomicInteger();
        private final AtomicInteger aceptados = new AtomicInteger();
        private final AtomicInteger autenticaciones = new AtomicInteger();
        private volatile int destinatario = 250;
        private volatile int pausaDestinatarioMs;

        private ServidorSmtp() throws Exception {
            Thread.startVirtualThread(() -> {
                while (!socket.isClosed()) {
                    try (Socket cliente = socket.accept()) {
                        cliente.setSoTimeout(10_000);
                        atender(cliente);
                    } catch (java.io.IOException e) {
                        if (socket.isClosed()) return;
                    }
                }
            });
        }

        private void atender(Socket cliente) throws java.io.IOException {
            var entrada = new BufferedReader(new InputStreamReader(cliente.getInputStream(), StandardCharsets.US_ASCII));
            var salida = new PrintWriter(new OutputStreamWriter(cliente.getOutputStream(), StandardCharsets.US_ASCII));
            responder(salida, "220 smtp.example.invalid");
            for (String linea; (linea = entrada.readLine()) != null;) {
                if (linea.startsWith("EHLO")) responder(salida, "250-smtp.example.invalid\r\n250 AUTH PLAIN");
                else if (linea.startsWith("AUTH")) {
                    autenticaciones.incrementAndGet();
                    responder(salida, "535 credencial de ensayo rechazada");
                } else if (linea.startsWith("RCPT")) {
                    intentos.incrementAndGet();
                    try {
                        Thread.sleep(pausaDestinatarioMs);
                    } catch (InterruptedException e) {
                        Thread.currentThread().interrupt();
                        return;
                    }
                    responder(salida, destinatario + " destinatario de ensayo");
                } else if (linea.equals("DATA")) {
                    responder(salida, "354 contenido");
                    while ((linea = entrada.readLine()) != null && !linea.equals(".")) { }
                    if (linea == null) return;
                    aceptados.incrementAndGet();
                    responder(salida, "250 aceptado");
                } else if (linea.equals("QUIT")) {
                    responder(salida, "221 fin");
                    return;
                } else responder(salida, "250 ok");
            }
        }

        private static void responder(PrintWriter salida, String texto) {
            salida.print(texto + "\r\n");
            salida.flush();
        }

        @Override public void close() throws java.io.IOException { socket.close(); }
    }
}
