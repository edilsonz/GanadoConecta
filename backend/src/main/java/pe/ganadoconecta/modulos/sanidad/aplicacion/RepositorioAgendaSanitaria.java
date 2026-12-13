package pe.ganadoconecta.modulos.sanidad.aplicacion;
import java.time.Instant;import java.time.LocalDate;import java.util.*;import pe.ganadoconecta.modulos.sanidad.dominio.*;
public interface RepositorioAgendaSanitaria{
 ActividadSanitaria crear(ActividadSanitaria actividad);
 List<ActividadSanitaria> listar(UUID ganaderia,UUID animal,TipoActividadSanitaria tipo,EstadoActividadSanitaria estado,LocalDate desde,LocalDate hasta,Integer limite);
 ActividadSanitaria cambiar(UUID ganaderia,UUID actividad,UUID actor,Instant ahora,CambioActividad cambio);
 int anticipacion(UUID actor,UUID ganaderia);
 void guardarAnticipacion(UUID actor,UUID ganaderia,int dias);
 ActividadSanitaria completar(UUID ganaderia,UUID actividad,UUID actor,Instant ahora,ConfirmacionActividad confirmacion);
}
