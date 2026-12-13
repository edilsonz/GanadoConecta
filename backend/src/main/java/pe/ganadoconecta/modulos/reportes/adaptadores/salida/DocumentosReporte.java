package pe.ganadoconecta.modulos.reportes.adaptadores.salida;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.text.Normalizer;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.apache.pdfbox.pdmodel.*;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import pe.ganadoconecta.modulos.reportes.aplicacion.ConsultarReportesGanaderos.*;
import pe.ganadoconecta.modulos.reportes.aplicacion.ExportarReporte;

public final class DocumentosReporte implements ExportarReporte.Generador {
    private static final ZoneId LIMA = ZoneId.of("America/Lima");
    private static final DateTimeFormatter FECHA = DateTimeFormatter.ofPattern("dd/MM/uuuu", Locale.of("es","PE"));
    private static final Color BOSQUE = new Color(18, 61, 43);
    private static final Color TEXTO = new Color(43, 54, 49);
    private static final Color GRIS = new Color(88, 104, 94);
    private static final Color PALIDO = new Color(234, 243, 237);

    record Tabla(String nombre, List<String> columnas, List<List<?>> filas) {}

    @Override public byte[] generar(Reporte r, Periodo p, Instant generado, ExportarReporte.Formato formato)
            throws IOException {
        var cabecera = List.of(r.ganaderia(), "Reporte ganadero",
                "Período " + FECHA.format(p.desde()) + " – " + FECHA.format(p.hasta()),
                "Generado " + FECHA.format(generado.atZone(LIMA)) + " (Lima)",
                r.animal() == null ? "Todos los animales" : "Animal: " + r.animal());
        var tablas = tablas(r);
        return formato == ExportarReporte.Formato.PDF ? pdf(cabecera, tablas, r)
                : excel(cabecera, tablas, p, generado.atZone(LIMA).toLocalDate());
    }

    private static List<Tabla> tablas(Reporte r) {
        var inventario = new ArrayList<List<?>>();
        inventario.add(List.of("Total actual", r.inventario().total()));
        inventario.add(List.of("Activos", r.inventario().activos()));
        inventario.add(List.of("Vendidos", r.inventario().vendidos()));
        r.inventario().categorias().forEach(c -> inventario.add(List.of(etiqueta(c.tipo()), c.total())));
        var sanitario = new ArrayList<List<?>>();
        sanitario.add(List.of("Eventos confirmados", r.sanidad().total()));
        r.sanidad().porTipo().forEach(c -> sanitario.add(List.of(etiqueta(c.tipo()), c.total())));
        var rep = r.reproduccion();
        var peso = new ArrayList<List<?>>();
        r.peso().mediciones().forEach(p -> peso.add(List.of(p.fecha(), p.kilos(),
                p.variacion() == null ? "Sin anterior" : p.variacion())));
        var actividades = new ArrayList<List<?>>();
        actividades.add(List.of("Total", r.actividades().total(), r.actividades().campanas()));
        r.actividades().estados().forEach(e -> actividades.add(List.of(etiqueta(e.tipo()), e.total(),
                r.actividades().estadosCampanas().stream().filter(c -> c.tipo().equals(e.tipo()))
                        .findFirst().map(EventosPorTipo::total).orElse(0L))));
        return List.of(
                new Tabla("Inventario", List.of("Categoría o estado", "Bovinos"), inventario),
                new Tabla("Sanidad", List.of("Evento", "Registros"), sanitario),
                new Tabla("Reproducción", List.of("Indicador", "Registros"), List.of(
                        List.of("Montas", rep.montas()), List.of("Inseminaciones", rep.inseminaciones()),
                        List.of("Evaluaciones de gestación", rep.evaluaciones()),
                        List.of("Evaluaciones confirmadas", rep.confirmadas()),
                        List.of("Evaluaciones no confirmadas", rep.noConfirmadas()),
                        List.of("Evaluaciones indeterminadas", rep.indeterminadas()),
                        List.of("Partos registrados", rep.partos()), List.of("Crías vinculadas a partos", rep.crias()))),
                new Tabla("Resumen de peso", List.of("Indicador", "Valor"), List.of(
                        List.of("Mediciones en el período", r.peso().total()), List.of("Último peso (kg)",
                                r.peso().ultimo() == null ? "Sin datos" : r.peso().ultimo().kilos()))),
                new Tabla("Pesajes", List.of("Fecha", "Peso (kg)", "Variación (kg)"), peso),
                new Tabla("Actividades y campañas", List.of("Estado", "Actividades", "Campañas"), actividades));
    }

