/*
 * Las piezas del auto en 3D, cada una con su forma: motor con bloque, culata, tapa de válvulas, bobinas,
 * múltiples, poleas y correa; caja de cambios, batería, radiador, escape con catalizador y sondas, ruedas
 * con disco y caliper, tablero, etc. Cada pieza lleva `userData.pieza` para marcarla en rojo si tiene falla.
 * Son dibujos propios y genéricos: no copian modelos de ningún fabricante.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { Disposicion, IdPieza } from "@/lib/dibujo";
import { geometria, posiciones, RUEDAS_DOBLES, type Medidas } from "@/lib/auto3d";

const M = {
  hierro: () => new THREE.MeshStandardMaterial({ color: 0x737b85, metalness: 0.55, roughness: 0.55 }),
  aluminio: () => new THREE.MeshStandardMaterial({ color: 0xc4cad2, metalness: 0.7, roughness: 0.32 }),
  plastico: () => new THREE.MeshStandardMaterial({ color: 0x2a2e35, metalness: 0.1, roughness: 0.65 }),
  goma: () => new THREE.MeshStandardMaterial({ color: 0x1b1d21, metalness: 0, roughness: 0.92 }),
  escape: () => new THREE.MeshStandardMaterial({ color: 0x8a5a3c, metalness: 0.6, roughness: 0.45 }),
  acero: () => new THREE.MeshStandardMaterial({ color: 0xaab1ba, metalness: 0.85, roughness: 0.28 }),
  amarillo: () => new THREE.MeshStandardMaterial({ color: 0xe0b100, metalness: 0.1, roughness: 0.5 }),
  rojo: () => new THREE.MeshStandardMaterial({ color: 0xc0261c, metalness: 0.2, roughness: 0.5 }),
  azul: () => new THREE.MeshStandardMaterial({ color: 0x2a5db0, metalness: 0.2, roughness: 0.5 }),
  traslucido: () => new THREE.MeshStandardMaterial({ color: 0xf2f6fb, metalness: 0, roughness: 0.25, transparent: true, opacity: 0.75 }),
  liquido: () => new THREE.MeshStandardMaterial({ color: 0x2fb36b, metalness: 0, roughness: 0.3 }),
  gris: () => new THREE.MeshStandardMaterial({ color: 0x9aa3b2, metalness: 0.15, roughness: 0.6 }),
  tapiz: () => new THREE.MeshStandardMaterial({ color: 0x4a515c, metalness: 0, roughness: 0.9 }),
};

/* ---------- Ayudas para armar formas. ---------- */

