package cl.reparmecanic.taller;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.io.OutputStream;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Locale;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;

/**
 * Lee el auto con un adaptador ELM327 por Bluetooth clásico y manda lo leído al Escáner de repar.mecanic.
 *
 * SEGURIDAD: hace preguntas de LECTURA, con una lista fija que está aquí mismo.
 * Lo único que cambia algo en el auto es «Borrar códigos» (modo 04 de OBD2), y solo después de que
 * el mecánico lo confirma en esta pantalla. No cambia sesiones, no programa, no activa nada.
 * La página web no puede mandarle comandos: solo abre esta pantalla en modo «leer» o «borrar».
 */
public class LeerAutoActivity extends Activity {
    private static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private static final String VERSION = "1.4.0";
    /** El vehículo es diésel (lo dice el Escáner): no se juzgan el MAP, la mariposa ni la sonda como en bencina. */
    private static volatile boolean diesel;
    private static final String SITIO = "https://taller-seven-rust.vercel.app/escaner";
    private static final int PERMISO = 1;
    private static final int PRENDER = 2;

    /** Modo 01: datos en vivo de respaldo, si el auto no dice cuáles tiene. Si lo dice, se leen todos los que tiene. */
    /** Datos clave que se piden aunque el auto no los anote como disponibles. */
    private static final String[] PREGUNTAR_IGUAL = { "010B", "0110", "010A", "0122", "0123", "0133", "0142", "0146", "015C", "015E" };
    private static final String[] DATOS = {
        "0104", "0105", "0106", "0107", "0108", "0109", "010B", "010C", "010D", "010E", "010F", "0110",
        "0111", "0114", "0115", "011F", "0121", "012F", "0133", "0142", "0146", "015C",
    };
    /** Modo 02: el cuadro congelado (cómo estaba el motor cuando se guardó la falla). */
    private static final String[] CONGELADO = { "020200", "020400", "020500", "020600", "020700", "020B00", "020C00", "020D00", "021100" };

    private LinearLayout caja;
    private TextView tituloVista;
    private TextView estado;
    private ProgressBar barra;
    private volatile boolean cancelado;
    /** El mecánico pidió borrar los códigos (y ya lo confirmó). */
    private boolean borrar;
    private String vehiculo = "";
    private BluetoothSocket socket;
    /** La lectura terminada, mientras se miran los datos en vivo. */
    private JSONObject resultado;
    private volatile boolean enVivo;
    /** Solo ver los datos en vivo (se abrió desde el Escáner con «Volver a los datos en vivo»). */
    private boolean soloVivo;
    /** Se pidió una lectura nueva mientras corrían los datos en vivo: se cortan sin enviar. */
    private volatile boolean descartarVivo;
    private final Object candadoVivo = new Object();
    private JSONArray tiemposVivo = new JSONArray();
    private Map<Integer, JSONArray> seriesVivo = new LinkedHashMap<>();
    private List<Integer> pidsActivos = new ArrayList<>();
    /** Los PID que contestó el auto en el modo 01 (se usan también para el cuadro congelado y en vivo). */
    private List<String> soportados = new ArrayList<>();
    /** El ELM327 elegido y el protocolo del auto, para volver a conectar si se desconecta a mitad. */
    private BluetoothDevice equipoActual;
    private String protoActual = "";
    private int reconexiones;
    private InputStream entrada;
    private OutputStream salida;

    @Override
    protected void onCreate(Bundle guardado) {
        super.onCreate(guardado);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        int m = (int) (24 * getResources().getDisplayMetrics().density);
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(Color.WHITE);
        LinearLayout raiz = new LinearLayout(this);
        raiz.setOrientation(LinearLayout.VERTICAL);
        raiz.setPadding(m, m, m, m);
        scroll.addView(raiz);

        TextView titulo = new TextView(this);
        tituloVista = titulo;
        titulo.setText("Leer el auto con el ELM327");
        titulo.setTextSize(26);
        titulo.setTypeface(Typeface.DEFAULT_BOLD);
        titulo.setTextColor(Color.rgb(0, 22, 92));
        raiz.addView(titulo);

        TextView nota = new TextView(this);
        nota.setText("Para leer no cambia nada en el auto.\nEl ELM327 debe estar enchufado y con el contacto puesto.\nApp versión " + VERSION + ".");
        nota.setTextSize(16);
        nota.setTextColor(Color.DKGRAY);
        nota.setPadding(0, m / 3, 0, m / 2);
        raiz.addView(nota);

        estado = new TextView(this);
        estado.setTextSize(20);
        estado.setTextColor(Color.BLACK);
        raiz.addView(estado);

        barra = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        barra.setMax(100);
        barra.setVisibility(View.GONE);
        raiz.addView(barra);

        caja = new LinearLayout(this);
        caja.setOrientation(LinearLayout.VERTICAL);
        caja.setPadding(0, m / 2, 0, 0);
        raiz.addView(caja);

        Button salir = boton("Cancelar y volver");
        salir.setOnClickListener(v -> finish());
        raiz.addView(salir);
        setContentView(scroll);
        atender(getIntent());
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        atender(i);
    }

    /** Lo que pide el Escáner: leer, borrar o volver a los datos en vivo (que pueden seguir corriendo). */
    private void atender(Intent i) {
        Uri pedido = i.getData();
        String que = pedido == null ? "leer" : String.valueOf(pedido.getHost());
        if ("vivo".equals(que) && enVivo) return; // ya están corriendo: solo se vuelve a esta pantalla
        if (enVivo) {
            // Se pidió otra cosa: se cortan los datos en vivo sin enviar y se empieza de nuevo.
            descartarVivo = true;
            enVivo = false;
            cerrar();
        }
        borrar = "borrar".equals(que);
        soloVivo = "vivo".equals(que);
        if (pedido != null) {
            String v = pedido.getQueryParameter("vehiculo");
            if (v != null && v.matches("[0-9a-fA-F-]{36}")) vehiculo = v;
            if (!soloVivo) diesel = "diesel".equals(pedido.getQueryParameter("comb"));
        }
        titulo(soloVivo ? "Datos en vivo" : "Leer el auto con el ELM327");
        if (borrar) confirmarBorrado();
        else pedirPermiso();
    }

    private void confirmarBorrado() {
        titulo("Borrar los códigos de falla");
        estado.setText("Esto borra los códigos guardados del motor, el cuadro congelado y los monitores de emisiones (quedan «no listos» hasta que el auto ande un tiempo).\n\n"
            + "Hazlo solo DESPUÉS de reparar. Pon el contacto con el motor APAGADO.\n\nDespués se vuelve a leer el auto para ver si algún código vuelve.");
        caja.removeAllViews();
        Button si = boton("Sí, borrar los códigos");
        si.setTypeface(Typeface.DEFAULT_BOLD);
        si.setOnClickListener(v -> pedirPermiso());
        caja.addView(si);
    }

    private void titulo(String t) {
        tituloVista.setText(t);
    }

    private Button boton(String texto) {
        Button b = new Button(this);
        b.setText(texto);
        b.setTextSize(20);
        b.setAllCaps(false);
        b.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.topMargin = (int) (8 * getResources().getDisplayMetrics().density);
        b.setLayoutParams(lp);
        return b;
    }

    // ===== El escaneo en vivo: los pasos y la red del vehículo, con cada módulo apareciendo cuando contesta. =====
    private static final String[] PASOS_VIVO = {
        "Conectar con el ELM327", "Reconocer cómo habla el auto (protocolo)", "Fallas del motor y datos en vivo",
        "Cuadro congelado", "Buscar los módulos de la red", "Pruebas del computador (modo 06)" };
    private final String[] extraPaso = new String[PASOS_VIVO.length];
    private TextView[] pasosVista;
    private TextView redVista, buscandoVista;
    private LinearLayout modulosVista;
    private int modulosVistos;

    private int dp(int v) {
        return (int) (v * getResources().getDisplayMetrics().density);
    }