    private static String etiqueta(String clave) {
        return switch (clave) {
            case "VACUNACION" -> "Vacunación";
            case "DESPARASITACION" -> "Desparasitación";
            case "REVISION_VETERINARIA" -> "Revisión veterinaria";
            case "BANO_ANTIPARASITARIO" -> "Baño antiparasitario";
            case "SIN_CATEGORIA" -> "Sin categoría";
            default -> textoFormateado(clave.toLowerCase(Locale.of("es", "PE")).replace('_',' '));
        };
    }

    private static String textoFormateado(String texto) {
        return texto.isEmpty() ? texto : Character.toUpperCase(texto.charAt(0)) + texto.substring(1);
    }

    private static byte[] excel(List<String> cabecera, List<Tabla> tablas, Periodo periodo, LocalDate generacion)
            throws IOException {
        try (var libro = new XSSFWorkbook(); var salida = new ByteArrayOutputStream()) {
            // POI genera el XF base pero deja `cellStyles` ausente en libros nuevos.
            // Declarar Normal conecta ese XF con el estilo predeterminado OOXML.
            var esquema = libro.getStylesSource().getCTStylesheet();
            if (!esquema.isSetCellStyles()) {
                String ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
                // El esquema reducido de POI no incluye la clase CTCellStyles.
                try (var xml = esquema.newCursor()) {
                    xml.toEndToken();
                    xml.beginElement("cellStyles", ns);
                    xml.insertAttributeWithValue("count", "1");
                    xml.beginElement("cellStyle", ns);
                    xml.insertAttributeWithValue("name", "Normal");
                    xml.insertAttributeWithValue("xfId", "0");
                    xml.insertAttributeWithValue("builtinId", "0");
                }
            }
            var negrita = libro.createFont();
            negrita.setBold(true);
            negrita.setColor(IndexedColors.WHITE.getIndex());
            var titulo = libro.createCellStyle();
            titulo.setFont(negrita);
            titulo.setFillForegroundColor(IndexedColors.DARK_GREEN.getIndex());
            titulo.setVerticalAlignment(VerticalAlignment.CENTER);
            titulo.setWrapText(true);
            titulo.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            var formato = libro.getCreationHelper().createDataFormat();
            var fecha = estilosDatos(libro, formato.getFormat("dd/mm/yyyy"), HorizontalAlignment.CENTER);
            var entero = estilosDatos(libro, formato.getFormat("#,##0"), HorizontalAlignment.RIGHT);
            var decimal = estilosDatos(libro, formato.getFormat("#,##0.###"), HorizontalAlignment.RIGHT);
            var texto = estilosDatos(libro, formato.getFormat("General"), HorizontalAlignment.LEFT);
            var portada = libro.createSheet("GanadoConecta");
            for (int i=0; i<cabecera.size(); i++) {
                var fila = portada.createRow(i);
                fila.setHeightInPoints(i == 0 ? 30 : 22);
                var celda = fila.createCell(0);
                celda.setCellValue(cabecera.get(i));
                celda.setCellStyle(i == 0 ? titulo : texto[0]);
            }
            portada.getRow(0).setHeightInPoints(35);
            portada.setColumnWidth(0, 64*256);
            portada.setColumnWidth(1, 18*256);
            portada.getRow(0).getCell(0).setCellStyle(titulo);
            portada.createRow(6).createCell(0).setCellValue("Inventario actual; eventos y actividades del período inclusivo en Lima.");
            portada.createRow(7).createCell(0).setCellValue("La evolución individual utiliza mediciones en kilogramos.");
            fechaPortada(portada, 9, "Inicio del período", periodo.desde(), fecha[0]);
            fechaPortada(portada, 10, "Fin del período", periodo.hasta(), fecha[0]);
            fechaPortada(portada, 11, "Generado en Lima", generacion, fecha[0]);
            for (var tabla : tablas) {
                var hoja = libro.createSheet(tabla.nombre());
                var primera = hoja.createRow(0);
                primera.setHeightInPoints(27);
                for (int i=0; i<tabla.columnas().size(); i++) {
                    var celda = primera.createCell(i);
                    celda.setCellValue(tabla.columnas().get(i));
                    celda.setCellStyle(titulo);
                    hoja.setColumnWidth(i, (i == 0 ? "Pesajes".equals(tabla.nombre()) ? 18 : 37 : 18)*256);
                }
                int fila = 1;
                for (var valores : tabla.filas()) {
                    var registro = hoja.createRow(fila++);
                    int franja = (fila + 1) % 2;
                    registro.setHeightInPoints(19);
                    for (int i=0; i<valores.size(); i++) {
                        var celda = registro.createCell(i);
                        switch (valores.get(i)) {
                            case LocalDate dia -> { celda.setCellValue(dia); celda.setCellStyle(fecha[franja]); }
                            case Number cantidad -> {
                                celda.setCellValue(cantidad.doubleValue());
                                celda.setCellStyle((cantidad instanceof BigDecimal ? decimal : entero)[franja]);
                            }
                            default -> {
                                celda.setCellValue(valores.get(i).toString());
                                celda.setCellStyle(texto[franja]);
                            }
                        }
                    }
                }
                hoja.createFreezePane(0,1);
                hoja.setAutoFilter(new CellRangeAddress(0,Math.max(0,fila-1),0,tabla.columnas().size()-1));
            }
            libro.write(salida);
            return salida.toByteArray();
        }
    }