function caja(w: number, h: number, d: number, mat: THREE.Material, r = 0.012) {
  const radio = Math.min(r, w / 2.2, h / 2.2, d / 2.2);
  return new THREE.Mesh(radio > 0.002 ? new RoundedBoxGeometry(w, h, d, 2, radio) : new THREE.BoxGeometry(w, h, d), mat);
}
/** Cilindro a lo largo del eje que se pida. */
function cil(r: number, largo: number, mat: THREE.Material, eje: "x" | "y" | "z" = "y", r2 = r, seg = 28) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r2, largo, seg), mat);
  if (eje === "x") m.rotation.z = Math.PI / 2;
  if (eje === "z") m.rotation.x = Math.PI / 2;
  return m;
}
function tubo(puntos: THREE.Vector3[], r: number, mat: THREE.Material, cerrado = false) {
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(puntos, cerrado, "catmullrom", 0.3), Math.max(24, puntos.length * 14), r, 10, cerrado), mat);
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
function en(obj: THREE.Object3D, x: number, y: number, z: number) {
  obj.position.set(x, y, z);
  return obj;
}
function pieza(id: IdPieza, ...hijos: THREE.Object3D[]) {
  const g = new THREE.Group();
  g.userData.pieza = id;
  if (hijos.length) g.add(...hijos);
  return g;
}
/** Envoltura convexa (en un plano) para la correa de las poleas. */
function envoltura(p: [number, number][]) {
  const pts = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cruz = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const abajo: [number, number][] = [];
  for (const q of pts) { while (abajo.length >= 2 && cruz(abajo.at(-2)!, abajo.at(-1)!, q) <= 0) abajo.pop(); abajo.push(q); }
  const arriba: [number, number][] = [];
  for (const q of [...pts].reverse()) { while (arriba.length >= 2 && cruz(arriba.at(-2)!, arriba.at(-1)!, q) <= 0) arriba.pop(); arriba.push(q); }
  return [...abajo.slice(0, -1), ...arriba.slice(0, -1)];
}
/** Textura de aletas para el radiador. */
function aletas() {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 64;
  const x = c.getContext("2d")!;
  x.fillStyle = "#5b6472"; x.fillRect(0, 0, 128, 64);
  x.strokeStyle = "#a9b2bf"; x.lineWidth = 1;
  for (let i = 0; i < 128; i += 3) { x.beginPath(); x.moveTo(i + 0.5, 0); x.lineTo(i + 0.5, 64); x.stroke(); }
  x.strokeStyle = "#3a404c";
  for (let j = 0; j < 64; j += 8) { x.beginPath(); x.moveTo(0, j + 0.5); x.lineTo(128, j + 0.5); x.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 2);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ---------- El motor (4 cilindros en línea), en su propio sistema: cigüeñal a lo largo de X, escape hacia +Z. ---------- */

function motor(diesel: boolean) {
  const g = new THREE.Group();
  const cilX = [-0.195, -0.065, 0.065, 0.195];
  // Bloque con su sección algo más angosta abajo.
  const seccion = new THREE.Shape([V(-0.15, -0.04, 0), V(0.15, -0.04, 0), V(0.18, 0.28, 0), V(-0.18, 0.28, 0)].map((p) => new THREE.Vector2(p.x, p.y)));
  const bloqueGeo = new THREE.ExtrudeGeometry(seccion, { depth: 0.5, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2 });
  bloqueGeo.translate(0, 0, -0.25);
  bloqueGeo.rotateY(Math.PI / 2);
  const bloque = new THREE.Mesh(bloqueGeo, M.hierro());
  // Nervios del bloque.
  for (const x of [-0.13, 0, 0.13]) for (const z of [-0.185, 0.185]) bloque.add(en(caja(0.025, 0.24, 0.02, M.hierro(), 0.005), x, 0.13, z));
  g.add(bloque);
  g.add(pieza("carter", en(caja(0.5, 0.11, 0.3, M.hierro(), 0.02), 0, -0.1, 0), en(cil(0.012, 0.02, M.acero(), "y"), 0.18, -0.165, 0.05)));
  // Culata y tapa de válvulas con nervios.
  g.add(en(caja(0.54, 0.12, 0.36, M.aluminio(), 0.012), 0, 0.34, 0));
  const tapa = en(caja(0.52, 0.075, 0.26, M.plastico(), 0.03), 0, 0.435, 0);
  for (const x of [-0.13, 0, 0.13]) tapa.add(en(caja(0.012, 0.01, 0.22, M.plastico(), 0.003), x + 0.065, 0.04, 0));
  g.add(tapa);
  g.add(en(cil(0.025, 0.03, M.amarillo(), "y"), 0.2, 0.485, -0.08)); // tapa del aceite
  const varilla = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.005, 8, 16), M.amarillo());
  g.add(en(varilla, -0.05, 0.3, -0.24));
  g.add(tubo([V(-0.05, 0.285, -0.24), V(-0.05, 0.2, -0.22), V(-0.05, 0.05, -0.19)], 0.004, M.amarillo()));
  // Bobinas sobre cada bujía, con su conector y el arnés.
  const bobinas = pieza("bobinas");
  for (const x of cilX) {
    bobinas.add(en(caja(0.07, 0.05, 0.05, M.plastico(), 0.01), x, 0.495, 0.02));
    bobinas.add(en(caja(0.03, 0.025, 0.03, M.gris(), 0.005), x, 0.505, -0.03));
  }
  bobinas.add(tubo(cilX.map((x) => V(x, 0.53, -0.05)).concat([V(0.3, 0.52, -0.08)]), 0.008, M.goma()));
  g.add(bobinas);
  // Tapa de distribución y poleas en el extremo -X; volante/caja en +X.
  g.add(en(caja(0.04, 0.46, 0.3, M.plastico(), 0.02), -0.29, 0.17, 0));
  const poleas: { y: number; z: number; r: number }[] = [
    { y: 0.0, z: 0.0, r: 0.075 }, // cigüeñal
    { y: 0.26, z: 0.25, r: 0.035 }, // alternador
    { y: 0.2, z: 0.02, r: 0.05 }, // bomba de agua
    { y: 0.02, z: -0.24, r: 0.06 }, // compresor del aire
    { y: 0.12, z: 0.18, r: 0.03 }, // tensor
  ];
  for (const p of poleas) g.add(en(cil(p.r, 0.03, M.acero(), "x"), -0.33, p.y, p.z));
  const borde = envoltura(poleas.flatMap((p) => Array.from({ length: 16 }, (_, i) => [p.z + (p.r + 0.006) * Math.cos((i / 16) * Math.PI * 2), p.y + (p.r + 0.006) * Math.sin((i / 16) * Math.PI * 2)] as [number, number])));
  g.add(tubo(borde.map(([z, y]) => V(-0.335, y, z)), 0.006, M.goma(), true));
  g.add(pieza("alternador", en(cil(0.07, 0.13, M.aluminio(), "x"), -0.22, 0.26, 0.25), en(cil(0.02, 0.03, M.rojo(), "x"), -0.15, 0.3, 0.28)));
  g.add(en(cil(0.065, 0.15, M.aluminio(), "x"), -0.21, 0.02, -0.24)); // compresor
  g.add(pieza("sensor_ckp", en(caja(0.03, 0.03, 0.04, M.plastico(), 0.006), -0.28, -0.09, 0.07), tubo([V(-0.28, -0.07, 0.09), V(-0.25, 0.0, 0.2)], 0.004, M.goma())));
  g.add(pieza("sensor_cmp", en(caja(0.03, 0.035, 0.035, M.plastico(), 0.006), -0.25, 0.4, 0.15)));
  g.add(pieza("termostato", en(caja(0.07, 0.06, 0.06, M.aluminio(), 0.01), -0.24, 0.36, -0.2), en(cil(0.025, 0.12, M.goma(), "z"), -0.24, 0.36, -0.28)));
  g.add(pieza("sensor_temperatura", en(cil(0.012, 0.04, M.amarillo(), "y"), -0.2, 0.4, -0.2), en(caja(0.022, 0.015, 0.022, M.plastico(), 0.004), -0.2, 0.425, -0.2)));
  // Múltiple de admisión (lado -Z): colector con un tubo curvo por cilindro, cuerpo de aceleración y sensor MAP.
  const admision = pieza("multiple_admision");
  admision.add(en(cil(0.065, 0.5, M.plastico(), "x"), 0, 0.42, -0.33));
  for (const x of cilX) admision.add(tubo([V(x, 0.36, -0.17), V(x, 0.33, -0.24), V(x, 0.37, -0.31), V(x, 0.42, -0.33)], 0.022, M.plastico()));
  g.add(admision);
  g.add(pieza("cuerpo_aceleracion", en(cil(0.05, 0.07, M.aluminio(), "x"), -0.285, 0.42, -0.33), en(caja(0.05, 0.06, 0.05, M.plastico(), 0.008), -0.285, 0.47, -0.3)));
  g.add(pieza("map", en(caja(0.04, 0.025, 0.035, M.plastico(), 0.006), 0.12, 0.495, -0.33)));
  g.add(pieza("valvula_egr", en(cil(0.04, 0.035, M.aluminio(), "y"), 0.24, 0.36, -0.22), en(caja(0.04, 0.04, 0.04, M.plastico(), 0.006), 0.24, 0.4, -0.22)));
  // Inyectores y riel de combustible.
  const iny = pieza("inyectores");
  for (const x of cilX) iny.add(en(cil(0.012, 0.07, M.acero(), "y"), x, 0.32, -0.2), en(caja(0.022, 0.018, 0.022, M.plastico(), 0.004), x, 0.36, -0.2));
  iny.add(en(cil(diesel ? 0.012 : 0.015, 0.48, M.acero(), "x"), 0, 0.375, -0.2));
  g.add(iny);
  // Múltiple de escape (lado +Z): un tubo por cilindro que se junta en el colector.
  const escape = pieza("multiple_escape");
  for (const x of cilX) escape.add(tubo([V(x, 0.33, 0.18), V(x, 0.3, 0.25), V(x * 0.6, 0.2, 0.3), V(0, 0.1, 0.32)], 0.022, M.escape()));
  escape.add(en(caja(0.5, 0.18, 0.012, M.acero(), 0.004), 0, 0.27, 0.34)); // protector térmico
  g.add(escape);
  // Caja de cambios en +X: campana y carcasa.
  const caja1 = pieza("caja_cambios", en(cil(0.17, 0.12, M.aluminio(), "x", 0.21), 0.31, 0.06, 0));
  g.add(caja1);
  g.add(pieza("motor_arranque", en(cil(0.045, 0.16, M.hierro(), "x"), 0.3, -0.04, -0.2), en(cil(0.03, 0.09, M.hierro(), "x"), 0.3, 0.02, -0.2)));
  return { g, caja1 };
}

