package pe.ganadoconecta.modulos.sanidad.aplicacion;
import java.time.LocalDate;import java.time.temporal.ChronoUnit;import java.util.*;import pe.ganadoconecta.modulos.ganado.aplicacion.AutorizarLecturaGanaderia;import pe.ganadoconecta.modulos.sanidad.dominio.*;
public final class ConsultarAgendaSanitaria{
 private final AutorizarLecturaGanaderia auth;private final RepositorioAgendaSanitaria repo;
 public ConsultarAgendaSanitaria(AutorizarLecturaGanaderia a,RepositorioAgendaSanitaria r){auth=a;repo=r;}
 public List<ActividadSanitaria> ejecutar(UUID actor,UUID g,UUID animal,TipoActividadSanitaria tipo,EstadoActividadSanitaria estado) {
  return ejecutar(actor,g,animal,tipo,estado,null,null,null);
 }
 public List<ActividadSanitaria> ejecutar(UUID actor,UUID g,UUID animal,TipoActividadSanitaria tipo,EstadoActividadSanitaria estado,
         LocalDate desde, LocalDate hasta, Integer limite) {
  auth.autorizar(actor,g);
  if ((desde == null) != (hasta == null) || desde != null && (hasta.isBefore(desde)
          || ChronoUnit.DAYS.between(desde,hasta) > 365)) throw new DatoSanitarioInvalidoException("periodo");
  if (limite != null && (limite < 1 || limite > 100)) throw new DatoSanitarioInvalidoException("limite");
  return repo.listar(g,animal,tipo,estado,desde,hasta,limite);
 }
}
