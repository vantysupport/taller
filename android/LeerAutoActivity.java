package cl.reparmecanic.taller;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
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
import java.util.List;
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
    private static final String SITIO = "https://taller-seven-rust.vercel.app/escaner";
    private static final int PERMISO = 1;
    private static final int PRENDER = 2;

    /** Modo 01: datos en vivo de respaldo, si el auto no dice cuáles tiene. Si lo dice, se leen todos los que tiene. */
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
        nota.setText("Para leer no cambia nada en el auto.\nEl ELM327 debe estar enchufado y con el contacto puesto.");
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
        Uri pedido = getIntent().getData();
        if (pedido != null) {
            borrar = "borrar".equals(pedido.getHost());
            String v = pedido.getQueryParameter("vehiculo");
            if (v != null && v.matches("[0-9a-fA-F-]{36}")) vehiculo = v;
        }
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
        caja.removeAllViews();
        cancelado = false;
        new Thread(() -> {
            try {
                decir("Conectando con el ELM327…", 2);
                conectar(equipo);
                JSONObject r = escanear();
                if (cancelado) return;
                decir("Listo. Abriendo el Escáner…", 100);
                abrirResultado(r);
            } catch (Exception e) {
                if (cancelado) return;
                runOnUiThread(() -> {
                    estado.setText("No se pudo leer: " + mensaje(e) + "\n\nRevisa que el ELM327 esté enchufado, con el contacto puesto, y que ninguna otra app lo esté usando.");
                    Button otra = boton("Intentar de nuevo");
                    otra.setOnClickListener(v -> mostrarEquipos());
                    caja.addView(otra);
                });
            } finally {
                cerrar();
            }
        }).start();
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

    private static boolean respondio(String r) {
        String t = r.toUpperCase(Locale.ROOT);
        return !t.isEmpty() && !t.contains("NO DATA") && !t.contains("?") && !t.contains("ERROR") && !t.contains("UNABLE") && !t.contains("STOPPED") && t.matches("(?s).*[0-9A-F]{2}.*");
    }

    private JSONObject escanear() throws Exception {
        JSONObject r = new JSONObject();
        r.put("v", 1);
        JSONArray obd = new JSONArray();
        decir("Preparando el ELM327…", 5);
        r.put("elm", cmd("ATZ", 4000));
        for (String c : new String[] { "ATE0", "ATL0", "ATS1", "ATH1", "ATAT1", "ATSP0" }) cmd(c, 1500);
        r.put("bateria", cmd("ATRV", 2000));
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
        if (!respondio(inicio)) {
            r.put("obd", obd);
            r.put("sin_respuesta", true);
            return r;
        }
        // El auto dice qué datos en vivo tiene (0100, 0120, 0140…: 32 por respuesta) y se leen todos.
        decir("Viendo qué datos en vivo tiene el auto…", 11);
        List<String> soportados = pidsSoportados(inicio, obd);
        String[] datos = soportados.isEmpty() ? DATOS : soportados.toArray(new String[0]);
        String[] base = { "0101", "03", "07", "0A", "0902" };
        String[] todos = concatenar(base, datos, CONGELADO);
        for (int i = 0; i < todos.length; i++) {
            decir("Leyendo códigos y datos del motor… (" + (i + 1) + " de " + todos.length + ")", 12 + (i * 33 / todos.length));
            obd.put(par(todos[i], cmd(todos[i], todos[i].equals("0902") ? 5000 : 3000)));
        }
        r.put("obd", obd);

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
        if (p.equals("6") || p.equals("8")) r.put("modulos", buscarModulos());
        return r;
    }

    private JSONArray buscarModulos() throws Exception {
        JSONArray modulos = new JSONArray();
        cmd("ATCAF1", 1000);
        cmd("ATST19", 1000);
        List<Integer> direcciones = new ArrayList<>();
        for (int id = 0x700; id <= 0x7F7; id++) if ((id & 0xF) < 8 && id != 0x7DF) direcciones.add(id);
        for (int i = 0; i < direcciones.size(); i++) {
            int id = direcciones.get(i);
            String h = String.format(Locale.ROOT, "%03X", id);
            decir("Buscando módulos del auto… (" + (i + 1) + " de " + direcciones.size() + ", encontrados " + modulos.length() + ")", 45 + (i * 40 / direcciones.size()));
            cmd("ATSH" + h, 1000);
            cmd("ATCRA" + String.format(Locale.ROOT, "%03X", id + 8), 1000);
            String presente = cmd("3E00", 600);
            if (!respondio(presente)) continue;
            JSONObject m = new JSONObject();
            m.put("id", h);
            m.put("presente", presente);
            m.put("nombre", cmd("22F197", 2000));
            m.put("pieza", cmd("22F187", 2000));
            String dtc = cmd("1902FF", 4000);
            m.put("dtc", dtc);
            if (dtc.replace(" ", "").contains("7F19")) m.put("dtc_kwp", cmd("1800FF00", 4000));
            modulos.put(m);
        }
        decir("Terminando…", 92);
        cmd("ATCRA", 1000);
        cmd("ATSH7DF", 1000);
        return modulos;
    }

    /**
     * Lee los mapas de PID del modo 01. Cada respuesta trae 32 bits: el bit 1 es el PID siguiente, y el último
     * dice si hay otro mapa. Junta lo que dicen todos los computadores (motor, transmisión…).
     */
    private List<String> pidsSoportados(String primera, JSONArray obd) throws Exception {
        Set<Integer> si = new TreeSet<>();
        String r = primera;
        for (int base = 0; base <= 0xE0 && !cancelado; base += 0x20) {
            if (base > 0) {
                if (!si.contains(base)) break;
                String c = String.format(Locale.ROOT, "01%02X", base);
                r = cmd(c, 3000);
                obd.put(par(c, r));
            }
            for (long bits : mapas(r, base)) for (int i = 0; i < 32; i++) if ((bits & (1L << (31 - i))) != 0) si.add(base + i + 1);
        }
        List<String> lista = new ArrayList<>();
        for (int pid : si) {
            if (pid % 0x20 == 0 || pid == 0x01 || pid == 0x02) continue;
            lista.add(String.format(Locale.ROOT, "01%02X", pid));
            if (lista.size() >= 120) break;
        }
        return lista;
    }

    /** Los 4 bytes del mapa que viene después de «41 xx» en cada línea de la respuesta. */
    private static List<Long> mapas(String respuesta, int base) {
        List<Long> res = new ArrayList<>();
        String pid = String.format(Locale.ROOT, "%02X", base);
        for (String linea : respuesta.toUpperCase(Locale.ROOT).split("[\\r\\n>]+")) {
            String[] t = linea.trim().split("\\s+");
            for (int i = 0; i + 5 < t.length; i++) {
                if (!t[i].equals("41") || !t[i + 1].equals(pid)) continue;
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
        String datos = Base64.encodeToString(r.toString().getBytes(StandardCharsets.UTF_8), Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
        String consulta = vehiculo.isEmpty() ? "" : "?vehiculo=" + vehiculo;
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(SITIO + consulta + "#obd=" + datos));
        i.setPackage(getPackageName());
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(i);
        finish();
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