/* ---------- El auto completo. ---------- */

export interface ResultadoPiezas {
  grupo: THREE.Group;
  /** Centro de cada pieza dibujada, en la escena (algunas, como los sensores de rueda, están en varios lugares). */
  centros: Map<IdPieza, THREE.Vector3[]>;
}

export function construirPiezas(m: Medidas, disposicion: Disposicion, diesel: boolean, marcadas: Set<IdPieza>): ResultadoPiezas {
  const g = geometria(m);
  const raiz = new THREE.Group();
  const E = (x: number, y: number, z = 0) => V(m.largo / 2 - x, y, z);
  const P = (id: IdPieza) => { const p = posiciones(id, m, disposicion)[0]; return p ? E(p[0], p[1], p[2]) : null; };
  const pesado = RUEDAS_DOBLES.includes(m.carroceria);
  const escala = pesado ? Math.min(1.7, Math.max(1.1, m.ancho / 1.6)) : Math.min(1.18, Math.max(0.88, m.ancho / 1.74)) * (diesel ? 1.06 : 1);

  // Motor y caja.
  const { g: mot, caja1 } = motor(diesel);
  mot.scale.setScalar(escala);
  const bob = P("bobinas")!;
  const largoVano = g.cortafuego;
  if (disposicion === "longitudinal") {
    mot.rotation.y = Math.PI;
    mot.position.set(m.largo / 2 - Math.max(0.55, Math.min(largoVano - 0.1, g.ejeDel + 0.15)), bob.y - 0.53 * escala, 0);
    // Caja larga hacia atrás, con el cardán.
    const larga = en(cil(0.13, 0.55, M.aluminio(), "x", 0.07), 0.62, 0.02, 0);
    caja1.add(larga);
    caja1.add(en(cil(0.03, 1.4, M.acero(), "x"), 1.5, -0.04, 0));
  } else {
    mot.rotation.y = Math.PI / 2;
    mot.position.set(m.largo / 2 - Math.min(largoVano * 0.5, g.ejeDel), bob.y - 0.53 * escala, 0.04);
    caja1.add(en(caja(0.26, 0.3, 0.3, M.aluminio(), 0.05), 0.5, -0.02, 0.04));
    // Ejes de la transmisión hacia las ruedas delanteras.
  }
  raiz.add(mot);
  mot.updateMatrixWorld(true);
  const mundo = (x: number, y: number, z: number) => mot.localToWorld(V(x, y, z));
  if (disposicion !== "longitudinal") for (const lado of [-1, 1]) raiz.add(tubo([mundo(0.32, -0.02, 0), V(m.largo / 2 - g.ejeDel, g.radio, lado * (m.ancho / 2 - 0.2))], 0.02, M.acero()));

  // Radiador con aletas, electroventilador detrás.
  const anchoRad = m.ancho - 0.42;
  const altoRad = g.altoCapo * 0.42;
  const xRad = m.largo / 2 - 0.16;
  const yRad = Math.max(g.suelo + altoRad / 2 + 0.05, g.altoCapo * 0.52);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.035, altoRad, anchoRad), [new THREE.MeshStandardMaterial({ map: aletas(), metalness: 0.4, roughness: 0.5 }), new THREE.MeshStandardMaterial({ map: aletas(), metalness: 0.4, roughness: 0.5 }), M.plastico(), M.plastico(), M.plastico(), M.plastico()]);
  const radiador = pieza("radiador", panel, en(caja(0.04, altoRad + 0.04, 0.05, M.plastico(), 0.01), 0, 0, -anchoRad / 2 - 0.02), en(caja(0.04, altoRad + 0.04, 0.05, M.plastico(), 0.01), 0, 0, anchoRad / 2 + 0.02));
  en(radiador, xRad, yRad, 0);
  raiz.add(radiador);
  raiz.add(tubo([V(xRad - 0.02, yRad + altoRad / 2 - 0.03, anchoRad / 2 - 0.1), mundo(-0.24, 0.36, -0.28)], 0.022, M.goma())); // manguera superior
  const ventilador = pieza("ventilador");
  for (const lado of anchoRad > 1.1 ? [-0.26, 0.26] : [0]) {
    const aro = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.012, 8, 32), M.plastico());
    aro.rotation.y = Math.PI / 2;
    const helice = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const aspa = caja(0.01, 0.12, 0.045, M.plastico(), 0.003);
      aspa.position.set(0, 0.07, 0);
      const brazo = new THREE.Group();
      brazo.add(aspa);
      brazo.rotation.x = (i / 7) * Math.PI * 2;
      aspa.rotation.y = 0.5;
      helice.add(brazo);
    }
    helice.add(cil(0.04, 0.06, M.plastico(), "x"));
    ventilador.add(en(new THREE.Group().add(aro, helice), xRad - 0.07, yRad, lado));
  }
  raiz.add(ventilador);

  // Batería con bornes, caja de fusibles, filtro de aire con su ducto y sensor MAF, depósito, bomba de freno, ABS y ECU.
  const pBat = P("bateria")!;
  raiz.add(pieza("bateria",
    en(caja(0.26, 0.19, 0.17, M.plastico(), 0.012), pBat.x, pBat.y - 0.06, pBat.z),
    en(caja(0.26, 0.015, 0.17, M.gris(), 0.005), pBat.x, pBat.y + 0.04, pBat.z),
    en(cil(0.014, 0.03, M.rojo(), "y"), pBat.x + 0.06, pBat.y + 0.055, pBat.z - 0.05),
    en(cil(0.014, 0.03, M.plastico(), "y"), pBat.x + 0.06, pBat.y + 0.055, pBat.z + 0.05),
  ));
  raiz.add(tubo([V(pBat.x + 0.06, pBat.y + 0.07, pBat.z - 0.05), V(pBat.x + 0.1, pBat.y + 0.12, pBat.z - 0.12), mundo(0.3, -0.04, -0.2)], 0.008, M.rojo()));
  const pFus = P("caja_fusibles_motor")!;
  raiz.add(pieza("caja_fusibles_motor", en(caja(0.2, 0.1, 0.13, M.plastico(), 0.015), pFus.x, pFus.y - 0.03, pFus.z), en(caja(0.2, 0.02, 0.13, M.gris(), 0.008), pFus.x, pFus.y + 0.03, pFus.z)));
  const pFil = P("filtro_aire")!;
  raiz.add(pieza("filtro_aire", en(caja(0.3, 0.14, 0.22, M.plastico(), 0.03), pFil.x, pFil.y - 0.05, pFil.z), en(caja(0.3, 0.03, 0.22, M.gris(), 0.01), pFil.x, pFil.y + 0.03, pFil.z)));
  const garganta = mundo(-0.33, 0.42, -0.33);
  const ductoPuntos = [V(pFil.x - 0.12, pFil.y - 0.03, pFil.z), V((pFil.x + garganta.x) / 2, Math.max(pFil.y, garganta.y) + 0.03, (pFil.z + garganta.z) / 2), garganta];
  raiz.add(tubo(ductoPuntos, 0.04, M.goma()));
  const pMaf = new THREE.CatmullRomCurve3(ductoPuntos).getPoint(0.2);
  raiz.add(pieza("maf", en(cil(0.045, 0.09, M.plastico(), "x"), pMaf.x, pMaf.y, pMaf.z), en(caja(0.05, 0.04, 0.04, M.plastico(), 0.006), pMaf.x, pMaf.y + 0.055, pMaf.z)));
  const pDep = P("deposito_refrigerante")!;
  raiz.add(pieza("deposito_refrigerante", en(caja(0.12, 0.14, 0.1, M.traslucido(), 0.02), pDep.x, pDep.y - 0.04, pDep.z), en(caja(0.115, 0.07, 0.095, M.liquido(), 0.015), pDep.x, pDep.y - 0.07, pDep.z), en(cil(0.025, 0.025, M.azul(), "y"), pDep.x, pDep.y + 0.04, pDep.z)));
  const pFre = P("bomba_freno")!;
  raiz.add(pieza("bomba_freno", en(cil(0.04, 0.2, M.aluminio(), "x"), pFre.x + 0.05, pFre.y - 0.05, pFre.z), en(caja(0.1, 0.07, 0.08, M.traslucido(), 0.015), pFre.x + 0.05, pFre.y + 0.01, pFre.z), en(cil(0.022, 0.02, M.amarillo(), "y"), pFre.x + 0.05, pFre.y + 0.055, pFre.z), en(cil(0.11, 0.06, M.plastico(), "x"), pFre.x - 0.07, pFre.y - 0.05, pFre.z)));
  const pAbs = P("unidad_abs")!;
  const abs = pieza("unidad_abs", en(caja(0.13, 0.1, 0.1, M.aluminio(), 0.008), pAbs.x, pAbs.y, pAbs.z), en(caja(0.06, 0.1, 0.1, M.plastico(), 0.008), pAbs.x, pAbs.y, pAbs.z - 0.08));
  for (let i = 0; i < 4; i++) abs.add(tubo([V(pAbs.x - 0.03 + i * 0.02, pAbs.y + 0.05, pAbs.z), V(pAbs.x + i * 0.02, pAbs.y + 0.12, pAbs.z + 0.05), V(pFre.x + 0.05, pFre.y - 0.05, pFre.z)], 0.004, M.acero()));
  raiz.add(abs);
  const pEcu = P("pcm")!;
  raiz.add(pieza("pcm", en(caja(0.2, 0.04, 0.15, M.aluminio(), 0.006), pEcu.x, pEcu.y, pEcu.z), en(caja(0.06, 0.04, 0.11, M.plastico(), 0.006), pEcu.x + 0.12, pEcu.y + 0.01, pEcu.z)));

  // Escape: del colector por abajo, pasando por la sonda S1, el catalizador, la sonda S2 y el silenciador.
  const colector = mundo(0, 0.08, 0.33);
  const pS1 = P("sonda_antes")!, pCat = P("catalizador")!, pS2 = P("sonda_despues")!, pSil = P("silenciador")!;
  const yEsc = Math.max(g.suelo + 0.03, 0.18);
  const lado = -0.12;
  const linea = [colector, V(colector.x - 0.1, yEsc + 0.05, lado * 0.5), V(pS1.x, yEsc, lado), V(pCat.x, yEsc, lado), V(pS2.x, yEsc, lado), V(pSil.x + 0.4, yEsc, lado), V(pSil.x, yEsc + 0.02, lado - 0.1), V(-m.largo / 2 + 0.03, yEsc + 0.03, lado - 0.15)];
  raiz.add(tubo(linea, 0.026, M.escape()));
  raiz.add(pieza("catalizador", en(cil(0.075, 0.32, M.acero(), "x"), pCat.x, yEsc, lado)));
  if (diesel || marcadas.has("filtro_dpf")) raiz.add(pieza("filtro_dpf", en(cil(0.09, 0.4, M.acero(), "x"), pCat.x - 0.45, yEsc, lado)));
  const sil = cil(0.12, 0.42, M.acero(), "x");
  sil.scale.set(1, 1, 0.6);
  raiz.add(pieza("silenciador", en(sil, pSil.x, yEsc + 0.02, lado - 0.1)));
  for (const [id, p] of [["sonda_antes", pS1], ["sonda_despues", pS2]] as const) {
    raiz.add(pieza(id, en(cil(0.012, 0.06, M.acero(), "y"), p.x, yEsc + 0.05, lado), en(cil(0.016, 0.02, M.plastico(), "y"), p.x, yEsc + 0.09, lado), tubo([V(p.x, yEsc + 0.1, lado), V(p.x + 0.1, yEsc + 0.2, lado - 0.1)], 0.004, M.goma())));
  }
  raiz.add(en(tubo([mundo(-0.1, 0.12, 0.32), mundo(-0.1, 0.2, 0.45)], 0.004, M.goma()), 0, 0, 0)); // cable de la sonda del múltiple

  // Estanque con zunchos, bomba de combustible y cánister.
  const pEst = P("estanque")!;
  const yEst = g.suelo + 0.14;
  raiz.add(pieza("estanque", en(caja(0.55, 0.2, m.ancho * 0.55, M.plastico(), 0.06), pEst.x, yEst, 0), en(caja(0.04, 0.21, m.ancho * 0.56, M.acero(), 0.005), pEst.x + 0.15, yEst, 0), en(caja(0.04, 0.21, m.ancho * 0.56, M.acero(), 0.005), pEst.x - 0.15, yEst, 0)));
  raiz.add(pieza("bomba_combustible", en(cil(0.07, 0.03, M.gris(), "y"), pEst.x, yEst + 0.115, 0.1), en(caja(0.04, 0.025, 0.03, M.plastico(), 0.005), pEst.x, yEst + 0.14, 0.1)));
  const pCan = P("canister")!;
  raiz.add(pieza("canister", en(cil(0.06, 0.24, M.plastico(), "x"), pCan.x, Math.max(g.suelo + 0.1, pCan.y), m.ancho / 2 - 0.3)));

  // Ruedas: neumático con perfil, llanta de rayos, disco, caliper y sensores.
  const r = g.radio;
  const anchoNeum = Math.min(0.24, m.rueda * 0.33);
  const perfil = [V(r * 0.62, -anchoNeum / 2, 0), V(r * 0.93, -anchoNeum / 2, 0), V(r, -anchoNeum * 0.35, 0), V(r, anchoNeum * 0.35, 0), V(r * 0.93, anchoNeum / 2, 0), V(r * 0.62, anchoNeum / 2, 0)].map((p) => new THREE.Vector2(p.x, p.y));
  const dobles = RUEDAS_DOBLES.includes(m.carroceria);
  for (const [eje, delantera] of g.ejes.map((e, i) => [e, i === 0] as const)) for (const s of [-1, 1]) for (const interna of dobles && !delantera ? [false, true] : [false]) {
    const rueda = new THREE.Group();
    rueda.add(new THREE.Mesh(new THREE.LatheGeometry(perfil, 40), M.goma()));
    const llanta = new THREE.Group();
    llanta.add(cil(r * 0.62, anchoNeum * 0.9, M.acero(), "y", r * 0.62, 32));
    for (let i = 0; i < 5; i++) {
      const rayo = caja(0.035, 0.015, r * 0.5, M.acero(), 0.005);
      rayo.position.set(0, (s * anchoNeum) / 2, 0);
      const b = new THREE.Group();
      b.add(en(rayo, 0, (s * anchoNeum) / 2, r * 0.28));
      b.rotation.y = (i / 5) * Math.PI * 2;
      llanta.add(b);
    }
    rueda.add(llanta);
    rueda.add(en(cil(r * 0.5, 0.025, M.hierro(), "y"), 0, -s * anchoNeum * 0.3, 0)); // disco
    rueda.rotation.x = Math.PI / 2;
    const x = m.largo / 2 - eje;
    const z = s * (m.ancho / 2 - anchoNeum / 2 - 0.02 - (interna ? anchoNeum + 0.03 : 0));
    en(rueda, x, r, z);
    raiz.add(rueda);
    if (interna) continue;
    const caliper = en(caja(0.09, 0.12, 0.05, M.rojo(), 0.015), x - 0.12 * (delantera ? 1 : -1), r + 0.05, z - s * anchoNeum * 0.3);
    raiz.add(delantera || eje !== g.ejes.at(-1) ? caliper : pieza("freno_estacionamiento", caliper, en(cil(0.03, 0.1, M.plastico(), "z"), x + 0.13, r + 0.05, z - s * (anchoNeum * 0.3 + 0.07))));
    if (delantera) {
      raiz.add(pieza("sensor_abs", en(caja(0.025, 0.04, 0.025, M.plastico(), 0.005), x + 0.06, r - 0.08, z - s * anchoNeum * 0.45)));
      raiz.add(pieza("sensor_tpms", en(cil(0.01, 0.04, M.acero(), "z"), x, r - r * 0.55, z + s * anchoNeum * 0.4)));
    }
  }

  // Cabina: tablero con instrumentos, volante y columna, conector OBD, fusibles, módulos y pedales.
  const tableroX = m.largo / 2 - g.tableroX;
  const yTab = g.altoTablero;
  const zCond = -(m.ancho / 2 - 0.42);
  raiz.add(en(caja(0.34, 0.2, m.ancho - 0.16, M.tapiz(), 0.05), tableroX, yTab, 0));
  raiz.add(pieza("tablero_instrumentos", en(caja(0.1, 0.11, 0.36, M.plastico(), 0.04), tableroX - 0.12, yTab + 0.1, zCond), en(cil(0.045, 0.01, M.gris(), "x"), tableroX - 0.175, yTab + 0.1, zCond - 0.08), en(cil(0.045, 0.01, M.gris(), "x"), tableroX - 0.175, yTab + 0.1, zCond + 0.08)));
  const volante = new THREE.Group();
  volante.add(new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.02, 10, 36), M.plastico()));
  volante.add(cil(0.06, 0.05, M.plastico(), "z"));
  for (const a of [0, 2.2, -2.2]) { const b = caja(0.15, 0.025, 0.02, M.plastico(), 0.006); b.position.set(0.075 * Math.cos(a) * 1, 0.075 * Math.sin(a), 0); b.rotation.z = a; volante.add(b); }
  volante.rotation.y = Math.PI / 2;
  volante.rotation.z = 0.4;
  raiz.add(en(volante, tableroX - 0.33, yTab + 0.12, zCond));
  raiz.add(pieza("sensor_angulo_direccion", en(cil(0.05, 0.03, M.aluminio(), "x"), tableroX - 0.27, yTab + 0.09, zCond)));
  const columna = en(cil(0.025, 0.6, M.acero(), "x"), tableroX + 0.0, yTab - 0.02, zCond);
  columna.rotation.z = Math.PI / 2 + 0.4;
  raiz.add(columna);
  raiz.add(pieza("antena_inmovilizador", en(new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 8, 20), M.plastico()), tableroX - 0.2, yTab + 0.02, zCond + 0.12)));
  const pObd = P("conector_obd");
  if (pObd) raiz.add(pieza("conector_obd", en(caja(0.04, 0.025, 0.06, M.plastico(), 0.004), pObd.x, pObd.y, pObd.z)));
  const pFc = P("caja_fusibles_cabina");
  if (pFc) raiz.add(pieza("caja_fusibles_cabina", en(caja(0.12, 0.14, 0.04, M.plastico(), 0.01), pFc.x, pFc.y, pFc.z)));
  const pBcm = P("modulo_carroceria");
  if (pBcm) raiz.add(pieza("modulo_carroceria", en(caja(0.16, 0.12, 0.04, M.aluminio(), 0.008), pBcm.x, pBcm.y, pBcm.z), en(caja(0.04, 0.05, 0.05, M.amarillo(), 0.005), pBcm.x, pBcm.y + 0.08, pBcm.z)));
  const pSrs = P("modulo_airbag");
  if (pSrs) raiz.add(pieza("modulo_airbag", en(caja(0.15, 0.05, 0.12, M.aluminio(), 0.008), pSrs.x, Math.max(g.suelo + 0.12, pSrs.y - 0.1), 0), en(caja(0.04, 0.03, 0.05, M.amarillo(), 0.005), pSrs.x + 0.09, Math.max(g.suelo + 0.12, pSrs.y - 0.1), 0)));
  const yPed = g.pisoCabina + 0.22;
  const xPed = m.largo / 2 - (g.tableroX - 0.18);
  for (const [dz, ancho, id] of [[0.2, 0.05, "pedal_acelerador"], [0.02, 0.08, null], [-0.15, 0.08, null]] as const) {
    const p = new THREE.Group().add(en(caja(0.02, 0.1, ancho, M.goma(), 0.006), 0, 0, 0), en(cil(0.008, 0.2, M.acero(), "y"), 0.01, 0.12, 0));
    p.rotation.z = -0.4;
    en(p, xPed, yPed, zCond + dz);
    raiz.add(id ? pieza(id, p) : p);
  }
  // Asientos: cojín y respaldo con forma.
  const asientoX = m.largo / 2 - g.asientoX;
  const piso = g.pisoCabina;
  for (const s of [-1, 1]) {
    const z = s * (m.ancho / 2 - 0.42);
    raiz.add(en(caja(0.5, 0.12, 0.48, M.tapiz(), 0.05), asientoX, piso + 0.32, z));
    const resp = en(caja(0.12, 0.62, 0.46, M.tapiz(), 0.05), asientoX - 0.28, piso + 0.66, z);
    resp.rotation.z = 0.15;
    raiz.add(resp);
    raiz.add(en(caja(0.1, 0.14, 0.26, M.tapiz(), 0.04), asientoX - 0.34, piso + 1.03, z));
  }
  if (!g.caja && !g.cabinaAdelantada && m.carroceria !== "coupe" && g.asientoX + 0.95 < m.largo - 0.5) {
    raiz.add(en(caja(0.5, 0.12, m.ancho - 0.4, M.tapiz(), 0.05), asientoX - 0.9, g.suelo + 0.32, 0));
    const r2 = en(caja(0.12, 0.56, m.ancho - 0.4, M.tapiz(), 0.05), asientoX - 1.16, g.suelo + 0.64, 0);
    r2.rotation.z = 0.18;
    raiz.add(r2);
  }
  if (m.carroceria === "tracto") {
    // Chasis con la quinta rueda sobre el eje trasero.
    const yCh = (g.contorno[7]?.[1] ?? 1.1) - 0.1;
    for (const s of [-1, 1]) raiz.add(en(caja(m.largo - 0.4, 0.22, 0.08, M.hierro(), 0.01), -0.1, yCh - 0.1, s * 0.45));
    const quinta = cil(0.45, 0.07, M.hierro(), "y");
    raiz.add(en(quinta, m.largo / 2 - g.ejeTras, yCh + 0.05, 0));
  }
  if (m.carroceria === "bus") {
    // Hileras de asientos.
    for (let x = g.asientoX + 1.0; x < m.largo - 1.0; x += 0.8) for (const s of [-1, 1]) {
      const sx = m.largo / 2 - x;
      raiz.add(en(caja(0.45, 0.1, 0.9, M.tapiz(), 0.04), sx, g.pisoCabina + 0.42, s * (m.ancho / 2 - 0.55)));
      raiz.add(en(caja(0.1, 0.55, 0.9, M.tapiz(), 0.04), sx - 0.22, g.pisoCabina + 0.72, s * (m.ancho / 2 - 0.55)));
    }
  }
  if (g.caja) {
    // Caja de carga: piso, barandas y largueros del chasis.
    const largoCaja = m.largo - g.caja - 0.04;
    const cx = m.largo / 2 - (g.caja + m.largo) / 2;
    const pisoC = g.pisoCaja ?? g.altoCapo - 0.25;
    raiz.add(en(caja(largoCaja, 0.04, m.ancho - 0.06, M.gris(), 0.01), cx, pisoC, 0));
    const alto = (g.contorno.at(-4)?.[1] ?? pisoC + 0.4) - pisoC;
    for (const s of [-1, 1]) raiz.add(en(caja(largoCaja, alto, 0.03, M.gris(), 0.008), cx, pisoC + alto / 2, s * (m.ancho / 2 - 0.03)));
    raiz.add(en(caja(0.03, alto, m.ancho - 0.06, M.gris(), 0.008), -m.largo / 2 + 0.03, pisoC + alto / 2, 0));
    for (const s of [-1, 1]) raiz.add(en(caja(m.largo - 0.6, 0.1, 0.06, M.hierro(), 0.01), 0, Math.max(g.suelo + 0.15, pisoC - 0.12), s * 0.42));
  }

  // Centros de cada pieza, para poner el número justo encima.
  raiz.updateMatrixWorld(true);
  const centros = new Map<IdPieza, THREE.Vector3[]>();
  raiz.traverse((o) => {
    const id = o.userData.pieza as IdPieza | undefined;
    if (!id) return;
    const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
    centros.set(id, [...(centros.get(id) ?? []), c]);
  });
  return { grupo: raiz, centros };
}

/** Pinta la pieza entera con el color de su marca. */
export function pintar(grupo: THREE.Group, colores: Map<IdPieza, number>) {
  grupo.traverse((o) => {
    const id = o.userData.pieza as IdPieza | undefined;
    const color = id && colores.get(id);
    if (!color) return;
    o.traverse((h) => {
      const malla = h as THREE.Mesh;
      if (!malla.isMesh) return;
      const pintado = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.45, metalness: 0.2, roughness: 0.45 });
      malla.material = Array.isArray(malla.material) ? malla.material.map(() => pintado) : pintado;
    });
  });
}
