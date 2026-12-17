"use client";

/*
 * El auto en 3D con las fallas marcadas sobre la pieza. Se gira con el dedo o el mouse.
 * Carrocería con las medidas de fábrica del modelo (o las típicas de su carrocería), transparente
 * para ver adentro; las piezas con falla en rojo y las que propone el análisis en naranjo.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Box, Car, Eye, RotateCcw, ScanLine, Wrench } from "lucide-react";
import { PIEZAS, type Disposicion } from "@/lib/dibujo";
import { geometria, posiciones, type MarcaAuto, type Medidas, type Punto3 } from "@/lib/auto3d";
import { NOMBRE_ESTADO_CODIGO } from "@/lib/escaner";
import { explicarCodigo } from "@/lib/codigos";

/** Lo que dice el escáner o, si no dice nada, lo que significa el código. */
function descripcion(codigo: string, dada: string) {
  if (dada.trim()) return dada;
  const info = explicarCodigo(codigo.split("-")[0]);
  return info.titulo || "Sin descripción";
}

type Vista = "general" | "motor" | "abajo" | "conductor" | "cabina";
const VISTAS: { valor: Vista; texto: string; Icono: typeof Car }[] = [
  { valor: "general", texto: "Todo el auto", Icono: Car },
  { valor: "motor", texto: "Motor", Icono: Wrench },
  { valor: "abajo", texto: "Por abajo", Icono: ScanLine },
  { valor: "conductor", texto: "Lado conductor", Icono: Box },
  { valor: "cabina", texto: "Desde el asiento", Icono: Eye },
];
const COLOR = { falla: 0xd62828, causa: 0xf08a00 };
const metros = (n: number) => `${n.toFixed(2).replace(".", ",")} m`;

/** Coordenadas de la app (x hacia atrás desde el parachoques) a la escena (adelante = +X, centrado). */
const enEscena = (m: Medidas, [x, y, z]: Punto3) => new THREE.Vector3(m.largo / 2 - x, y, z);

interface Escena {
  renderer: THREE.WebGLRenderer;
  camara: THREE.PerspectiveCamera;
  controles: OrbitControls;
  marcadores: { indice: number; halo: THREE.Mesh; punto: THREE.Mesh; toque: THREE.Mesh; posicion: THREE.Vector3 }[];
  irA: (vista: Vista | THREE.Vector3) => void;
  liberar: () => void;
}

function material(color: number | string, extra: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.15, ...extra });
}

/** Una pieza de referencia (motor, caja, estanque…) con sus aristas marcadas, estilo de manual. */
function bloque(grupo: THREE.Group, tam: [number, number, number], pos: THREE.Vector3, color: number | string = 0xc9d0dc, opacidad = 1) {
  const geo = new THREE.BoxGeometry(...tam);
  const malla = new THREE.Mesh(geo, material(color, opacidad < 1 ? { transparent: true, opacity: opacidad, depthWrite: false } : {}));
  malla.position.copy(pos);
  const aristas = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0x2b3140, transparent: true, opacity: 0.55 }));
  malla.add(aristas);
  grupo.add(malla);
  return malla;
}

