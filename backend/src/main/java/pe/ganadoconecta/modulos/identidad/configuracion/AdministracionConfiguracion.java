package pe.ganadoconecta.modulos.identidad.configuracion;

import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import pe.ganadoconecta.modulos.ganado.aplicacion.UnidadDeTrabajo;
import pe.ganadoconecta.modulos.identidad.adaptadores.salida.AdministracionPostgres;
import pe.ganadoconecta.modulos.identidad.aplicacion.ConsultarAdministracion;
import pe.ganadoconecta.modulos.identidad.aplicacion.GestionCuenta;
import pe.ganadoconecta.modulos.identidad.aplicacion.ReautenticacionAdministrativa;
import pe.ganadoconecta.modulos.identidad.aplicacion.SecretosCuenta;

@Configuration(proxyBeanMethods = false)
@Profile("postgres")
class AdministracionConfiguracion {
    @Bean ReautenticacionAdministrativa reautenticacionAdministrativa(GestionCuenta cuentas, SecretosCuenta secretos) {
        return new ReautenticacionAdministrativa(cuentas, secretos);
    }

    @Bean ConsultarAdministracion consultarAdministracion(JdbcTemplate jdbc, UnidadDeTrabajo unidad, Clock reloj,
            ReautenticacionAdministrativa reautenticacion) {
        return new ConsultarAdministracion(new AdministracionPostgres(jdbc), unidad, reloj, reautenticacion);
    }
}