    private static CellStyle[] estilosDatos(Workbook libro, short formato, HorizontalAlignment alineacion) {
        var base = libro.createCellStyle();
        base.setDataFormat(formato);
        base.setAlignment(alineacion);
        base.setVerticalAlignment(VerticalAlignment.CENTER);
        var franja = libro.createCellStyle();
        franja.cloneStyleFrom(base);
        franja.setFillForegroundColor(IndexedColors.PALE_BLUE.getIndex());
        franja.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        return new CellStyle[]{base, franja};
    }

    private static void fechaPortada(Sheet hoja, int indice, String titulo, LocalDate fecha, CellStyle estilo) {
        var fila = hoja.createRow(indice);
        fila.createCell(0).setCellValue(titulo);
        var celda = fila.createCell(1);
        celda.setCellValue(fecha);
        celda.setCellStyle(estilo);
    }

    private static byte[] pdf(List<String> cabecera, List<Tabla> tablas, Reporte reporte) throws IOException {
        try (var doc = new PDDocument(); var salida = new ByteArrayOutputStream()) {
            try (var paginas = new PaginasPdf(doc, cabecera)) {
                paginas.resumen(reporte);
                for (var tabla : tablas) {
                    if ("Pesajes".equals(tabla.nombre()) && !reporte.peso().mediciones().isEmpty()) {
                        paginas.grafico(reporte.peso().mediciones());
                    }
                    paginas.tabla(tabla);
                }
            }
            doc.save(salida);
            return salida.toByteArray();
        }
    }

    private static final class PaginasPdf implements AutoCloseable {
        private final PDDocument documento;
        private final List<String> cabecera;
        private final PDType1Font normal = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
        private final PDType1Font negrita = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);
        private PDPageContentStream dibujo;
        private float y;

        PaginasPdf(PDDocument documento, List<String> cabecera) throws IOException {
            this.documento = documento;
            this.cabecera = cabecera;
            nueva();
        }

        private void nueva() throws IOException {
            close();
            var pagina = new PDPage(PDRectangle.A4);
            documento.addPage(pagina);
            dibujo = new PDPageContentStream(documento, pagina);
            dibujo.setNonStrokingColor(BOSQUE);
            dibujo.addRect(42, 781, 510, 31);
            dibujo.fill();
            linea(dibujo,negrita,15,Color.WHITE,54,791,"GanadoConecta");
            linea(dibujo,normal,10,Color.WHITE,391,793,cabecera.get(1));
            y = 763;
            textoEnvuelto(cabecera.get(0), negrita, 12, BOSQUE);
            textoEnvuelto(cabecera.get(4), normal, 10, TEXTO);
            linea(dibujo,normal,9,GRIS,44,y,cabecera.get(2));
            linea(dibujo,normal,9,GRIS,358,y,cabecera.get(3));
            y -= 19;
            dibujo.setStrokingColor(new Color(196,210,201));
            dibujo.moveTo(42,54); dibujo.lineTo(552,54); dibujo.stroke();
            linea(dibujo,normal,9,GRIS,44,39,"GanadoConecta | Reporte privado");
            linea(dibujo,normal,9,GRIS,486,39,"Página " + documento.getNumberOfPages());
        }