function construirAuto(m: Medidas, color: string, disposicion: Disposicion) {
  const g = geometria(m);
  const auto = new THREE.Group();
  const E = (x: number, y: number, z = 0) => enEscena(m, [x, y, z]);

  // Carrocería: el perfil de lado con los pasos de rueda recortados, extruido a lo ancho.
  const forma = new THREE.Shape();
  g.contorno.forEach(([x, y], i) => (i ? forma.lineTo(m.largo / 2 - x, y) : forma.moveTo(m.largo / 2 - x, y)));
  forma.lineTo(m.largo / 2 - g.contorno.at(-1)![0], g.suelo);
  const arco = g.radio + 0.05;
  const beta = Math.asin(Math.min(1, Math.max(0, (g.radio - g.suelo) / arco)));
  for (const eje of [g.ejeTras, g.ejeDel]) {
    const cx = m.largo / 2 - eje;
    for (let i = 0; i <= 16; i++) {
      const a = Math.PI + beta - (i / 16) * (Math.PI + 2 * beta);
      forma.lineTo(cx + arco * Math.cos(a), g.radio + arco * Math.sin(a));
    }
  }
  forma.lineTo(m.largo / 2 - g.contorno[0][0], g.suelo);
  const biselar = { bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.035, bevelSegments: 3, curveSegments: 8 };
  const cuerpoGeo = new THREE.ExtrudeGeometry(forma, { depth: m.ancho - 0.1, ...biselar });
  cuerpoGeo.translate(0, 0, -(m.ancho - 0.1) / 2);
  // El color del auto, aclarado para que se vea lo de adentro.
  const tono = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35);
  const cuerpo = new THREE.Mesh(cuerpoGeo, new THREE.MeshPhysicalMaterial({
    color: tono, transparent: true, opacity: 0.3, roughness: 0.3, metalness: 0.3, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide,
  }));
  cuerpo.renderOrder = 2;
  auto.add(cuerpo);
  auto.add(new THREE.LineSegments(new THREE.EdgesGeometry(cuerpoGeo, 18), new THREE.LineBasicMaterial({ color: 0x1f2633, transparent: true, opacity: 0.6 })));

  // Vidrios.
  const vidrio = new THREE.Shape();
  g.vidrio.forEach(([x, y], i) => (i ? vidrio.lineTo(m.largo / 2 - x, y) : vidrio.moveTo(m.largo / 2 - x, y)));
  const vidrioGeo = new THREE.ExtrudeGeometry(vidrio, { depth: m.ancho - 0.06, bevelEnabled: false });
  vidrioGeo.translate(0, 0, -(m.ancho - 0.06) / 2);
  const vidrios = new THREE.Mesh(vidrioGeo, new THREE.MeshPhysicalMaterial({ color: 0x3d5a80, transparent: true, opacity: 0.16, roughness: 0.05, depthWrite: false }));
  vidrios.renderOrder = 3;
  auto.add(vidrios);

  // Ruedas con llanta y disco de freno.
  const ancho = Math.min(0.26, m.rueda * 0.34);
  for (const eje of [g.ejeDel, g.ejeTras]) for (const lado of [-1, 1]) {
    const rueda = new THREE.Group();
    const neumatico = new THREE.Mesh(new THREE.CylinderGeometry(g.radio, g.radio, ancho, 40), material(0x22252b, { roughness: 0.9, metalness: 0 }));
    const llanta = new THREE.Mesh(new THREE.CylinderGeometry(g.radio * 0.62, g.radio * 0.62, ancho + 0.01, 24), material(0xb9c0ca, { metalness: 0.7, roughness: 0.3 }));
    const disco = new THREE.Mesh(new THREE.CylinderGeometry(g.radio * 0.5, g.radio * 0.5, 0.03, 24), material(0x8d939c, { metalness: 0.6 }));
    disco.position.y = -lado * (ancho / 2 + 0.03);
    rueda.add(neumatico, llanta, disco);
    rueda.rotation.x = Math.PI / 2;
    rueda.position.copy(E(eje, g.radio, lado * (m.ancho / 2 - ancho / 2 - 0.02)));
    auto.add(rueda);
  }

  // Piezas de referencia adentro, para ubicarse.
  const interior = new THREE.Group();
  const vano = (g.cortafuego + 0.08) / 2;
  const longitudinal = disposicion === "longitudinal";
  const motorX = longitudinal ? Math.max(vano, g.ejeDel + 0.12) : vano + 0.05;
  bloque(interior, longitudinal ? [0.7, 0.5, 0.48] : [0.48, 0.5, 0.62], E(motorX, g.altoCapo * 0.52, longitudinal ? 0 : 0.06), 0xb7c0ce);
  bloque(interior, longitudinal ? [0.75, 0.28, 0.3] : [0.36, 0.32, 0.32], longitudinal ? E(motorX + 0.7, 0.42) : E(motorX, g.altoCapo * 0.38, -0.42), 0xc4ccd8);
  bloque(interior, [0.04, g.altoCapo * 0.32, m.ancho - 0.5], E(0.14, g.altoCapo * 0.6), 0x5b6472);
  // Focos, luces traseras y espejos: ayudan a ver dónde es adelante.
  const [fx, fy] = g.contorno[2];
  for (const lado of [-1, 1]) {
    const foco = bloque(interior, [0.08, 0.09, 0.3], E(fx + 0.04, fy - 0.04, lado * (m.ancho / 2 - 0.22)), 0xfff6d5);
    (foco.material as THREE.MeshStandardMaterial).emissive = new THREE.Color(0xfff1b8);
    const cola = bloque(interior, [0.05, 0.1, 0.26], E(m.largo - 0.03, g.altoCapo * 0.82, lado * (m.ancho / 2 - 0.2)), 0xc0261c);
    (cola.material as THREE.MeshStandardMaterial).emissive = new THREE.Color(0x7a0f0a);
    bloque(interior, [0.1, 0.08, 0.14], E(g.cortafuego + 0.2, g.altoCapo + 0.1, lado * (m.ancho / 2 + 0.06)), color);
  }
  const [bat] = posiciones("bateria", m, disposicion);
  if (bat) bloque(interior, [0.24, 0.2, 0.17], enEscena(m, [bat[0], bat[1] - 0.08, bat[2]]), 0x3a404c);
  const [tanque] = posiciones("estanque", m, disposicion);
  if (tanque) bloque(interior, [0.55, 0.2, m.ancho * 0.5], enEscena(m, [tanque[0], g.suelo + 0.12, 0]), 0xc9d0dc);
  // Tablero, volante y asientos.
  bloque(interior, [0.35, 0.22, m.ancho - 0.2], E(g.cortafuego + 0.3, g.altoCapo + 0.02), 0x9aa3b2);
  const volante = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.022, 10, 32), material(0x2b3140));
  volante.position.copy(E(g.cortafuego + 0.62, g.altoCapo + 0.12, -(m.ancho / 2 - 0.45)));
  volante.rotation.y = Math.PI / 2;
  volante.rotation.x = -0.35;
  interior.add(volante);
  const asientoX = g.cortafuego + 1.05;
  for (const lado of [-1, 1]) {
    bloque(interior, [0.5, 0.12, 0.48], E(asientoX, g.suelo + 0.32, lado * (m.ancho / 2 - 0.45)), 0xdfe3ea, 0.55);
    bloque(interior, [0.12, 0.6, 0.48], E(asientoX + 0.28, g.suelo + 0.65, lado * (m.ancho / 2 - 0.45)), 0xdfe3ea, 0.55);
  }
  if (!g.caja && m.carroceria !== "coupe" && asientoX + 0.95 < m.largo - 0.6) {
    bloque(interior, [0.5, 0.12, m.ancho - 0.4], E(asientoX + 0.9, g.suelo + 0.32), 0xdfe3ea, 0.55);
    bloque(interior, [0.12, 0.55, m.ancho - 0.4], E(asientoX + 1.18, g.suelo + 0.62), 0xdfe3ea, 0.55);
  }
  if (g.caja) bloque(interior, [m.largo - g.caja - 0.08, 0.04, m.ancho - 0.2], E((g.caja + m.largo) / 2, g.altoCapo - 0.25), 0xd3d9e3);
  // Escape: del motor hacia atrás, por abajo.
  const escape = new THREE.CatmullRomCurve3([
    E(motorX - 0.15, g.altoCapo * 0.5, 0.1), E(motorX + 0.15, g.suelo + 0.08, 0.05), E(g.ejeDel + 1.0, g.suelo + 0.02, -0.1), E(m.largo - 0.55, g.suelo + 0.05, -0.2), E(m.largo - 0.05, g.suelo + 0.12, -0.3),
  ]);
  interior.add(new THREE.Mesh(new THREE.TubeGeometry(escape, 60, 0.03, 8), material(0x6b4a35, { metalness: 0.5 })));
  auto.add(interior);
  return auto;
}