    private GradientDrawable fondo(int relleno, int borde) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(relleno);
        g.setCornerRadius(dp(12));
        g.setStroke(dp(2), borde);
        return g;
    }

    /** Arma la vista en vivo (en el hilo de la pantalla). */
    private void mostrarEscaneoVivo() {
        caja.removeAllViews();
        modulosVistos = 0;
        java.util.Arrays.fill(extraPaso, "");
        pasosVista = new TextView[PASOS_VIVO.length];
        for (int i = 0; i < PASOS_VIVO.length; i++) {
            TextView t = new TextView(this);
            t.setTextSize(17);
            t.setPadding(0, dp(3), 0, dp(3));
            pasosVista[i] = t;
            caja.addView(t);
        }
        LinearLayout red = new LinearLayout(this);
        red.setOrientation(LinearLayout.VERTICAL);
        red.setPadding(dp(12), dp(12), dp(12), dp(12));
        red.setBackground(fondo(Color.rgb(247, 249, 253), Color.rgb(214, 219, 230)));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(12);
        red.setLayoutParams(lp);
        TextView conector = new TextView(this);
        conector.setText("🔌 Conector OBD2");
        conector.setTextColor(Color.WHITE);
        conector.setTypeface(Typeface.DEFAULT_BOLD);
        conector.setTextSize(16);
        conector.setPadding(dp(10), dp(6), dp(10), dp(6));
        GradientDrawable c = new GradientDrawable();
        c.setColor(Color.rgb(11, 42, 91));
        c.setCornerRadius(dp(10));
        conector.setBackground(c);
        LinearLayout.LayoutParams cl = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        conector.setLayoutParams(cl);
        red.addView(conector);
        // Los dos cables de la red CAN (CAN-H naranja y CAN-L verde).
        for (int color : new int[] { Color.rgb(224, 123, 0), Color.rgb(27, 138, 62) }) {
            View cable = new View(this);
            cable.setBackgroundColor(color);
            LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(4));
            l.topMargin = dp(6);
            cable.setLayoutParams(l);
            red.addView(cable);
        }
        redVista = new TextView(this);
        redVista.setTextSize(15);
        redVista.setTypeface(Typeface.DEFAULT_BOLD);
        redVista.setTextColor(Color.rgb(60, 74, 99));
        redVista.setPadding(0, dp(4), 0, 0);
        redVista.setText("Red del vehículo");
        red.addView(redVista);
        buscandoVista = new TextView(this);
        buscandoVista.setTextSize(15);
        buscandoVista.setTextColor(Color.rgb(27, 79, 216));
        red.addView(buscandoVista);
        modulosVista = new LinearLayout(this);
        modulosVista.setOrientation(LinearLayout.VERTICAL);
        red.addView(modulosVista);
        caja.addView(red);
        pintarPasos(0);
    }

    private void pintarPasos(int ahora) {
        if (pasosVista == null) return;
        for (int i = 0; i < pasosVista.length; i++) {
            String extra = extraPaso[i].isEmpty() ? "" : " · " + extraPaso[i];
            pasosVista[i].setText((i < ahora ? "✅ " : i == ahora ? "▶ " : "○ ") + PASOS_VIVO[i] + extra);
            pasosVista[i].setTextColor(i < ahora ? Color.rgb(11, 107, 54) : i == ahora ? Color.rgb(0, 22, 92) : Color.GRAY);
            pasosVista[i].setTypeface(i == ahora ? Typeface.DEFAULT_BOLD : Typeface.DEFAULT);
        }
    }

    private void pasoVivo(int i) {
        runOnUiThread(() -> pintarPasos(i));
    }

    private void extraVivo(int i, String texto) {
        extraPaso[i] = texto;
    }

    private void redVivo(String texto) {
        runOnUiThread(() -> { if (redVista != null) redVista.setText(texto); });
    }

    private void buscandoVivo(String texto) {
        runOnUiThread(() -> { if (buscandoVista != null) buscandoVista.setText(texto); });
    }

    private static String nombreRed(String p) {
        switch (p) {
            case "1": return "J1850 PWM (Ford antiguo)";
            case "2": return "J1850 VPW (GM antiguo)";
            case "3": return "ISO 9141-2 (línea K)";
            case "4": return "KWP2000 lento (línea K)";
            case "5": return "KWP2000 rápido (línea K)";
            case "6": return "Red CAN · 11 bits, 500 kbps";
            case "7": return "Red CAN · 29 bits, 500 kbps";
            case "8": return "Red CAN · 11 bits, 250 kbps";
            case "9": return "Red CAN · 29 bits, 250 kbps";
            default: return "Red del vehículo";
        }
    }

    /** Nombre corto del módulo por su dirección estándar; el nombre exacto según la marca se ve en el Escáner. */
    private static String nombreVivo(String id) {
        if (id.equals("7E0") || id.matches("18DA1[0-7]F1")) return "Motor";
        if (id.equals("7E1") || id.matches("18DA1[89A-F]F1")) return "Transmisión";
        return "Módulo " + id;
    }

    /** Une los datos de las tramas CAN (11 o 29 bits) de una respuesta ISO-TP. */
    private static List<Integer> datosCan(String r) {
        List<Integer> d = new ArrayList<>();
        int largo = -1;
        for (String linea : r.toUpperCase(Locale.ROOT).split("[\\r\\n>]+")) {
            String[] t = linea.trim().split("\\s+");
            int k;
            if (t.length >= 2 && t[0].length() == 3) k = 1;
            else if (t.length >= 5 && t[0].length() == 2 && t[0].equals("18")) k = 4;
            else continue;
            try {
                int pci = Integer.parseInt(t[k], 16);
                int desde = k + 1;
                if ((pci >> 4) == 0) { largo = pci & 0xF; d.clear(); }
                else if ((pci >> 4) == 1) { largo = ((pci & 0xF) << 8) | Integer.parseInt(t[k + 1], 16); desde = k + 2; d.clear(); }
                else if ((pci >> 4) != 2) continue;
                for (int x = desde; x < t.length; x++) d.add(Integer.parseInt(t[x], 16));
            } catch (Exception e) {
                // trama rara: se ignora
            }
        }
        if (largo >= 0 && d.size() > largo) return new ArrayList<>(d.subList(0, largo));
        return d;
    }

    /** Los pedidos «1904 + código + FF» para el cuadro congelado de cada falla guardada o pendiente (hasta 20). */
    static List<String> pedidosFoto(List<Integer> d) {
        List<String> salida = new ArrayList<>();
        if (d.size() < 3 || d.get(0) != 0x59 || d.get(1) != 0x02) return salida;
        for (int i = 3; i + 3 < d.size() && salida.size() < 20; i += 4) {
            int a = d.get(i), b = d.get(i + 1), c = d.get(i + 2), st = d.get(i + 3);
            if ((a == 0 && b == 0) || (st & 0x2D) == 0) continue;
            salida.add(String.format(Locale.ROOT, "1904%02X%02X%02XFF", a, b, c));
        }
        return salida;
    }

    /** Cuántas fallas tiene un módulo (UDS 59 02 o KWP 58), o -1 si no dejó leerlas. */
    private static int contarFallas(String dtc, String kwp) {
        List<Integer> u = datosCan(dtc);
        if (u.size() >= 3 && u.get(0) == 0x59 && u.get(1) == 0x02) return (u.size() - 3) / 4;
        List<Integer> k = datosCan(kwp == null ? "" : kwp);
        if (k.size() >= 2 && k.get(0) == 0x58) return k.get(1);
        return -1;
    }

    private void moduloVivo(String id, String dtc, String kwp) {
        int fallas = contarFallas(dtc, kwp);
        runOnUiThread(() -> {
            if (modulosVista == null) return;
            modulosVistos++;
            TextView m = new TextView(this);
            m.setTextSize(17);
            m.setPadding(dp(12), dp(8), dp(12), dp(8));
            String estadoTexto = fallas > 0 ? fallas + (fallas == 1 ? " falla" : " fallas") : fallas == 0 ? "Sin fallas" : "No dejó leer";
            m.setText("● " + nombreVivo(id) + "  (" + id + ")\n     " + estadoTexto);
            int borde = fallas > 0 ? Color.rgb(214, 69, 69) : fallas == 0 ? Color.rgb(159, 216, 179) : Color.rgb(224, 161, 0);
            int relleno = fallas > 0 ? Color.rgb(255, 241, 241) : fallas == 0 ? Color.WHITE : Color.rgb(255, 248, 230);
            m.setTextColor(fallas > 0 ? Color.rgb(180, 35, 24) : fallas == 0 ? Color.rgb(11, 107, 54) : Color.rgb(138, 90, 0));
            m.setBackground(fondo(relleno, borde));
            LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            l.topMargin = dp(8);
            l.leftMargin = dp(16);
            m.setLayoutParams(l);
            modulosVista.addView(m);
        });
    }

    private void decir(String texto, int avance) {
        runOnUiThread(() -> {
            estado.setText(texto);
            if (avance >= 0) {
                barra.setVisibility(View.VISIBLE);
                barra.setProgress(avance);
            }
        });
    }

    private void pedirPermiso() {
        if (Build.VERSION.SDK_INT >= 31 && checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
            estado.setText("Toca «Permitir» para que la app use el Bluetooth.");
            requestPermissions(new String[] { Manifest.permission.BLUETOOTH_CONNECT }, PERMISO);
        } else {
            mostrarEquipos();
        }
    }

    @Override
    public void onRequestPermissionsResult(int codigo, String[] permisos, int[] resultados) {
        super.onRequestPermissionsResult(codigo, permisos, resultados);
        if (codigo != PERMISO) return;
        if (resultados.length > 0 && resultados[0] == PackageManager.PERMISSION_GRANTED) {
            mostrarEquipos();
            return;
        }
        estado.setText("Sin permiso de Bluetooth no se puede leer el auto. Dalo en Ajustes → Apps → repar.mecanic → Permisos → Dispositivos cercanos.");
        Button b = boton("Abrir los ajustes de la app");
        b.setOnClickListener(v -> startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))));
        caja.removeAllViews();
        caja.addView(b);
    }

    @Override
    protected void onActivityResult(int codigo, int resultado, Intent datos) {
        super.onActivityResult(codigo, resultado, datos);
        if (codigo == PRENDER) {
            if (resultado == RESULT_OK) mostrarEquipos();
            else estado.setText("Hay que prender el Bluetooth para leer el auto.");
        }
    }

    private static boolean pareceObd(String nombre) {
        return nombre != null && nombre.toLowerCase(Locale.ROOT).matches(".*(obd|elm|v-?link|vgate|icar|scan|car).*");
    }

    @SuppressWarnings("MissingPermission")
    private void mostrarEquipos() {
        BluetoothManager gestor = (BluetoothManager) getSystemService(BLUETOOTH_SERVICE);
        BluetoothAdapter adaptador = gestor == null ? null : gestor.getAdapter();
        caja.removeAllViews();
        if (adaptador == null) {
            estado.setText("Esta tablet no tiene Bluetooth.");
            return;
        }
        if (!adaptador.isEnabled()) {
            estado.setText("Prendiendo el Bluetooth…");
            startActivityForResult(new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE), PRENDER);
            return;
        }
        Set<BluetoothDevice> pareados = adaptador.getBondedDevices();
        List<BluetoothDevice> obd = new ArrayList<>();
        List<BluetoothDevice> otros = new ArrayList<>();
        for (BluetoothDevice d : pareados) (pareceObd(d.getName()) ? obd : otros).add(d);
        if (obd.isEmpty()) {
            estado.setText("Primero hay que emparejar el ELM327:\n1. Toca «Abrir Bluetooth».\n2. Busca el equipo «OBDII» (o parecido) y tócalo.\n3. Si pide PIN, escribe 1234 (o 0000).\n4. Vuelve aquí.");
        } else {
            estado.setText("Toca tu ELM327:");
        }
        for (BluetoothDevice d : obd) agregarEquipo(d, true);
        Button ajustes = boton("Abrir Bluetooth para emparejar");
        ajustes.setOnClickListener(v -> startActivity(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS)));
        caja.addView(ajustes);
        if (!otros.isEmpty()) {
            TextView t = new TextView(this);
            t.setText("Otros equipos emparejados (si tu ELM327 tiene otro nombre):");
            t.setTextSize(16);
            t.setPadding(0, 24, 0, 0);
            caja.addView(t);
            for (BluetoothDevice d : otros) agregarEquipo(d, false);
        }
    }

    @SuppressWarnings("MissingPermission")
    private void agregarEquipo(BluetoothDevice d, boolean destacado) {
        String nombre = d.getName() == null ? "Sin nombre" : d.getName();
        Button b = boton((destacado ? "🔌 " : "") + nombre + "  ·  " + d.getAddress());
        if (destacado) b.setTypeface(Typeface.DEFAULT_BOLD);
        b.setOnClickListener(v -> leer(d));
        caja.addView(b);
    }

    private void leer(BluetoothDevice equipo) {
        if (soloVivo) caja.removeAllViews();
        else mostrarEscaneoVivo();
        cancelado = false;
        descartarVivo = false;
        new Thread(() -> {
            try {
                decir("Conectando con el ELM327…", 2);
                equipoActual = equipo;
                reconexiones = 0;
                protoActual = "";
                conectar(equipo);
                if (soloVivo) {
                    prepararVivo();
                    seguir = true;
                    runOnUiThread(this::empezarVivo);
                    return;
                }
                JSONObject r = escanear();
                if (cancelado) return;
                if (borrar || r.optBoolean("sin_respuesta") || r.has("corte")) {
                    // Si el ELM327 se cortó, se envía lo que alcanzó a leer (sin la vista en vivo: la conexión ya no está).
                    decir(r.has("corte") ? "El ELM327 se desconectó, pero lo leído se guardó. Abriendo el Escáner…" : "Listo. Abriendo el Escáner…", 100);
                    abrirResultado(r);
                    return;
                }
                resultado = r;
                seguir = true;
                runOnUiThread(this::ofrecerVivo);
            } catch (Exception e) {
                if (cancelado) return;
                runOnUiThread(() -> {
                    estado.setText("No se pudo leer: " + mensaje(e) + "\n\nRevisa que el ELM327 esté enchufado, con el contacto puesto, y que ninguna otra app lo esté usando.");
                    Button otra = boton("Intentar de nuevo");
                    otra.setOnClickListener(v -> mostrarEquipos());
                    caja.addView(otra);
                });
            } finally {
                if (!seguir) cerrar();
            }
        }).start();
    }

    /** La conexión queda abierta para ver los datos en vivo. */
    private volatile boolean seguir;

    /** Para ver solo los datos en vivo: se prepara el ELM327, se reconoce el auto y qué datos tiene. */
    private void prepararVivo() throws Exception {
        decir("Preparando el ELM327…", 5);
        cmd("ATZ", 4000);
        for (String c : new String[] { "ATE0", "ATL0", "ATS1", "ATH1", "ATAT1", "ATSP0" }) cmd(c, 1500);
        decir("Buscando cómo habla el auto…", 30);
        String inicio = cmd("0100", 20000);
        String[] protocolos = { "6", "8", "7", "9", "5", "4", "3", "1", "2" };
        for (int i = 0; !respondio(inicio) && i < protocolos.length && !cancelado; i++) {
            cmd("ATSP" + protocolos[i], 1500);
            inicio = cmd("0100", 8000);
        }
        if (!respondio(inicio)) throw new Exception("el auto no contestó");
        protoActual = cmd("ATDPN", 1500).toUpperCase(Locale.ROOT).trim();
        if (protoActual.length() == 2 && protoActual.charAt(0) == 'A') protoActual = protoActual.substring(1);
        decir("Viendo qué datos tiene el auto…", 60);
        soportados = pidsSoportados("41", inicio, new JSONArray());
        if (!soportados.isEmpty()) {
            for (String extra : PREGUNTAR_IGUAL) {
                if (soportados.contains(extra)) continue;
                String d = datosPid(cmd(extra, 1500), Integer.parseInt(extra.substring(2), 16));
                if (d != null && !d.isEmpty()) soportados.add(extra);
            }
        }
        resultado = new JSONObject();
    }

    private static double numero(String valor) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("-?\\d+(?:[.,]\\d+)?").matcher(valor);
        return m.find() ? Double.parseDouble(m.group().replace(',', '.')) : Double.NaN;
    }

    /**
     * Revisa un dato en vivo con referencias generales (motor caliente). Devuelve null si no se juzga,
     * o {estado, normal}: estado "bien" o "revisar".
     */
    private static String[] revisarVivo(int p, double n, double rpm) {
        if (Double.isNaN(n)) return null;
        boolean ralenti = rpm > 400 && rpm <= 1100;
        if (diesel && (p == 0x0B || p == 0x11 || p == 0x14 || p == 0x15)) return null;
        switch (p) {
            case 0x05: return n > 105 ? new String[] { "revisar", "85 a 105 °C caliente" } : n >= 85 ? new String[] { "bien", "85 a 105 °C caliente" } : null;
            case 0x06: case 0x07: case 0x08: case 0x09: return rango(n, -10, 10, "entre -10 y 10 %");
            case 0x0C: return rpm > 0 && n <= 1500 ? rango(n, 600, 1000, "600 a 1000 rpm en ralentí") : null;
            case 0x0B: return ralenti && n < 90 ? rango(n, 25, 45, "25 a 45 kPa en ralentí") : null;
            case 0x10: return ralenti ? rango(n, 1.5, 9, "2 a 7 g/s en ralentí") : null;
            case 0x04: return ralenti ? rango(n, 10, 45, "15 a 40 % en ralentí") : null;
            case 0x11: return ralenti ? rango(n, 0, 25, "bajo 25 % en ralentí") : null;
            case 0x0F: return n < -30 || n > 70 ? new String[] { "revisar", "cerca del ambiente" } : null;
            case 0x42: return rpm > 400 ? rango(n, 13.2, 14.8, "13,2 a 14,8 V encendido") : rpm >= 0 && rpm < 100 ? rango(n, 12.4, 12.9, "12,4 a 12,8 V apagado") : null;
            default: return null;
        }
    }

    private static String[] rango(double n, double min, double max, String normal) {
        return new String[] { n >= min && n <= max ? "bien" : "revisar", normal };
    }

    /** La gráfica de un dato en vivo: la línea de los últimos valores y la franja de lo normal en verde. */
    private static class Grafica extends View {
        private final float[] datos = new float[120];
        private int n;
        private double[] limites;
        private boolean mal;
        private final Paint linea = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint franja = new Paint();
        private final Paint fondoGrafica = new Paint();

        Grafica(Context c, double[] limites) {
            super(c);
            this.limites = limites;
            linea.setStyle(Paint.Style.STROKE);
            linea.setStrokeWidth(3 * c.getResources().getDisplayMetrics().density);
            franja.setColor(Color.argb(40, 27, 138, 62));
            fondoGrafica.setColor(Color.rgb(247, 249, 252));
        }

        void agregar(double v, boolean mal) {
            if (Double.isNaN(v)) return;
            if (n == datos.length) { System.arraycopy(datos, 1, datos, 0, n - 1); n--; }
            datos[n++] = (float) v;
            this.mal = mal;
            postInvalidate();
        }

        @Override
        protected void onDraw(Canvas c) {
            float w = getWidth(), h = getHeight();
            c.drawRect(0, 0, w, h, fondoGrafica);
            if (n < 2) return;
            float min = Float.MAX_VALUE, max = -Float.MAX_VALUE;
            for (int i = 0; i < n; i++) { min = Math.min(min, datos[i]); max = Math.max(max, datos[i]); }
            if (limites != null) { min = Math.min(min, (float) limites[0]); max = Math.max(max, (float) limites[1]); }
            if (max - min < 1e-6f) { min -= 1; max += 1; }
            float m = (max - min) * 0.08f;
            min -= m;
            max += m;
            final float bajo = min, rango = max - min;
            if (limites != null) c.drawRect(0, h - (float) ((limites[1] - bajo) / rango) * h, w, h - (float) ((limites[0] - bajo) / rango) * h, franja);
            Path p = new Path();
            for (int i = 0; i < n; i++) {
                float x = i * w / (n - 1), y = h - (datos[i] - bajo) / rango * h;
                if (i == 0) p.moveTo(x, y); else p.lineTo(x, y);
            }
            linea.setColor(mal ? Color.rgb(214, 69, 69) : Color.rgb(27, 79, 216));
            c.drawPath(p, linea);
        }
    }

    /** La franja normal de cada dato para la gráfica (motor caliente), o null. */
    private static double[] limitesVivo(int p) {
        switch (p) {
            case 0x05: return new double[] { 85, 105 };
            case 0x06: case 0x07: case 0x08: case 0x09: return new double[] { -10, 10 };
            case 0x0C: return new double[] { 600, 1000 };
            case 0x0B: return new double[] { 25, 45 };
            case 0x10: return new double[] { 2, 7 };
            case 0x04: return new double[] { 15, 40 };
            case 0x11: return new double[] { 0, 25 };
            case 0x14: case 0x15: return new double[] { 0.1, 0.9 };
            case 0x42: return new double[] { 13.2, 14.8 };
            default: return null;
        }
    }

    private static double ultimo(Map<Integer, List<Double>> h, int p) {
        List<Double> l = h.get(p);
        return l == null || l.isEmpty() ? Double.NaN : l.get(l.size() - 1);
    }

    private static String uno1(double v) {
        return String.format(Locale.ROOT, "%.1f", v).replace('.', ',');
    }

    /**
     * El estado del vehículo, sistema por sistema, según los datos en vivo (reglas generales, motor caliente).
     * Cada fila: { "bien" | "atencion" | "revisar" | "falta", texto }.
     */
    private static List<String[]> estadoSistemas(Map<Integer, List<Double>> h) {
        List<String[]> f = new ArrayList<>();
        double rpm = ultimo(h, 0x0C), temp = ultimo(h, 0x05), lt = ultimo(h, 0x07), ct = ultimo(h, 0x06);
        double maf = ultimo(h, 0x10), map = ultimo(h, 0x0B), volt = ultimo(h, 0x42), carga = ultimo(h, 0x04), tps = ultimo(h, 0x11);
        boolean andando = rpm > 400, ralenti = rpm > 400 && rpm <= 1100, caliente = temp >= 80;
        // Temperatura
        if (Double.isNaN(temp)) f.add(new String[] { "falta", "Temperatura: el auto no la entrega." });
        else if (temp > 105) f.add(new String[] { "revisar", "Temperatura: muy caliente (" + Math.round(temp) + " °C). Revisar refrigerante, electroventilador, termostato y bomba de agua." });
        else if (temp < 80) f.add(new String[] { "atencion", "Temperatura: aún frío (" + Math.round(temp) + " °C). Espera 85-105 °C para juzgar mezcla y ralentí." });
        else f.add(new String[] { "bien", "Temperatura: normal (" + Math.round(temp) + " °C)." });
        // Ralentí
        if (Double.isNaN(rpm)) f.add(new String[] { "falta", "Ralentí: el auto no entrega las RPM." });
        else if (!andando) f.add(new String[] { "falta", "Ralentí: motor apagado. Enciéndelo para revisar." });
        else if (!ralenti) f.add(new String[] { "falta", "Ralentí: acelerado (" + Math.round(rpm) + " rpm). Suelta el acelerador para revisarlo." });
        else {
            List<Double> r = h.get(0x0C);
            double mn = Double.MAX_VALUE, mx = 0;
            int cuenta = 0;
            for (int i = Math.max(0, r.size() - 20); i < r.size(); i++) { double x = r.get(i); if (x > 400 && x <= 1100) { mn = Math.min(mn, x); mx = Math.max(mx, x); cuenta++; } }
            if (rpm < 600 || rpm > 1000) f.add(new String[] { caliente ? "revisar" : "atencion", "Ralentí: " + Math.round(rpm) + " rpm (normal 600 a 1000 caliente)." + (caliente ? " Revisar cuerpo de aceleración y tomas de aire." : " En frío es normal más alto.") });
            else if (cuenta >= 8 && mx - mn > 200) f.add(new String[] { "revisar", "Ralentí: inestable, sube y baja " + Math.round(mx - mn) + " rpm. Revisar tomas de aire, cuerpo de aceleración, bujías y bobinas." });
            else f.add(new String[] { "bien", "Ralentí: estable en " + Math.round(rpm) + " rpm." });
        }
        // Cigüeñal y levas: el OBD2 no entrega su señal. El CKP se deduce de las RPM y el avance; el CMP, de los códigos.
        f.add(ciguenalYLevas(h, rpm, ralenti));
        // Mezcla
        if (Double.isNaN(lt) && Double.isNaN(ct)) f.add(new String[] { "falta", "Mezcla: el auto no entrega los ajustes de combustible." });
        else {
            double l = Double.isNaN(lt) ? 0 : lt, total = l + (Double.isNaN(ct) ? 0 : ct);
            if (l > 10 || total > 15) f.add(new String[] { "revisar", "Mezcla: pobre (agrega " + uno1(Math.max(l, total)) + " % de combustible). Revisar tomas de aire, presión de combustible, inyectores y MAF." });
            else if (l < -10 || total < -15) f.add(new String[] { "revisar", "Mezcla: rica (quita " + uno1(-Math.min(l, total)) + " %). Revisar inyectores que goteen, presión alta y sonda." });
            else if (Math.abs(l) > 5) f.add(new String[] { "atencion", "Mezcla: algo " + (l > 0 ? "pobre" : "rica") + " (" + uno1(l) + " %). Aceptable, vigílalo." });
            else f.add(new String[] { "bien", "Mezcla: correcta (" + uno1(l) + " %)." });
        }
        // Aire
        if (Double.isNaN(maf) && Double.isNaN(map)) f.add(new String[] { "falta", "Entrada de aire: el auto no entrega MAF ni MAP." });
        else if (!ralenti) f.add(new String[] { "falta", "Entrada de aire: se juzga en ralentí." });
        else if (!Double.isNaN(maf) && (maf < 1.5 || maf > 9)) f.add(new String[] { "revisar", "Entrada de aire: MAF " + uno1(maf) + " g/s en ralentí (normal 2 a 7). " + (maf < 1.5 ? "Sensor sucio o entra aire después del sensor." : "Carga extra o sensor dañado.") });
        else if (!diesel && !Double.isNaN(map) && map < 90 && (map < 25 || map > 45)) f.add(new String[] { "revisar", "Entrada de aire: MAP " + Math.round(map) + " kPa en ralentí (normal 25 a 45)." });
        else f.add(new String[] { "bien", "Entrada de aire: normal en ralentí" + (Double.isNaN(maf) ? "" : " (MAF " + uno1(maf) + " g/s)") + "." });
        // Sonda delantera
        List<Double> s = h.get(0x14);
        if (!diesel && s != null && !s.isEmpty() && andando && caliente) {
            if (s.size() < 12) f.add(new String[] { "falta", "Sonda de oxígeno: juntando datos… mantén 2500 rpm unos segundos." });
            else {
                double mn = 9, mx = -9;
                int cruces = 0;
                for (int i = Math.max(0, s.size() - 30); i < s.size(); i++) {
                    mn = Math.min(mn, s.get(i)); mx = Math.max(mx, s.get(i));
                    if (i > 0 && (s.get(i) - 0.45) * (s.get(i - 1) - 0.45) < 0) cruces++;
                }
                if (mx - mn < 0.3) f.add(new String[] { "revisar", "Sonda de oxígeno: no oscila (fija en " + uno1(s.get(s.size() - 1)) + " V). Sonda lenta o mezcla muy " + (s.get(s.size() - 1) > 0.45 ? "rica." : "pobre.") });
                else if (cruces < 2) f.add(new String[] { "atencion", "Sonda de oxígeno: oscila poco." });
                else f.add(new String[] { "bien", "Sonda de oxígeno: oscila bien." });
            }
        }
        // Carga en ralentí
        if (ralenti && !Double.isNaN(carga) && carga > 45) f.add(new String[] { "revisar", "Carga del motor: " + Math.round(carga) + " % en ralentí (normal 15 a 40). Motor forzado o MAF que mide de más." });
        else if (!diesel && ralenti && !Double.isNaN(tps) && tps > 25) f.add(new String[] { "revisar", "Mariposa: " + Math.round(tps) + " % sin acelerar. Revisar el sensor de la mariposa." });
        // Batería
        if (!Double.isNaN(volt)) {
            if (andando && volt < 13.2) f.add(new String[] { "revisar", "Alternador: " + uno1(volt) + " V con el motor andando, no carga bien (normal 13,2 a 14,8)." });
            else if (andando && volt > 14.8) f.add(new String[] { "revisar", "Alternador: " + uno1(volt) + " V, sobrecarga. Revisar el regulador." });
            else if (andando) f.add(new String[] { "bien", "Batería y alternador: carga bien (" + uno1(volt) + " V)." });
            else if (volt < 12.4) f.add(new String[] { "atencion", "Batería: " + uno1(volt) + " V con el motor apagado, baja." });
            else f.add(new String[] { "bien", "Batería: buena carga (" + uno1(volt) + " V)." });
        }
        return f;
    }

    /** Sensor del cigüeñal (CKP) y del árbol de levas (CMP), deducidos: el OBD2 no entrega su señal. */
    private static String[] ciguenalYLevas(Map<Integer, List<Double>> h, double rpm, boolean ralenti) {
        String cmp = " Los códigos del árbol de levas (CMP) se revisan en el Escáner.";
        if (Double.isNaN(rpm)) return new String[] { "falta", "Cigüeñal y levas: el auto no entrega las RPM, y sin ellas no se puede juzgar el CKP." };
        List<Double> r = h.get(0x0C);
        int desde = Math.max(0, r.size() - 30);
        boolean corte = false;
        for (int i = desde; i < r.size() && !corte; i++) {
            if (r.get(i) >= 100) continue;
            boolean antes = false, despues = false;
            for (int j = desde; j < i; j++) if (r.get(j) > 400) antes = true;
            for (int j = i + 1; j < r.size(); j++) if (r.get(j) > 400) despues = true;
            corte = antes && despues;
        }
        if (corte && rpm > 400) return new String[] { "revisar", "Cigüeñal (CKP): las RPM caen a 0 y vuelven con el motor andando, la señal se corta. Revisar el sensor, el conector, los cables y la rueda dentada." };
        if (rpm < 50) return new String[] { "falta", "Cigüeñal (CKP): motor detenido. Al dar arranque deben aparecer unas 150 a 300 rpm; si el motor gira y marca 0 rpm, el sensor no da señal." };
        if (rpm <= 400) return new String[] { "bien", "Cigüeñal (CKP): dando arranque, da señal (" + Math.round(rpm) + " rpm)." + cmp };
        List<Double> a = h.get(0x0E);
        if (ralenti && a != null && a.size() >= 8) {
            double mn = Double.MAX_VALUE, mx = -Double.MAX_VALUE;
            for (int i = Math.max(0, a.size() - 20); i < a.size(); i++) { mn = Math.min(mn, a.get(i)); mx = Math.max(mx, a.get(i)); }
            if (mx - mn > 20) return new String[] { "atencion", "Cigüeñal (CKP): el avance salta mucho en ralentí (" + uno1(mn) + " a " + uno1(mx) + " °). Puede ser la señal del cigüeñal o su rueda dentada; revisa también tomas de aire." };
        }
        return new String[] { "bien", "Cigüeñal (CKP): da señal, las RPM llegan sin cortes (" + Math.round(rpm) + " rpm)." + cmp };
    }

    private void pintarEstado(TextView vista, List<String[]> filas) {
        StringBuilder t = new StringBuilder();
        int malos = 0, ojo = 0;
        for (String[] f : filas) {
            if (f[0].equals("revisar")) malos++;
            if (f[0].equals("atencion")) ojo++;
        }
        t.append(malos > 0 ? "❌ Estado del vehículo: " + malos + (malos == 1 ? " cosa" : " cosas") + " a revisar" : ojo > 0 ? "⚠ Estado del vehículo: atención" : "✅ Estado del vehículo: normal").append("\n");
        for (String[] f : filas) t.append("\n").append(f[0].equals("bien") ? "✅ " : f[0].equals("revisar") ? "❌ " : f[0].equals("atencion") ? "⚠ " : "○ ").append(f[1]);
        int borde = malos > 0 ? Color.rgb(214, 69, 69) : ojo > 0 ? Color.rgb(224, 161, 0) : Color.rgb(159, 216, 179);
        int relleno = malos > 0 ? Color.rgb(255, 244, 244) : ojo > 0 ? Color.rgb(255, 250, 235) : Color.rgb(243, 251, 246);
        vista.setText(t.toString());
        vista.setBackground(fondo(relleno, borde));
    }

    private void ofrecerVivo() {
        titulo("Lectura lista");
        barra.setVisibility(View.GONE);
        estado.setText("Ya se leyeron los códigos, los datos y las pruebas del auto.\n\n"
            + "¿Quieres ver los datos en vivo? Se ven cambiar segundo a segundo (por ejemplo, acelerando o esperando que caliente) y la grabación va al Escáner con gráficos.");
        caja.removeAllViews();
        Button vivo = boton("📈 Ver los datos en vivo");
        vivo.setTypeface(Typeface.DEFAULT_BOLD);
        vivo.setOnClickListener(v -> empezarVivo());
        caja.addView(vivo);
        Button enviar = boton("Enviar al Escáner ahora");
        enviar.setOnClickListener(v -> enviarResultado(null));
        caja.addView(enviar);
    }

    /** Los datos en vivo que más sirven, en este orden; se muestran los que el auto tiene (hasta 16). */
    private static final int[] PRIORIDAD_VIVO = {
        0x0C, 0x0D, 0x05, 0x04, 0x8B, 0x7A, 0x7C, 0x70, 0x6D, 0x78, 0x73, 0x87, 0x66, 0x69, 0x85, 0x0B, 0x10, 0x11, 0x0E, 0x06, 0x07, 0x08, 0x09, 0x0F, 0x14, 0x15, 0x18, 0x19, 0x42, 0x5C,
        0x23, 0x59, 0x22, 0x0A, 0x2C, 0x44, 0x24, 0x3C, 0x2F, 0x49, 0x5E, 0x62, 0x46, 0x43, 0x45, 0x4C, 0x5A, 0x33,
    };

    private List<Integer> pidsVivo() {
        List<Integer> lista = new ArrayList<>();
        for (int p : PRIORIDAD_VIVO) {
            String c = String.format(Locale.ROOT, "01%02X", p);
            boolean tiene = soportados.isEmpty() ? java.util.Arrays.asList(DATOS).contains(c) : soportados.contains(c);
            if (tiene && nombreVivo(p) != null) lista.add(p);
            if (lista.size() >= 20) break;
        }
        return lista;
    }

    private void empezarVivo() {
        titulo("Datos en vivo");
        barra.setVisibility(View.GONE);
        estado.setText(soloVivo
            ? "Los valores se actualizan solos mientras el ELM327 esté conectado. En verde lo normal, en rojo lo que hay que revisar (motor caliente)."
            : "Los valores se actualizan solos y siguen mientras el ELM327 esté conectado. En verde lo normal, en rojo lo que hay que revisar (motor caliente).");
        caja.removeAllViews();
        List<Integer> pids = pidsVivo();
        // Arriba: el estado del vehículo, que se recalcula con cada vuelta de lectura.
        TextView estadoAuto = new TextView(this);
        estadoAuto.setTextSize(17);
        estadoAuto.setTextColor(Color.BLACK);
        estadoAuto.setPadding(dp(12), dp(10), dp(12), dp(10));
        estadoAuto.setText("Estado del vehículo: juntando datos…");
        estadoAuto.setBackground(fondo(Color.rgb(247, 249, 253), Color.rgb(201, 209, 222)));
        caja.addView(estadoAuto);
        Map<Integer, TextView> filas = new LinkedHashMap<>();
        Map<Integer, Grafica> graficas = new LinkedHashMap<>();
        for (int p : pids) {
            TextView t = new TextView(this);
            t.setTextSize(19);
            t.setTextColor(Color.BLACK);
            t.setPadding(dp(10), dp(6), dp(10), dp(6));
            t.setText(nombreVivo(p) + ": …");
            LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            l.topMargin = dp(8);
            t.setLayoutParams(l);
            caja.addView(t);
            filas.put(p, t);
            Grafica g = new Grafica(this, limitesVivo(p));
            g.setLayoutParams(new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(46)));
            caja.addView(g);
            graficas.put(p, g);
        }
        Map<Integer, List<Double>> historia = new LinkedHashMap<>();
        TextView aviso = new TextView(this);
        aviso.setTextSize(16);
        aviso.setTextColor(Color.rgb(27, 79, 216));
        aviso.setPadding(0, dp(8), 0, 0);
        if (!soloVivo) {
            Button enviarSigue = boton("📤 Enviar al Escáner (los datos en vivo siguen)");
            enviarSigue.setTypeface(Typeface.DEFAULT_BOLD);
            enviarSigue.setOnClickListener(v -> {
                aviso.setText("Enviado. Los datos en vivo siguen aquí: vuelve con el botón «Volver a los datos en vivo» del Escáner.");
                enviarSinParar();
            });
            caja.addView(enviarSigue);
        }
        caja.addView(aviso);
        Button fin = boton(soloVivo ? "⏹ Detener y desconectar" : "⏹ Detener y enviar al Escáner");
        fin.setOnClickListener(v -> {
            if (soloVivo) {
                enVivo = false;
                finish();
                return;
            }
            enVivo = false;
            fin.setEnabled(false);
            estado.setText("Terminando…");
        });
        caja.addView(fin);
        synchronized (candadoVivo) {
            pidsActivos = pids;
            tiemposVivo = new JSONArray();
            seriesVivo = new LinkedHashMap<>();
            for (int p : pids) seriesVivo.put(p, new JSONArray());
        }
        enVivo = true;
        new Thread(() -> {
            try {
                long inicio = System.currentTimeMillis();
                int paso = 1;
                for (int ciclo = 0; enVivo && !cancelado; ciclo++) {
                    Map<Integer, String> vuelta = new LinkedHashMap<>();
                    double rpm = -1;
                    for (int p : pids) {
                        if (!enVivo || cancelado) break;
                        String hex = datosPid(cmd(String.format(Locale.ROOT, "01%02X", p), 1000), p);
                        vuelta.put(p, hex);
                        String valor = hex.isEmpty() ? "sin dato" : valorVivo(p, hex);
                        if (p == 0x0C && !hex.isEmpty()) rpm = numero(valor);
                        String[] rev = hex.isEmpty() ? null : revisarVivo(p, numero(valor), rpm);
                        double num = hex.isEmpty() ? Double.NaN : (p == 0x14 || p == 0x15) && hex.length() >= 2 ? Integer.parseInt(hex.substring(0, 2), 16) / 200.0 : numero(valor);
                        if (!Double.isNaN(num)) {
                            List<Double> hp = historia.get(p);
                            if (hp == null) { hp = new ArrayList<>(); historia.put(p, hp); }
                            hp.add(num);
                            if (hp.size() > 120) hp.remove(0);
                            graficas.get(p).agregar(num, rev != null && rev[0].equals("revisar"));
                        }
                        String texto = nombreVivo(p) + ": " + valor + (rev == null ? "" : (rev[0].equals("bien") ? "  ✓" : "  ⚠") + "\n   normal: " + rev[1]);
                        TextView t = filas.get(p);
                        runOnUiThread(() -> {
                            t.setText(texto);
                            if (rev == null) { t.setBackground(null); t.setTextColor(Color.BLACK); }
                            else if (rev[0].equals("bien")) { t.setBackground(fondo(Color.WHITE, Color.rgb(159, 216, 179))); t.setTextColor(Color.rgb(11, 80, 40)); }
                            else { t.setBackground(fondo(Color.rgb(255, 241, 241), Color.rgb(214, 69, 69))); t.setTextColor(Color.rgb(180, 35, 24)); }
                        });
                    }
                    List<String[]> sistemas = estadoSistemas(historia);
                    runOnUiThread(() -> pintarEstado(estadoAuto, sistemas));
                    if (ciclo % paso == 0 && vuelta.size() == pids.size()) {
                        synchronized (candadoVivo) {
                            tiemposVivo.put(System.currentTimeMillis() - inicio);
                            for (int p : pids) seriesVivo.get(p).put(vuelta.get(p));
                            // Se guardan hasta 300 vueltas: si se llena, se deja una de cada dos y se graba más espaciado.
                            if (tiemposVivo.length() >= 300) {
                                tiemposVivo = mitad(tiemposVivo);
                                for (int p : pids) seriesVivo.put(p, mitad(seriesVivo.get(p)));
                                paso *= 2;
                            }
                        }
                    }
                }
            } catch (Exception e) {
                // Se cortó la conexión: se manda lo que alcanzó a grabar.
                if (soloVivo && !cancelado && !descartarVivo) runOnUiThread(() -> estado.setText("Se cortó la conexión con el ELM327. Vuelve a conectarlo y entra de nuevo a los datos en vivo."));
            }
            enVivo = false;
            if (cancelado || descartarVivo || soloVivo) return;
            enviarResultado(grabacionHastaAhora());
        }).start();
    }

    /** Lo grabado hasta ahora, sin detener los datos en vivo. */
    private JSONObject grabacionHastaAhora() {
        JSONObject g = new JSONObject();
        try {
            synchronized (candadoVivo) {
                JSONArray nombres = new JSONArray();
                JSONObject valores = new JSONObject();
                for (int p : pidsActivos) {
                    String h = String.format(Locale.ROOT, "%02X", p);
                    nombres.put(h);
                    valores.put(h, new JSONArray(seriesVivo.get(p).toString()));
                }
                g.put("pids", nombres);
                g.put("t", new JSONArray(tiemposVivo.toString()));
                g.put("m", valores);
            }
        } catch (Exception ignorada) {
            // Sin grabación.
        }
        return g;
    }

    /** Envía lo leído al Escáner y deja corriendo los datos en vivo en esta pantalla. */
    private void enviarSinParar() {
        new Thread(() -> {
            try {
                JSONObject copia = new JSONObject(resultado.toString());
                JSONObject g = grabacionHastaAhora();
                if (g.has("t") && g.getJSONArray("t").length() > 0) copia.put("vivo", g);
                copia.put("vivo_sigue", true);
                abrirResultado(copia, false);
            } catch (Exception e) {
                decir("No se pudo enviar: " + mensaje(e), -1);
            }
        }).start();
    }

    private static JSONArray mitad(JSONArray a) throws Exception {
        JSONArray b = new JSONArray();
        for (int i = 0; i < a.length(); i += 2) b.put(a.get(i));
        return b;
    }

    private void enviarResultado(JSONObject grabacion) {
        new Thread(() -> {
            try {
                if (grabacion != null && grabacion.has("t")) resultado.put("vivo", grabacion);
                decir("Listo. Abriendo el Escáner…", 100);
                abrirResultado(resultado);
            } catch (Exception e) {
                decir("No se pudo enviar: " + mensaje(e), -1);
            } finally {
                seguir = false;
                cerrar();
            }
        }).start();
    }

    /** Los bytes que siguen a «41 pid» en la respuesta (del motor si contestan varios), en hexadecimal y sin espacios. */
    private static String datosPid(String respuesta, int pid) {
        String p = String.format(Locale.ROOT, "%02X", pid);
        // CAN 11 bits: se juntan las líneas de cada computador (los datos del DPF, turbo o escape vienen en varias líneas).
        Map<String, List<String>> porEcu = new LinkedHashMap<>();
        Map<String, Integer> largo = new LinkedHashMap<>();
        for (String linea : respuesta.toUpperCase(Locale.ROOT).split("[\\r\\n>]+")) {
            String[] t = linea.trim().split("\\s+");
            if (t.length < 3 || !t[0].matches("7E[89A-F]")) continue;
            try {
                int pci = Integer.parseInt(t[1], 16);
                List<String> d = porEcu.get(t[0]);
                if (d == null) { d = new ArrayList<>(); porEcu.put(t[0], d); }
                if ((pci >> 4) == 0) {
                    d.clear();
                    for (int k = 2; k < t.length && k < 2 + (pci & 0xF); k++) d.add(t[k]);
                    largo.put(t[0], pci & 0xF);
                } else if ((pci >> 4) == 1) {
                    d.clear();
                    largo.put(t[0], ((pci & 0xF) << 8) + Integer.parseInt(t[2], 16));
                    for (int k = 3; k < t.length; k++) d.add(t[k]);
                } else if ((pci >> 4) == 2) {
                    for (int k = 2; k < t.length; k++) d.add(t[k]);
                }
            } catch (NumberFormatException e) {
                // Línea cortada: se ignora.
            }
        }
        String deCan = "";
        for (Map.Entry<String, List<String>> e : porEcu.entrySet()) {
            List<String> d = e.getValue();
            Integer n = largo.get(e.getKey());
            if (n != null && d.size() > n) d = d.subList(0, n);
            if (d.size() < 3 || !d.get(0).equals("41") || !d.get(1).equals(p)) continue;
            StringBuilder sb = new StringBuilder();
            for (int k = 2; k < d.size() && k < 14; k++) sb.append(d.get(k));
            if (deCan.isEmpty() || e.getKey().equals("7E8")) deCan = sb.toString();
        }
        if (!deCan.isEmpty()) return deCan;
        String mejor = "";
        for (String linea : respuesta.toUpperCase(Locale.ROOT).split("[\\r\\n>]+")) {
            String[] t = linea.trim().split("\\s+");
            for (int i = 0; i + 2 < t.length; i++) {
                if (!t[i].equals("41") || !t[i + 1].equals(p)) continue;
                StringBuilder sb = new StringBuilder();
                for (int k = i + 2; k < t.length && k < i + 14; k++) if (t[k].matches("[0-9A-F]{2}")) sb.append(t[k]);
                if (mejor.isEmpty() || linea.trim().startsWith("7E8")) mejor = sb.toString();
                break;
            }
        }
        return mejor;
    }

    private static String nombreVivo(int p) {
        switch (p) {
            case 0x04: return "Carga del motor";
            case 0x05: return "Temperatura del refrigerante";
            case 0x06: return "Ajuste corto banco 1";
            case 0x07: return "Ajuste largo banco 1";
            case 0x08: return "Ajuste corto banco 2";
            case 0x09: return "Ajuste largo banco 2";
            case 0x0A: return "Presión de combustible";
            case 0x0B: return "Presión del múltiple (MAP)";
            case 0x0C: return "RPM";
            case 0x0D: return "Velocidad";
            case 0x0E: return "Avance del encendido";
            case 0x0F: return "Temperatura del aire de admisión";
            case 0x10: return "Flujo de aire (MAF)";
            case 0x11: return "Mariposa";
            case 0x14: return "Sonda O2 B1S1";
            case 0x15: return "Sonda O2 B1S2";
            case 0x18: return "Sonda O2 B2S1";
            case 0x19: return "Sonda O2 B2S2";
            case 0x22: return "Presión del riel (relativa)";
            case 0x23: return "Presión del riel";
            case 0x24: return "Sonda banda ancha B1S1 (lambda)";
            case 0x2C: return "EGR ordenada";
            case 0x2F: return "Nivel de combustible";
            case 0x33: return "Presión barométrica";
            case 0x3C: return "Temperatura del catalizador";
            case 0x42: return "Voltaje del computador";
            case 0x43: return "Carga absoluta";
            case 0x44: return "Lambda pedida";
            case 0x45: return "Mariposa relativa";
            case 0x46: return "Temperatura ambiente";
            case 0x49: return "Pedal del acelerador";
            case 0x4C: return "Mariposa ordenada";
            case 0x59: return "Presión absoluta del riel";
            case 0x5A: return "Pedal relativo";
            case 0x5C: return "Temperatura del aceite";
            case 0x5E: return "Consumo";
            case 0x62: return "Torque real";
            case 0x8B: return "DPF: carga para regenerar";
            case 0x7A: return "DPF: presión diferencial";
            case 0x7C: return "DPF: temperatura de entrada";
            case 0x70: return "Presión del turbo";
            case 0x6D: return "Presión del riel real";
            case 0x78: return "Temperatura de escape";
            case 0x73: return "Presión de escape";
            case 0x87: return "Presión del múltiple";
            case 0x66: return "Flujo de aire (MAF)";
            case 0x69: return "EGR real";
            case 0x85: return "Nivel de AdBlue";
            default: return null;
        }
    }

    /** El valor con su unidad (fórmulas del estándar OBD2, SAE J1979). */
    private static String valorVivo(int p, String hex) {
        int[] b = new int[12];
        for (int i = 0; i < 12 && i * 2 + 2 <= hex.length(); i++) b[i] = Integer.parseInt(hex.substring(i * 2, i * 2 + 2), 16);
        int a = b[0];
        int ab = b[0] * 256 + b[1];
        switch (p) {
            case 0x04: case 0x11: case 0x2C: case 0x2F: case 0x45: case 0x49: case 0x4C: case 0x5A: return uno(a * 100.0 / 255) + " %";
            case 0x05: case 0x0F: case 0x46: case 0x5C: return (a - 40) + " °C";
            case 0x06: case 0x07: case 0x08: case 0x09: return uno((a - 128) * 100.0 / 128) + " %";
            case 0x0A: return (a * 3) + " kPa";
            case 0x0B: case 0x33: return a + " kPa";
            case 0x0C: return (ab / 4) + " rpm";
            case 0x0D: return a + " km/h";
            case 0x0E: return uno(a / 2.0 - 64) + " °";
            case 0x10: return String.format(Locale.ROOT, "%.2f g/s", ab / 100.0);
            case 0x14: case 0x15: case 0x18: case 0x19: return String.format(Locale.ROOT, "%.3f V", a / 200.0);
            case 0x22: return uno(ab * 0.079) + " kPa";
            case 0x23: case 0x59: return (ab * 10) + " kPa";
            case 0x24: case 0x44: return String.format(Locale.ROOT, "%.3f λ", ab * 2.0 / 65536);
            case 0x3C: return uno(ab / 10.0 - 40) + " °C";
            case 0x42: return String.format(Locale.ROOT, "%.2f V", ab / 1000.0);
            case 0x43: return uno(ab * 100.0 / 255) + " %";
            case 0x5E: return String.format(Locale.ROOT, "%.2f L/h", ab / 20.0);
            case 0x62: return (a - 125) + " %";
            case 0x8B: {
                String reg = (b[0] & 1) != 0 ? ((b[1] & 1) != 0 ? " · regenerando" : " · sin regenerar") : "";
                return (b[0] & 0x10) != 0 ? uno(b[2] * 100.0 / 255) + " %" + reg : (reg.isEmpty() ? "sin dato" : reg.substring(3));
            }
            case 0x7A: return String.format(Locale.ROOT, "%.2f kPa", ((short) ((b[1] << 8) | b[2])) / 100.0);
            case 0x7C: case 0x78: return uno((b[1] * 256 + b[2]) / 10.0 - 40) + " °C";
            case 0x70: return uno(((b[0] & 2) != 0 ? b[3] * 256 + b[4] : b[1] * 256 + b[2]) * 0.03125) + " kPa";
            case 0x6D: return (((b[0] & 2) != 0 ? b[3] * 256 + b[4] : b[1] * 256 + b[2]) * 10) + " kPa";
            case 0x73: return String.format(Locale.ROOT, "%.2f kPa", (b[1] * 256 + b[2]) * 0.01);
            case 0x87: return uno((b[1] * 256 + b[2]) / 32.0) + " kPa";
            case 0x66: return String.format(Locale.ROOT, "%.2f g/s", (b[1] * 256 + b[2]) / 32.0);
            case 0x69: return uno(b[2] * 100.0 / 255) + " %";
            case 0x85: return uno(b[5] * 100.0 / 255) + " %";
            default: return hex;
        }
    }

    private static String uno(double v) {
        return String.format(Locale.ROOT, "%.1f", v);
    }

    private static String mensaje(Exception e) {
        String m = e.getMessage();
        return m == null ? e.getClass().getSimpleName() : m;
    }

    @SuppressWarnings("MissingPermission")
    private void conectar(BluetoothDevice equipo) throws Exception {
        BluetoothManager gestor = (BluetoothManager) getSystemService(BLUETOOTH_SERVICE);
        try {
            if (gestor != null && gestor.getAdapter() != null) gestor.getAdapter().cancelDiscovery();
        } catch (SecurityException sinPermiso) {
            // En Android 12+ pide otro permiso; no hace falta para conectar a un equipo emparejado.
        }
        Exception ultima = null;
        for (int intento = 0; intento < 3 && !cancelado; intento++) {
            try {
                if (intento == 0) socket = equipo.createRfcommSocketToServiceRecord(SPP);
                else if (intento == 1) socket = equipo.createInsecureRfcommSocketToServiceRecord(SPP);
                else {
                    Method m = equipo.getClass().getMethod("createRfcommSocket", int.class);
                    socket = (BluetoothSocket) m.invoke(equipo, 1);
                }
                socket.connect();
                entrada = socket.getInputStream();
                salida = socket.getOutputStream();
                return;
            } catch (Exception e) {
                ultima = e;
                cerrar();
            }
        }
        throw new Exception("el ELM327 no aceptó la conexión" + (ultima != null ? " (" + mensaje(ultima) + ")" : ""));
    }

    /** Manda un comando y espera la respuesta hasta el «>» del ELM327. */
    private String cmd(String c, int esperaMs) throws Exception {
        if (cancelado) throw new Exception("cancelado");
        while (entrada.available() > 0) entrada.read();
        salida.write((c + "\r").getBytes(StandardCharsets.US_ASCII));
        salida.flush();
        StringBuilder sb = new StringBuilder();
        long fin = System.currentTimeMillis() + esperaMs;
        while (System.currentTimeMillis() < fin) {
            if (entrada.available() > 0) {
                int b = entrada.read();
                if (b == '>') break;
                if (b > 0) sb.append((char) b);
            } else {
                Thread.sleep(8);
            }
        }
        return sb.toString().replace("\r", "\n").trim();
    }

    /**
     * Algunos ELM327 baratos se reinician con ciertas preguntas (respuestas largas). Si pasa, se vuelve a conectar
     * y se sigue con lo siguiente: la pregunta que lo hizo caer se salta (devuelve vacío).
     */
    private String cmdSeguro(String c, int esperaMs, String que) throws Exception {
        try {
            return cmd(c, esperaMs);
        } catch (Exception e) {
            if (cancelado || !reconectar(que)) throw e;
            return "";
        }
    }

    private boolean reconectar(String que) {
        if (cancelado || equipoActual == null || reconexiones >= 4) return false;
        reconexiones++;
        decir("El ELM327 se desconectó. Volviendo a conectar para seguir con " + que + "…", -1);
        cerrar();
        try {
            Thread.sleep(1500);
            conectar(equipoActual);
            cmd("ATZ", 4000);
            for (String c : new String[] { "ATE0", "ATL0", "ATS1", "ATH1", "ATAT1" }) cmd(c, 1500);
            cmd(protoActual.isEmpty() ? "ATSP0" : "ATSP" + protoActual, 1500);
            return respondio(cmd("0100", 8000));
        } catch (Exception e) {
            return false;
        }
    }

    /** El módulo contestó con su propia dirección de respuesta (la suya + 8), no el motor u otro por él. Cualquier respuesta vale. */
    private static boolean contestoElMismo(String r, String esperado) {
        if (!respondio(r)) return false;
        for (String linea : r.toUpperCase(Locale.ROOT).split("[\\r\\n>]+")) {
            String[] t = linea.trim().split("\\s+");
            String cabeza;
            int resto;
            if (t.length >= 3 && t[0].length() == 3) { cabeza = t[0]; resto = t.length - 1; }
            else if (t.length >= 6) { cabeza = t[0] + t[1] + t[2] + t[3]; resto = t.length - 4; }
            else continue;
            if (cabeza.equals(esperado) && resto >= 2) return true;
        }
        return false;
    }

    private static boolean respondio(String r) {
        String t = r.toUpperCase(Locale.ROOT);
        return !t.isEmpty() && !t.contains("NO DATA") && !t.contains("?") && !t.contains("ERROR") && !t.contains("UNABLE") && !t.contains("STOPPED") && t.matches("(?s).*[0-9A-F]{2}.*");
    }

    private JSONObject escanear() throws Exception {
        JSONObject r = new JSONObject();
        r.put("v", 1);
        r.put("app", VERSION);
        JSONArray obd = new JSONArray();
        decir("Preparando el ELM327…", 5);
        r.put("elm", cmd("ATZ", 4000));
        for (String c : new String[] { "ATE0", "ATL0", "ATS1", "ATH1", "ATAT1", "ATSP0" }) cmd(c, 1500);
        r.put("bateria", cmd("ATRV", 2000));
        pasoVivo(1);
        decir("Buscando cómo habla el auto (puede tardar)…", 10);
        String inicio = cmd("0100", 20000);
        // Algunos ELM327 no reconocen solos el protocolo: se prueban uno por uno.
        String[] protocolos = { "6", "8", "7", "9", "5", "4", "3", "1", "2" };
        for (int i = 0; !respondio(inicio) && i < protocolos.length && !cancelado; i++) {
            decir("Probando otra forma de hablar con el auto (" + (i + 1) + " de " + protocolos.length + ")…", 10);
            cmd("ATSP" + protocolos[i], 1500);
            inicio = cmd("0100", 8000);
        }
        obd.put(par("0100", inicio));
        String proto = cmd("ATDPN", 1500);
        r.put("protocolo", proto);
        protoActual = proto.toUpperCase(Locale.ROOT).trim();
        if (protoActual.length() == 2 && protoActual.charAt(0) == 'A') protoActual = protoActual.substring(1);
        if (!protoActual.matches("[1-9A-C]")) protoActual = "";
        extraVivo(1, nombreRed(protoActual));
        redVivo(nombreRed(protoActual));
        if (!respondio(inicio)) {
            r.put("obd", obd);
            r.put("sin_respuesta", true);
            return r;
        }
        // El auto dice qué datos en vivo tiene (0100, 0120, 0140…: 32 por respuesta) y se leen todos.
        decir("Viendo qué datos en vivo tiene el auto…", 11);
        soportados = pidsSoportados("41", inicio, obd);
        if (!soportados.isEmpty()) extraVivo(2, "el auto ofrece " + soportados.size() + " datos");
        pasoVivo(2);
        String[] datos = soportados.isEmpty() ? DATOS : soportados.toArray(new String[0]);
        // Códigos, monitores, identificación (VIN, calibración, CVN y nombre del computador) y los datos en vivo.
        String[] base = { "0101", "03", "07", "0A", "0902", "0904", "0906", "0908", "090A", "090B" };
        String[] todos = concatenar(base, datos);
        try {
            for (int i = 0; i < todos.length; i++) {
                decir("Leyendo códigos y datos del motor… (" + (i + 1) + " de " + todos.length + ")", 12 + (i * 20 / todos.length));
                obd.put(par(todos[i], cmdSeguro(todos[i], todos[i].startsWith("09") ? 5000 : 3000, "los datos del motor")));
            }
        } catch (Exception e) {
            if (cancelado || obd.length() < 3) throw e;
            r.put("obd", obd);
            r.put("corte", "datos");
            return r;
        }
        // Algunos computadores no anotan en su lista datos que sí tienen (MAP, MAF, presión de combustible…):
        // se les pregunta igual, solo lectura. Si contestan, también entran a los datos en vivo.
        if (!soportados.isEmpty()) {
            try {
                for (String extra : PREGUNTAR_IGUAL) {
                    if (soportados.contains(extra)) continue;
                    decir("Preguntando datos que el auto no anotó en su lista (" + extra.substring(2) + ")…", 32);
                    String rr = cmdSeguro(extra, 1500, "los datos del motor");
                    String d = datosPid(rr, Integer.parseInt(extra.substring(2), 16));
                    if (d != null && !d.isEmpty()) {
                        obd.put(par(extra, rr));
                        soportados.add(extra);
                    }
                }
            } catch (Exception e) {
                if (cancelado) throw e;
            }
        }
        // Lo leído queda guardado desde ya: si el ELM327 se corta más adelante, se envía igual.
        r.put("obd", obd);
        pasoVivo(3);
        try {
            cuadroCongelado(obd);
        } catch (Exception e) {
            if (cancelado) throw e;
            r.put("corte", "congelado");
            return r;
        }
        if (borrar) {
            decir("Borrando los códigos…", 40);
            String b = cmd("04", 8000);
            r.put("borrado", b.toUpperCase(Locale.ROOT).matches("(?s).*\\b44\\b.*"));
            r.put("borrado_r", b);
            Thread.sleep(2000);
            decir("Leyendo otra vez para ver si vuelve algún código…", 42);
            JSONArray despues = new JSONArray();
            for (String c : new String[] { "0101", "03", "07" }) despues.put(par(c, cmd(c, 3000)));
            r.put("despues", despues);
        }
        // Topología: en autos con red CAN de 11 bits se buscan todos los módulos (ABS, airbag, carrocería, tablero…).
        String p = proto.toUpperCase(Locale.ROOT).trim();
        if (p.length() == 2 && p.charAt(0) == 'A') p = p.substring(1);
        // Redes CAN de 11 bits (autos) y de 29 bits (camiones y algunas marcas).
        if (p.equals("6") || p.equals("8") || p.equals("7") || p.equals("9")) {
            JSONArray modulos = new JSONArray();
            r.put("modulos", modulos);
            pasoVivo(4);
            try {
                buscarModulos(modulos, p.equals("7") || p.equals("9"));
            } catch (Exception e) {
                if (cancelado) throw e;
                r.put("corte", "modulos");
                return r;
            }
        }
        // Modo 06 al final: algunos ELM327 baratos se cortan con estas respuestas largas. Si pasa, lo demás ya está leído.
        if (p.equals("6") || p.equals("7") || p.equals("8") || p.equals("9")) {
            pasoVivo(5);
            try {
                pruebasDelComputador(obd);
            } catch (Exception e) {
                if (cancelado) throw e;
                r.put("corte", "pruebas");
            }
        }
        return r;
    }

    /** Cuadro congelado: si hay una falla guardada, todos los datos que el auto guardó en ese momento. */
    private void cuadroCongelado(JSONArray obd) throws Exception {
        String causa = cmd("020200", 3000);
        obd.put(par("020200", causa));
        if (respondio(causa) && !causa.replace(" ", "").toUpperCase(Locale.ROOT).matches("(?s).*42020{6}.*")) {
            List<String> congelado = new ArrayList<>();
            if (soportados.isEmpty()) for (String c : CONGELADO) { if (!c.equals("020200")) congelado.add(c); }
            else for (String c : soportados) {
                congelado.add("02" + c.substring(2) + "00");
            }
            for (int i = 0; i < congelado.size(); i++) {
                decir("Leyendo el cuadro congelado… (" + (i + 1) + " de " + congelado.size() + ")", 32 + (i * 6 / congelado.size()));
                obd.put(par(congelado.get(i), cmdSeguro(congelado.get(i), 3000, "el cuadro congelado")));
            }
        }
    }

    /** Modo 06: los resultados de las pruebas que el computador hace solo (catalizador, sondas, EVAP, fallas de encendido por cilindro…). */
    private void pruebasDelComputador(JSONArray obd) throws Exception {
        decir("Leyendo las pruebas que hizo el computador…", 90);
        String inicio06 = cmdSeguro("0600", 4000, "las pruebas del computador");
        obd.put(par("0600", inicio06));
        if (!respondio(inicio06)) return;
        List<String> mids = pidsSoportados("46", inicio06, obd);
        for (int i = 0; i < mids.size(); i++) {
            String c = "06" + mids.get(i).substring(2);
            decir("Leyendo las pruebas que hizo el computador… (" + (i + 1) + " de " + mids.size() + ")", 90 + (i * 8 / Math.max(1, mids.size())));
            obd.put(par(c, cmdSeguro(c, 4000, "las pruebas del computador")));
        }
    }

    private void buscarModulos(JSONArray modulos, boolean ext) throws Exception {
        String q = "los módulos";
        cmdSeguro("ATCAF1", 1000, q);
        cmdSeguro("ATST19", 1000, q);
        if (ext) cmdSeguro("ATCP18", 1000, q);
        List<Integer> direcciones = new ArrayList<>();
        int conTresPreguntas;
        if (ext) {
            // 29 bits: primero motor (10-17), transmisión (18-1F) y las direcciones más usadas; después todas las demás.
            for (int x : new int[] { 0x10, 0x11, 0x18, 0x19, 0x17, 0x1E, 0x28, 0x29, 0x2A, 0x58, 0x40, 0x60, 0x30, 0x50, 0x98 }) direcciones.add(x);
            conTresPreguntas = direcciones.size();
            for (int x = 0; x <= 0xFF; x++) if (x != 0xF1 && !direcciones.contains(x)) direcciones.add(x);
        } else {
            // Primero las direcciones de los sistemas más comunes (motor, ABS, airbag, carrocería, tablero).
            for (int g : new int[] { 0x7E0, 0x7D0, 0x7C0, 0x7B0, 0x7A0, 0x770, 0x760, 0x750, 0x740, 0x730, 0x720, 0x710, 0x700, 0x790, 0x780 })
                for (int k = 0; k < 8; k++) direcciones.add(g + k);
            conTresPreguntas = direcciones.size();
        }
        for (int i = 0; i < direcciones.size(); i++) {
            int id = direcciones.get(i);
            String h = ext ? String.format(Locale.ROOT, "%02X", id) : String.format(Locale.ROOT, "%03X", id);
            String respuesta = ext ? "18DAF1" + h : String.format(Locale.ROOT, "%03X", id + 8);
            decir("Buscando módulos del auto… (" + (i + 1) + " de " + direcciones.size() + ", encontrados " + modulos.length() + ")", 45 + (i * 43 / direcciones.size()));
            buscandoVivo("Preguntando a la dirección " + (ext ? "18DA" + h + "F1" : h) + "…  (encontrados " + modulos.length() + ")");
            cmdSeguro(ext ? "ATSHDA" + h + "F1" : "ATSH" + h, 1000, q);
            cmdSeguro("ATCRA" + respuesta, 1000, q);
            // Se pregunta de tres formas, todas de lectura: los módulos nuevos contestan a la primera (UDS) y los más
            // antiguos (KWP sobre CAN) a la segunda o la tercera. Cualquier respuesta suya, aunque sea «no sé», vale.
            String[] pruebas = i < conTresPreguntas ? new String[] { "3E00", "22F190", "1800FF00" } : new String[] { "3E00" };
            String presente = "";
            for (String prueba : pruebas) {
                String r = cmdSeguro(prueba, 600, q);
                if (contestoElMismo(r, respuesta)) { presente = r; break; }
            }
            if (presente.isEmpty()) continue;
            JSONObject m = new JSONObject();
            m.put("id", ext ? "18DA" + h + "F1" : h);
            m.put("presente", presente);
            // Identificación estándar de cada módulo (ISO 14229): nombre, número de pieza, versión de software y serie.
            m.put("nombre", cmdSeguro("22F197", 2000, q));
            m.put("pieza", cmdSeguro("22F187", 2000, q));
            m.put("software", cmdSeguro("22F189", 2000, q));
            m.put("serie", cmdSeguro("22F18C", 2000, q));
            String dtc = cmdSeguro("1902FF", 4000, q);
            m.put("dtc", dtc);
            if (dtc.replace(" ", "").contains("7F19") || !respondio(dtc)) m.put("dtc_kwp", cmdSeguro("1800FF00", 4000, q));
            // El cuadro congelado de cada falla de este módulo (UDS 19 04, solo lectura).
            List<String> pedidos = pedidosFoto(datosCan(dtc));
            if (!pedidos.isEmpty()) {
                JSONArray fotos = new JSONArray();
                for (int k = 0; k < pedidos.size(); k++) {
                    buscandoVivo("Leyendo el cuadro congelado de " + nombreVivo(m.getString("id")) + " (" + (k + 1) + " de " + pedidos.size() + ")…");
                    fotos.put(cmdSeguro(pedidos.get(k), 3000, q));
                }
                m.put("fotos", fotos);
            }
            modulos.put(m);
            moduloVivo(m.getString("id"), dtc, m.optString("dtc_kwp", ""));
        }
        buscandoVivo("Búsqueda terminada: " + modulos.length() + (modulos.length() == 1 ? " módulo contestó." : " módulos contestaron."));
        cmdSeguro("ATCRA", 1000, "terminar");
        cmdSeguro(ext ? "ATSHDB33F1" : "ATSH7DF", 1000, "terminar");
    }

    /**
     * Lee los mapas de PID del modo 01. Cada respuesta trae 32 bits: el bit 1 es el PID siguiente, y el último
     * dice si hay otro mapa. Junta lo que dicen todos los computadores (motor, transmisión…).
     */
    private List<String> pidsSoportados(String respuestaHex, String primera, JSONArray obd) throws Exception {
        String servicio = respuestaHex.equals("46") ? "06" : "01";
        Set<Integer> si = new TreeSet<>();
        String r = primera;
        for (int base = 0; base <= 0xE0 && !cancelado; base += 0x20) {
            if (base > 0) {
                if (!si.contains(base)) break;
                String c = servicio + String.format(Locale.ROOT, "%02X", base);
                r = cmd(c, 3000);
                obd.put(par(c, r));
            }
            for (long bits : mapas(r, base, respuestaHex)) for (int i = 0; i < 32; i++) if ((bits & (1L << (31 - i))) != 0) si.add(base + i + 1);
        }
        List<String> lista = new ArrayList<>();
        for (int pid : si) {
            if (pid % 0x20 == 0 || (servicio.equals("01") && (pid == 0x01 || pid == 0x02))) continue;
            lista.add(servicio + String.format(Locale.ROOT, "%02X", pid));
            if (lista.size() >= 120) break;
        }
        return lista;
    }

    /** Los 4 bytes del mapa que viene después de «41 xx» en cada línea de la respuesta. */
    private static List<Long> mapas(String respuesta, int base, String respuestaHex) {
        List<Long> res = new ArrayList<>();
        String pid = String.format(Locale.ROOT, "%02X", base);
        for (String linea : respuesta.toUpperCase(Locale.ROOT).split("[\\r\\n>]+")) {
            String[] t = linea.trim().split("\\s+");
            for (int i = 0; i + 5 < t.length; i++) {
                if (!t[i].equals(respuestaHex) || !t[i + 1].equals(pid)) continue;
                try {
                    long v = 0;
                    for (int k = 2; k < 6; k++) v = (v << 8) | Integer.parseInt(t[i + k], 16);
                    res.add(v);
                } catch (NumberFormatException e) {
                    // Línea cortada: se ignora.
                }
                break;
            }
        }
        return res;
    }

    private static JSONObject par(String c, String respuesta) throws Exception {
        JSONObject o = new JSONObject();
        o.put("c", c);
        o.put("r", respuesta);
        return o;
    }

    private static String[] concatenar(String[]... listas) {
        List<String> todo = new ArrayList<>();
        for (String[] l : listas) for (String s : l) todo.add(s);
        return todo.toArray(new String[0]);
    }

    private void abrirResultado(JSONObject r) {
        abrirResultado(r, true);
    }

    private void abrirResultado(JSONObject r, boolean terminar) {
        String datos = Base64.encodeToString(r.toString().getBytes(StandardCharsets.UTF_8), Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
        String consulta = vehiculo.isEmpty() ? "" : "?vehiculo=" + vehiculo;
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(SITIO + consulta + "#obd=" + datos));
        i.setPackage(getPackageName());
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(i);
        if (terminar) finish();
    }

    private void cerrar() {
        try {
            if (socket != null) socket.close();
        } catch (Exception ignorada) {
            // Ya estaba cerrado.
        }
        socket = null;
    }

    @Override
    protected void onDestroy() {
        cancelado = true;
        cerrar();
        super.onDestroy();
    }
}