        private void textoEnvuelto(String texto, PDType1Font fuente, float tam, Color color) throws IOException {
            String pendiente = Normalizer.normalize(texto, Normalizer.Form.NFC).replaceAll("\\s+", " ").strip();
            while (!pendiente.isEmpty()) {
                int longitud = longitudVisible(fuente, tam, 495, pendiente);
                if (longitud < pendiente.length()) {
                    int corte = pendiente.lastIndexOf(' ', longitud);
                    if (corte > 0) longitud = corte;
                }
                linea(dibujo,fuente,tam,color,44,y,pendiente.substring(0,longitud));
                pendiente = pendiente.substring(longitud).stripLeading();
                y -= 15;
            }
        }

        void resumen(Reporte reporte) throws IOException {
            String[] etiquetas = {"Bovinos", "Eventos sanitarios", "Evaluaciones", "Actividades"};
            long[] totales = {reporte.inventario().total(), reporte.sanidad().total(),
                    reporte.reproduccion().evaluaciones(), reporte.actividades().total()};
            for (int i=0; i<etiquetas.length; i++) {
                float x = 43+i*129;
                dibujo.setNonStrokingColor(PALIDO);
                dibujo.addRect(x, y-33, 122, 36);
                dibujo.fill();
                linea(dibujo,normal,9,GRIS,x+8,y-9,etiquetas[i]);
                linea(dibujo,negrita,14,BOSQUE,x+8,y-25,Long.toString(totales[i]));
            }
            y -= 53;
        }

        void tabla(Tabla tabla) throws IOException {
            float minimo = 78 + Math.min(tabla.filas().size(),3) * 17;
            if (y < minimo) nueva();
            encabezado(tabla);
            for (var fila : tabla.filas()) {
                if (y < 76) {
                    nueva();
                    encabezado(tabla);
                }
                y -= 17;
                for (int i = 0; i < fila.size(); i++) {
                    String texto = switch(fila.get(i)) {
                        case LocalDate dia -> FECHA.format(dia);
                        case BigDecimal decimal -> decimal.stripTrailingZeros().toPlainString().replace('.',',');
                        default -> fila.get(i).toString();
                    };
                    linea(dibujo,normal,10,TEXTO,columna(tabla,i),y,texto);
                }
            }
            if (tabla.filas().isEmpty()) {
                y -= 17;
                linea(dibujo,normal,10,TEXTO,48,y,"Sin registros para este filtro.");
            }
            y -= 26;
        }

        void grafico(List<Medicion> puntos) throws IOException {
            if (y < 248) nueva();
            linea(dibujo,negrita,14,BOSQUE,44,y,"Evolución de peso (kg)");
            var pesos = puntos.stream().map(Medicion::kilos).mapToDouble(BigDecimal::doubleValue).summaryStatistics();
            double minimo = pesos.getMin(), maximo = pesos.getMax();
            String rango = puntos.size() == 1 ? "Una medición registrada: " + documentoKg(minimo)
                    : "Rango observado: " + documentoKg(minimo) + " - " + documentoKg(maximo);
            linea(dibujo,normal,9,GRIS,44,y-15,rango);
            double margen = Math.max(0.1, (maximo - minimo)*0.08);
            if (minimo == maximo) margen = Math.max(1, minimo * 0.03);
            double mitad = (maximo + minimo) / 2;
            double paso = pasoLegible((maximo - minimo + 2*margen)/4);
            double inferior = Math.max(0, Math.floor((mitad - 2*paso)/paso)*paso);
            double superior = Math.ceil((maximo + margen)/paso)*paso;
            float arriba=y-35, abajo=arriba-95, izq=98, der=535;
            dibujo.setStrokingColor(new Color(213,224,216));
            for (double marca=inferior; marca <= superior + paso*.01; marca+=paso) {
                float h = abajo + (arriba-abajo)*(float)((marca-inferior)/(superior-inferior));
                dibujo.moveTo(izq,h);
                dibujo.lineTo(der,h);
                dibujo.stroke();
                linea(dibujo,normal,8,GRIS,44,h-2,documentoKg(marca));
            }
            long inicial=puntos.getFirst().fecha().toEpochDay(), finalDia=puntos.getLast().fecha().toEpochDay();
            dibujo.setNonStrokingColor(BOSQUE);
            for (var medicion : puntos) {
                long dia=medicion.fecha().toEpochDay();
                float x = inicial==finalDia ? (izq+der)/2
                        : izq + (der-izq) * (dia-inicial) / (finalDia-inicial);
                float h = abajo + (arriba-abajo)*(float)((medicion.kilos().doubleValue()-inferior)/(superior-inferior));
                dibujo.addRect(x-2.5f,h-2.5f,5,5);
            }
            dibujo.fill();

            var fechas = puntos.stream().map(Medicion::fecha).distinct().toList();
            float anterior = izq-50;
            for (int i=0; i<fechas.size(); i++) {
                var fecha = fechas.get(i);
                float x = inicial == finalDia ? (izq+der)/2
                        : izq + (der-izq) * (fecha.toEpochDay()-inicial) / (finalDia-inicial);
                boolean ultima = i == fechas.size()-1;
                if (!ultima && i != 0 && (x-anterior < 55 || der-x < 58)) continue;
                String etiqueta = FECHA.format(fecha);
                float ancho = normal.getStringWidth(etiqueta)*9/1000;
                float izquierda = Math.max(44, Math.min(541-ancho, x-ancho/2));
                linea(dibujo,normal,9,GRIS,izquierda,abajo-16,etiqueta);
                anterior = x;
            }
            y = abajo-34;
        }