export default function Auto3D({ medidas, disposicion, color, marcas }: { medidas: Medidas; disposicion?: Disposicion; color: string; marcas: MarcaAuto[] }) {
  const caja = useRef<HTMLDivElement>(null);
  const etiquetas = useRef<HTMLDivElement>(null);
  const escena = useRef<Escena | null>(null);
  const [elegida, setElegida] = useState<number | null>(marcas.length ? 0 : null);
  const [sinWebgl, setSinWebgl] = useState(false);
  const [vista, setVista] = useState<Vista>("general");
  const disp = disposicion ?? medidas.disposicion;
  // Las posiciones de cada marca (una pieza puede estar en dos ruedas).
  const puntos = useMemo(() => marcas.map((m) => posiciones(m.id, medidas, disp).map((p) => enEscena(medidas, p))), [marcas, medidas, disp]);

  useEffect(() => {
    const div = caja.current;
    if (!div) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setSinWebgl(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    div.prepend(renderer.domElement);
    const scene = new THREE.Scene();
    const g = geometria(medidas);
    const camara = new THREE.PerspectiveCamera(38, 1, 0.05, 60);
    const controles = new OrbitControls(camara, renderer.domElement);
    controles.enableDamping = true;
    controles.minDistance = 0.8;
    controles.maxDistance = 14;
    controles.autoRotate = true;
    controles.autoRotateSpeed = 0.6;
    controles.addEventListener("start", () => { controles.autoRotate = false; });

    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a93a3, 1.6));
    const sol = new THREE.DirectionalLight(0xffffff, 1.6);
    sol.position.set(4, 7, 5);
    scene.add(sol);
    const contraluz = new THREE.DirectionalLight(0xdfe8ff, 0.6);
    contraluz.position.set(-5, 3, -4);
    scene.add(contraluz);
    const piso = new THREE.GridHelper(10, 40, 0xb5bdcb, 0xdde2ea);
    scene.add(piso);
    const sombra = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color: 0x1f2633, transparent: true, opacity: 0.14, depthWrite: false }));
    sombra.rotation.x = -Math.PI / 2;
    sombra.scale.set(medidas.largo * 0.58, medidas.ancho * 0.62, 1);
    sombra.position.y = 0.002;
    scene.add(sombra);
    scene.add(construirAuto(medidas, color, disp));

    // Marcadores: punto, halo que late y una esfera más grande e invisible para tocar fácil con el dedo.
    const marcadores: Escena["marcadores"] = [];
    puntos.forEach((lista, indice) => lista.forEach((posicion) => {
      const c = COLOR[marcas[indice].nivel];
      const punto = new THREE.Mesh(new THREE.SphereGeometry(0.06, 24, 16), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.6 }));
      const halo = new THREE.Mesh(new THREE.SphereGeometry(0.13, 24, 16), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.3, depthWrite: false }));
      const toque = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
      for (const o of [punto, halo, toque]) { o.position.copy(posicion); o.renderOrder = 5; scene.add(o); }
      marcadores.push({ indice, halo, punto, toque, posicion });
    }));

    const centro = new THREE.Vector3(0, medidas.alto * 0.42, 0);
    const destinos: Record<Vista, () => [THREE.Vector3, THREE.Vector3]> = {
      general: () => [new THREE.Vector3(medidas.largo * 0.95, medidas.alto * 1.35, medidas.ancho * 2.1), centro.clone()],
      motor: () => {
        const t = enEscena(medidas, [g.cortafuego / 2, g.altoCapo * 0.6, 0]);
        return [t.clone().add(new THREE.Vector3(1.1, 1.7, 0.9)), t];
      },
      abajo: () => [new THREE.Vector3(0.6, -2.4, 1.4), new THREE.Vector3(0, g.suelo, 0)],
      conductor: () => [new THREE.Vector3(0, medidas.alto * 0.7, -medidas.ancho * 3), centro.clone()],
      cabina: () => [enEscena(medidas, [g.cortafuego + 1.45, g.altoCapo + 0.42, -(medidas.ancho / 2 - 0.45)]), enEscena(medidas, [g.cortafuego + 0.2, g.altoCapo, -0.05])],
    };
    let animacion: { desde: [THREE.Vector3, THREE.Vector3]; hasta: [THREE.Vector3, THREE.Vector3]; t: number } | null = null;
    const irA = (v: Vista | THREE.Vector3) => {
      let hasta: [THREE.Vector3, THREE.Vector3];
      if (v instanceof THREE.Vector3) {
        // Acercarse a la pieza sin cambiar mucho el ángulo desde el que se mira.
        const dir = camara.position.clone().sub(controles.target);
        dir.y = Math.max(dir.y, dir.length() * 0.55);
        if (v.y < 0.45 && camara.position.y < 0) dir.y = -Math.abs(dir.y); // lo de abajo se sigue mirando desde abajo
        hasta = [v.clone().add(dir.normalize().multiplyScalar(3)), v.clone()];
      } else hasta = destinos[v]();
      controles.autoRotate = false;
      animacion = { desde: [camara.position.clone(), controles.target.clone()], hasta, t: 0 };
    };
    const [p0, t0] = destinos.general();
    camara.position.copy(p0);
    controles.target.copy(t0);

    const medir = () => {
      const ancho = div.clientWidth;
      const alto = Math.round(Math.min(520, Math.max(300, ancho * 0.66)));
      renderer.setSize(ancho, alto);
      camara.aspect = ancho / alto;
      camara.updateProjectionMatrix();
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(div);

    // Tocar un marcador lo elige.
    const rayo = new THREE.Raycaster();
    let abajo: { x: number; y: number } | null = null;
    const alBajar = (e: PointerEvent) => { abajo = { x: e.clientX, y: e.clientY }; };
    const alSoltar = (e: PointerEvent) => {
      if (!abajo || Math.hypot(e.clientX - abajo.x, e.clientY - abajo.y) > 6) return;
      const r = renderer.domElement.getBoundingClientRect();
      rayo.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camara);
      const golpe = rayo.intersectObjects(marcadores.map((m) => m.toque))[0];
      const m = golpe && marcadores.find((x) => x.toque === golpe.object);
      if (m) { setElegida(m.indice); irA(m.posicion); }
    };
    renderer.domElement.addEventListener("pointerdown", alBajar);
    renderer.domElement.addEventListener("pointerup", alSoltar);

    let visible = true;
    const vigia = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    vigia.observe(div);
    let cuadro = 0;
    const reloj = new THREE.Clock();
    const v = new THREE.Vector3();
    const dibujar = () => {
      cuadro = requestAnimationFrame(dibujar);
      if (!visible || document.hidden) return;
      const dt = reloj.getDelta();
      if (animacion) {
        animacion.t = Math.min(1, animacion.t + dt / 0.7);
        const k = 1 - Math.pow(1 - animacion.t, 3);
        camara.position.lerpVectors(animacion.desde[0], animacion.hasta[0], k);
        controles.target.lerpVectors(animacion.desde[1], animacion.hasta[1], k);
        if (animacion.t >= 1) animacion = null;
      }
      controles.update();
      const latido = 1 + 0.35 * Math.sin(reloj.elapsedTime * 4);
      for (const m of marcadores) m.halo.scale.setScalar(latido);
      sombra.visible = camara.position.y > 0;
      renderer.render(scene, camara);
      // Las etiquetas con el número siguen a cada marcador en la pantalla.
      const capa = etiquetas.current;
      if (capa) {
        const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
        marcadores.forEach((m, i) => {
          const el = capa.children[i] as HTMLElement | undefined;
          if (!el) return;
          v.copy(m.posicion).project(camara);
          const fuera = v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05;
          el.style.display = fuera ? "none" : "";
          el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px)`;
        });
      }
    };
    dibujar();

    escena.current = {
      renderer, camara, controles, marcadores, irA,
      liberar: () => {
        cancelAnimationFrame(cuadro);
        observador.disconnect();
        vigia.disconnect();
        controles.dispose();
        scene.traverse((o) => {
          const malla = o as THREE.Mesh;
          malla.geometry?.dispose();
          const mat = malla.material as THREE.Material | THREE.Material[] | undefined;
          (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose());
        });
        renderer.dispose();
        renderer.domElement.remove();
      },
    };
    return () => { escena.current?.liberar(); escena.current = null; };
  }, [medidas, color, disp, marcas, puntos]);

  const elegir = (i: number) => {
    setElegida(i);
    const p = puntos[i]?.[0];
    if (p) escena.current?.irA(p);
  };
  const cambiarVista = (v: Vista) => { setVista(v); escena.current?.irA(v); };
  const marcaElegida = elegida !== null ? marcas[elegida] : null;
  const etiquetasLista = marcas.flatMap((m, i) => puntos[i].map((_, j) => ({ i, j, m })));

  if (sinWebgl) return <p className="aviso">Este equipo no puede mostrar el auto en 3D. Las fallas están en la lista de abajo.</p>;
  return (
    <div className="auto3d solo-pantalla">
      <p className="auto3d-modelo">
        {medidas.modelo
          ? <><strong>{medidas.modelo}</strong> · medidas de fábrica: {metros(medidas.largo)} de largo, {metros(medidas.ancho)} de ancho, {metros(medidas.alto)} de alto, {metros(medidas.entreEjes)} entre ejes</>
          : <>Forma y medidas típicas de la carrocería (este modelo todavía no está en la lista de medidas)</>}
        {" "}· motor {disp === "longitudinal" ? "longitudinal" : "transversal"}
      </p>
      <div className="auto3d-vistas" role="group" aria-label="Desde dónde mirar">
        {VISTAS.map(({ valor, texto, Icono }) => (
          <button key={valor} type="button" className={`boton ${vista === valor ? "" : "claro"}`} aria-pressed={vista === valor} onClick={() => cambiarVista(valor)}>
            <Icono size={18} aria-hidden="true" /> {texto}
          </button>
        ))}
      </div>
      <div className="auto3d-lienzo" ref={caja} aria-label={`Auto en 3D con ${marcas.length} piezas marcadas. Gíralo con el dedo; acerca o aleja con dos dedos.`}>
        <div className="auto3d-etiquetas" ref={etiquetas}>
          {etiquetasLista.map(({ i, j, m }) => (
            <button key={`${i}-${j}`} type="button" className={`auto3d-etiqueta ${m.nivel}${elegida === i ? " elegida" : ""}`} onClick={() => elegir(i)}>
              <span>{i + 1}</span>{elegida === i && ` ${PIEZAS[m.id].corto}`}
            </button>
          ))}
        </div>
      </div>
      <p className="suave auto3d-ayuda"><RotateCcw size={16} aria-hidden="true" /> Gíralo con el dedo o el mouse; acerca con dos dedos o la rueda. Toca un número para ver la falla.</p>
      {marcas.length === 0 ? (
        <p className="auto3d-sin">No hay fallas que marcar en el auto.</p>
      ) : (
        <ol className="auto3d-lista">
          {marcas.map((m, i) => (
            <li key={m.id} className={`${m.nivel}${elegida === i ? " elegida" : ""}`}>
              <button type="button" onClick={() => elegir(i)} aria-expanded={elegida === i}>
                <span className="auto3d-n">{i + 1}</span>
                <strong>{PIEZAS[m.id].corto}</strong>
                <span className="auto3d-chips">{m.codigos.map((c) => <code key={c.codigo + c.modulo}>{c.codigo}</code>)}{!m.codigos.length && m.nivel === "causa" && <span className="insignia">Lo propone el análisis</span>}</span>
              </button>
              {marcaElegida === m && (
                <div className="auto3d-detalle">
                  {m.codigos.map((c) => (
                    <p key={c.codigo + c.modulo}><code>{c.codigo}</code> {descripcion(c.codigo, c.descripcion)}{c.modulo && <span className="suave"> · {c.modulo}</span>}{c.estado && <span className="insignia">{NOMBRE_ESTADO_CODIGO[c.estado]}</span>}</p>
                  ))}
                  {!m.codigos.length && m.nivel === "falla" && <p>El módulo de esta pieza informó fallas. Míralas en la red del vehículo.</p>}
                  {m.causas.map((c) => (
                    <div key={c.causa} className="auto3d-causa">
                      <p><strong>{c.causa}</strong></p>
                      {c.revisar && <p><span className="suave">Cómo comprobarlo:</span> {c.revisar}</p>}
                      {c.ubicacion && <p><span className="suave">Dónde está:</span> {c.ubicacion}</p>}
                    </div>
                  ))}
                  {!m.causas.length && <p className="suave">Analiza con IA para ver la causa y cómo comprobarla.</p>}
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      <p className="suave">Referencia: la forma es aproximada y la posición de cada pieza es la habitual; puede cambiar según el modelo.</p>
    </div>
  );
}