        private static double pasoLegible(double objetivo) {
            double potencia = Math.pow(10,Math.floor(Math.log10(objetivo)));
            double relativo = objetivo/potencia;
            return potencia*(relativo <= 1 ? 1 : relativo <= 2 ? 2 : relativo <= 5 ? 5 : 10);
        }

        private void encabezado(Tabla tabla) throws IOException {
            linea(dibujo,negrita,15,BOSQUE,44,y,tabla.nombre());
            y -= 24;
            dibujo.setNonStrokingColor(new Color(228,241,233));
            dibujo.addRect(42, y-5, 510, 20);
            dibujo.fill();
            for (int i=0; i<tabla.columnas().size(); i++) {
                linea(dibujo,negrita,10,BOSQUE,columna(tabla,i),y,tabla.columnas().get(i));
            }
        }

        @Override public void close() throws IOException {
            if (dibujo != null) {
                dibujo.close();
                dibujo = null;
            }
        }
    }

    private static String documentoKg(double valor) {
        return BigDecimal.valueOf(valor).setScale(3, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString().replace('.', ',') + " kg";
    }

    private static float columna(Tabla tabla, int i) {
        if (i==0) return 48;
        return tabla.columnas().size()==2 ? 430 : 274 + (i-1)*138;
    }

    private static int longitudVisible(PDType1Font fuente, float tamanio, float maximo, String texto) throws IOException {
        int indice = 0;
        float ancho = 0;
        while (indice < texto.length()) {
            int cp = texto.codePointAt(indice);
            float caracter;
            try { caracter = fuente.getStringWidth(new String(Character.toChars(cp))); }
            catch (IllegalArgumentException e) { caracter = fuente.getStringWidth("?"); }
            ancho += caracter * tamanio / 1000;
            if (ancho > maximo) break;
            indice += Character.charCount(cp);
        }
        return indice;
    }

    private static void linea(PDPageContentStream salida, PDType1Font fuente, float tamanio, Color color,
            float x, float y, String original) throws IOException {
        var texto = new StringBuilder();
        float ancho = 0;
        for (int cp : original.codePoints().toArray()) {
            String caracter = new String(Character.toChars(cp));
            float longitud;
            try { longitud = fuente.getStringWidth(caracter) * tamanio / 1000; }
            catch (IllegalArgumentException e) { caracter = "?"; longitud = fuente.getStringWidth(caracter)*tamanio/1000; }
            if (ancho + longitud > 550-x-8) { texto.append("..."); break; }
            texto.append(caracter);
            ancho += longitud;
        }
        salida.beginText();
        salida.setFont(fuente,tamanio);
        salida.setNonStrokingColor(color);
        salida.newLineAtOffset(x,y);
        salida.showText(texto.toString());
        salida.endText();
    }
}
