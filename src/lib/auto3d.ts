/*
 * El auto en 3D: medidas de fábrica por modelo, forma de la carrocería, dónde va cada pieza
 * y qué piezas se marcan por las fallas leídas o el análisis.
 * Todo es propio de la app: no usa modelos 3D ni diagramas de los fabricantes.
 */
import type { CausaProbable, CodigoLeido } from "./escaner";
import { dondeMarcar, PIEZAS, type Disposicion, type IdPieza } from "./dibujo";
import type { RedLeida } from "./obd";
import type { TipoVehiculo } from "./tipos";

export type Carroceria = "sedan" | "hatchback" | "station" | "coupe" | "suv" | "todoterreno" | "pickup" | "minivan" | "furgon" | "van" | "camion" | "bus" | "tracto" | "convertible";

/** Las carrocerías para elegir a mano. */
export const CARROCERIAS: [Carroceria, string][] = [
  ["sedan", "Sedán"], ["hatchback", "Hatchback"], ["station", "Station wagon"], ["coupe", "Coupé"], ["convertible", "Convertible"], ["suv", "SUV"], ["todoterreno", "Todoterreno"],
  ["pickup", "Camioneta (con capó)"], ["camion", "Camión o camioneta de cabina adelantada (Porter, Frontier K2700, NPR…)"], ["minivan", "Minivan"], ["furgon", "Furgón"], ["van", "Van"], ["bus", "Bus o minibús"], ["tracto", "Tracto camión"],
];

export interface Medidas {
  carroceria: Carroceria;
  /** En metros. */
  largo: number;
  ancho: number;
  alto: number;
  entreEjes: number;
  /** Diámetro de la rueda con el neumático. */
  rueda: number;
  disposicion: Disposicion;
  /** «Toyota Yaris» si las medidas son de ese modelo; vacío si son las típicas de la carrocería. */
  modelo: string;
}

/* Medidas de fábrica (mm), aproximadas, de los modelos más comunes en Chile. */
type Ficha = [marca: string, modelo: RegExp, nombre: string, carroceria: Carroceria, largo: number, ancho: number, alto: number, entreEjes: number, opciones?: { long?: boolean; rueda?: number; desde?: number; hasta?: number }];
const L = { long: true };
const FICHAS: Ficha[] = [
  ["toyota", /yaris.*(sport|hb|hatch)|yaris\s*5\s*p/, "Toyota Yaris hatchback", "hatchback", 3885, 1695, 1510, 2510],
  ["toyota", /yaris/, "Toyota Yaris sedán", "sedan", 4410, 1700, 1475, 2550],
  ["toyota", /corolla\s*cross/, "Toyota Corolla Cross", "suv", 4460, 1825, 1620, 2640],
  ["toyota", /corolla/, "Toyota Corolla", "sedan", 4620, 1775, 1460, 2700, { hasta: 2019 }],
  ["toyota", /corolla/, "Toyota Corolla", "sedan", 4630, 1780, 1435, 2700, { desde: 2020 }],
  ["toyota", /hilux/, "Toyota Hilux", "pickup", 5330, 1855, 1815, 3085, { long: true, rueda: 0.76 }],
  ["toyota", /rav\s*4/, "Toyota RAV4", "suv", 4600, 1855, 1685, 2690, { rueda: 0.72 }],
  ["toyota", /rush/, "Toyota Rush", "suv", 4435, 1695, 1705, 2685, L],
  ["toyota", /fortuner|sw4/, "Toyota Fortuner", "todoterreno", 4795, 1855, 1835, 2745, { long: true, rueda: 0.76 }],
  ["toyota", /prado|land\s*cruiser/, "Toyota Land Cruiser Prado", "todoterreno", 4780, 1885, 1845, 2790, { long: true, rueda: 0.78 }],
  ["toyota", /hiace/, "Toyota Hiace", "van", 5380, 1880, 2285, 3210, L],
  ["toyota", /etios/, "Toyota Etios", "sedan", 4370, 1695, 1510, 2550],
  ["suzuki", /swift/, "Suzuki Swift", "hatchback", 3840, 1735, 1495, 2450],
  ["suzuki", /baleno/, "Suzuki Baleno", "hatchback", 3995, 1745, 1470, 2520],
  ["suzuki", /dzire/, "Suzuki Dzire", "sedan", 3995, 1735, 1515, 2450],
  ["suzuki", /grand\s*vitara/, "Suzuki Grand Vitara", "suv", 4500, 1810, 1695, 2640, L],
  ["suzuki", /vitara/, "Suzuki Vitara", "suv", 4175, 1775, 1610, 2500],
  ["suzuki", /s-?cross/, "Suzuki S-Cross", "suv", 4300, 1785, 1585, 2600],
  ["suzuki", /alto/, "Suzuki Alto", "hatchback", 3430, 1490, 1475, 2360, { rueda: 0.56 }],
  ["suzuki", /celerio/, "Suzuki Celerio", "hatchback", 3600, 1600, 1540, 2425, { rueda: 0.58 }],
  ["suzuki", /ertiga/, "Suzuki Ertiga", "minivan", 4395, 1735, 1690, 2740],
  ["suzuki", /jimny/, "Suzuki Jimny", "todoterreno", 3645, 1645, 1720, 2250, { long: true, rueda: 0.7 }],
  ["chevrolet", /sail/, "Chevrolet Sail", "sedan", 4249, 1690, 1503, 2600],
  ["chevrolet", /spark/, "Chevrolet Spark", "hatchback", 3640, 1597, 1522, 2375, { rueda: 0.58 }],
  ["chevrolet", /onix.*(hb|hatch)/, "Chevrolet Onix hatchback", "hatchback", 4163, 1730, 1476, 2551],
  ["chevrolet", /onix|prisma/, "Chevrolet Onix sedán", "sedan", 4474, 1730, 1471, 2600],
  ["chevrolet", /tracker/, "Chevrolet Tracker", "suv", 4270, 1791, 1626, 2570],
  ["chevrolet", /captiva/, "Chevrolet Captiva", "suv", 4673, 1849, 1756, 2707, { rueda: 0.72 }],
  ["chevrolet", /colorado|s-?10/, "Chevrolet Colorado", "pickup", 5361, 1874, 1795, 3096, { long: true, rueda: 0.76 }],
  ["chevrolet", /aveo/, "Chevrolet Aveo", "sedan", 4310, 1710, 1505, 2480],
  ["chevrolet", /cruze/, "Chevrolet Cruze", "sedan", 4597, 1788, 1477, 2685],
  ["chevrolet", /n300|n400/, "Chevrolet N300", "furgon", 3990, 1615, 1990, 2700],
  ["hyundai", /accent/, "Hyundai Accent", "sedan", 4370, 1700, 1457, 2570, { hasta: 2017 }],
  ["hyundai", /accent/, "Hyundai Accent", "sedan", 4385, 1729, 1460, 2580, { desde: 2018 }],
  ["hyundai", /tucson/, "Hyundai Tucson", "suv", 4475, 1850, 1645, 2670, { rueda: 0.72 }],
  ["hyundai", /creta/, "Hyundai Creta", "suv", 4270, 1780, 1630, 2590],
  ["hyundai", /santa\s*fe/, "Hyundai Santa Fe", "suv", 4770, 1890, 1680, 2765, { rueda: 0.74 }],
  ["hyundai", /i\s*10/, "Hyundai Grand i10", "hatchback", 3765, 1660, 1520, 2425, { rueda: 0.58 }],
  ["hyundai", /i\s*20/, "Hyundai i20", "hatchback", 4040, 1775, 1450, 2580],
  ["hyundai", /elantra/, "Hyundai Elantra", "sedan", 4570, 1800, 1450, 2700],
  ["hyundai", /h-?1\b|h-?100|starex/, "Hyundai H-1", "van", 5150, 1920, 1925, 3200, L],
  ["hyundai", /\bporte|h-?100.*(truck|camion|cabina)/, "Hyundai Porter", "camion", 5115, 1740, 1970, 2640, { long: true, rueda: 0.66 }],
  ["hyundai", /\bhd\s*\d+/, "Hyundai HD (camión liviano)", "camion", 6100, 2000, 2300, 3375, { long: true, rueda: 0.78 }],
  ["kia", /rio.*(sedan|4)/, "Kia Rio sedán", "sedan", 4385, 1725, 1460, 2580],
  ["kia", /rio/, "Kia Rio", "hatchback", 4065, 1725, 1450, 2580],
  ["kia", /morning|picanto/, "Kia Morning", "hatchback", 3595, 1595, 1485, 2400, { rueda: 0.58 }],
  ["kia", /soluto/, "Kia Soluto", "sedan", 4300, 1700, 1460, 2570],
  ["kia", /sportage/, "Kia Sportage", "suv", 4480, 1855, 1645, 2670, { rueda: 0.72 }],
  ["kia", /cerato/, "Kia Cerato", "sedan", 4640, 1800, 1440, 2700],
  ["kia", /sorento/, "Kia Sorento", "suv", 4780, 1890, 1685, 2780, { rueda: 0.74 }],
  ["kia", /sonet/, "Kia Sonet", "suv", 4120, 1790, 1642, 2500],
  ["kia", /frontier|k\s*2[57]00|k\s*3000|bongo/, "Kia Frontier (K2700 / K3000)", "camion", 5120, 1740, 1995, 2615, { long: true, rueda: 0.66 }],
  ["nissan", /versa/, "Nissan Versa", "sedan", 4455, 1695, 1515, 2600, { hasta: 2019 }],
  ["nissan", /versa/, "Nissan Versa", "sedan", 4495, 1740, 1465, 2620, { desde: 2020 }],
  ["nissan", /march/, "Nissan March", "hatchback", 3825, 1665, 1530, 2450],
  ["nissan", /navara|np\s*300|frontier/, "Nissan Navara", "pickup", 5255, 1850, 1795, 3150, { long: true, rueda: 0.76 }],
  ["nissan", /qashqai/, "Nissan Qashqai", "suv", 4377, 1806, 1590, 2646],
  ["nissan", /x-?trail/, "Nissan X-Trail", "suv", 4690, 1820, 1730, 2705, { rueda: 0.72 }],
  ["nissan", /sentra/, "Nissan Sentra", "sedan", 4625, 1760, 1495, 2700],
  ["nissan", /kicks/, "Nissan Kicks", "suv", 4295, 1760, 1590, 2620],
  ["nissan", /tiida/, "Nissan Tiida", "hatchback", 4205, 1695, 1535, 2600],
  ["mazda", /cx-?3/, "Mazda CX-3", "suv", 4275, 1765, 1535, 2570],
  ["mazda", /cx-?5/, "Mazda CX-5", "suv", 4550, 1840, 1680, 2700, { rueda: 0.72 }],
  ["mazda", /cx-?30/, "Mazda CX-30", "suv", 4395, 1795, 1540, 2655],
  ["mazda", /bt-?50/, "Mazda BT-50", "pickup", 5365, 1850, 1821, 3220, { long: true, rueda: 0.76 }],
  ["mazda", /(mazda\s*)?3.*(sport|hb|hatch)/, "Mazda 3 hatchback", "hatchback", 4460, 1795, 1450, 2700],
  ["mazda", /(mazda\s*)?\b3\b/, "Mazda 3 sedán", "sedan", 4580, 1795, 1450, 2700],
  ["mazda", /(mazda\s*)?\b2\b/, "Mazda 2", "hatchback", 4060, 1695, 1495, 2570],
  ["peugeot", /2008/, "Peugeot 2008", "suv", 4159, 1739, 1556, 2537],
  ["peugeot", /3008/, "Peugeot 3008", "suv", 4447, 1841, 1624, 2675],
  ["peugeot", /208/, "Peugeot 208", "hatchback", 3962, 1739, 1460, 2538],
  ["peugeot", /301/, "Peugeot 301", "sedan", 4442, 1748, 1466, 2652],
  ["peugeot", /partner|rifter/, "Peugeot Partner", "furgon", 4380, 1810, 1801, 2728],
  ["citroen", /berlingo/, "Citroën Berlingo", "furgon", 4380, 1810, 1801, 2728],
  ["citroen", /elys|c-?elysee/, "Citroën C-Elysée", "sedan", 4427, 1748, 1466, 2652],
  ["renault", /duster/, "Renault Duster", "suv", 4315, 1822, 1695, 2673],
  ["renault", /kangoo/, "Renault Kangoo", "furgon", 4213, 1829, 1803, 2697],
  ["renault", /symbol/, "Renault Symbol", "sedan", 4260, 1732, 1518, 2589],
  ["renault", /clio/, "Renault Clio", "hatchback", 4062, 1731, 1448, 2589],
  ["renault", /oroch/, "Renault Oroch", "pickup", 4700, 1821, 1694, 2829],
  ["ford", /ranger/, "Ford Ranger", "pickup", 5359, 1850, 1815, 3220, { long: true, rueda: 0.76 }],
  ["ford", /eco\s*sport/, "Ford EcoSport", "suv", 4245, 1765, 1655, 2520],
  ["ford", /fiesta/, "Ford Fiesta", "sedan", 4409, 1722, 1473, 2489],
  ["ford", /focus/, "Ford Focus", "hatchback", 4360, 1823, 1484, 2648],
  ["ford", /explorer/, "Ford Explorer", "suv", 5006, 1988, 1788, 2866, { rueda: 0.76 }],
  ["ford", /territory/, "Ford Territory", "suv", 4580, 1936, 1674, 2716],
  ["mitsubishi", /l\s*200|triton/, "Mitsubishi L200", "pickup", 5285, 1815, 1780, 3000, { long: true, rueda: 0.76 }],
  ["mitsubishi", /montero\s*sport|nativa/, "Mitsubishi Montero Sport", "todoterreno", 4785, 1815, 1805, 2800, { long: true, rueda: 0.76 }],
  ["mitsubishi", /outlander/, "Mitsubishi Outlander", "suv", 4695, 1810, 1710, 2670, { rueda: 0.72 }],
  ["mitsubishi", /asx/, "Mitsubishi ASX", "suv", 4295, 1770, 1625, 2670],
  ["volkswagen", /gol/, "Volkswagen Gol", "hatchback", 3897, 1656, 1464, 2465],
  ["volkswagen", /voyage/, "Volkswagen Voyage", "sedan", 4218, 1656, 1474, 2467],
  ["volkswagen", /amarok/, "Volkswagen Amarok", "pickup", 5254, 1944, 1834, 3095, { long: true, rueda: 0.78 }],
  ["volkswagen", /golf/, "Volkswagen Golf", "hatchback", 4255, 1799, 1452, 2637],
  ["volkswagen", /t-?cross/, "Volkswagen T-Cross", "suv", 4199, 1760, 1568, 2651],
  ["great wall", /wingle/, "Great Wall Wingle 5", "pickup", 5040, 1760, 1730, 3050, L],
  ["mg", /zs/, "MG ZS", "suv", 4314, 1809, 1644, 2585],
  ["mg", /\b3\b/, "MG 3", "hatchback", 4055, 1729, 1504, 2520],
  ["chery", /tiggo\s*2/, "Chery Tiggo 2", "suv", 4200, 1760, 1570, 2555],
  ["jac", /s2/, "JAC S2", "suv", 4135, 1750, 1570, 2490],
  ["subaru", /xv/, "Subaru XV", "suv", 4465, 1800, 1615, 2665, L],
  ["subaru", /forester/, "Subaru Forester", "suv", 4625, 1815, 1730, 2670, { long: true, rueda: 0.72 }],
  ["subaru", /impreza/, "Subaru Impreza", "hatchback", 4460, 1775, 1480, 2670, L],
  ["isuzu", /npr|nqr/, "Isuzu NPR", "camion", 6000, 1995, 2250, 3365, { long: true, rueda: 0.8 }],
  ["isuzu", /nkr|nhr|elf/, "Isuzu NKR / NHR", "camion", 4700, 1860, 2160, 2490, { long: true, rueda: 0.72 }],
  ["isuzu", /d-?max/, "Isuzu D-Max", "pickup", 5265, 1870, 1790, 3125, { long: true, rueda: 0.76 }],
  ["chevrolet", /npr|nqr/, "Chevrolet NPR", "camion", 6000, 1995, 2250, 3365, { long: true, rueda: 0.8 }],
  ["chevrolet", /nkr|nhr/, "Chevrolet NKR / NHR", "camion", 4700, 1860, 2160, 2490, { long: true, rueda: 0.72 }],
  ["mitsubishi", /canter/, "Mitsubishi Canter", "camion", 5980, 1995, 2245, 3350, { long: true, rueda: 0.78 }],
  ["hino", /300|dutro|xzu/, "Hino 300", "camion", 6000, 2000, 2260, 3400, { long: true, rueda: 0.78 }],
  ["foton", /aumark|bj10/, "Foton Aumark", "camion", 5995, 2050, 2300, 3360, { long: true, rueda: 0.78 }],
  ["foton", /tunland/, "Foton Tunland", "pickup", 5310, 1880, 1860, 3105, { long: true, rueda: 0.76 }],
  ["jac", /10[34]\d|x200|hfc/, "JAC 1040", "camion", 5135, 1820, 2050, 2800, { long: true, rueda: 0.7 }],
  ["jac", /t[68]/, "JAC T8", "pickup", 5325, 1880, 1830, 3090, { long: true, rueda: 0.76 }],
  ["toyota", /dyna/, "Toyota Dyna", "camion", 6000, 1995, 2200, 3430, { long: true, rueda: 0.78 }],
  ["mercedes", /sprinter/, "Mercedes-Benz Sprinter", "van", 5932, 2020, 2700, 3665, { long: true, rueda: 0.7 }],
  ["mercedes", /vito/, "Mercedes-Benz Vito", "van", 5140, 1928, 1910, 3200, { rueda: 0.68 }],
  ["mercedes", /actros|axor/, "Mercedes-Benz Actros", "tracto", 6200, 2500, 3900, 3700, { long: true, rueda: 1.06 }],
  ["mercedes", /atego|accelo/, "Mercedes-Benz Atego", "camion", 7500, 2300, 2900, 4200, { long: true, rueda: 0.95 }],
  ["mercedes", /o\s*-?500|of\s*-?\d{4}|lo\s*-?\d{3}/, "Mercedes-Benz bus O500", "bus", 12000, 2500, 3300, 6300, { long: true, rueda: 1.06 }],
  ["volvo", /fh|fm|fmx/, "Volvo FH", "tracto", 6000, 2500, 3800, 3700, { long: true, rueda: 1.06 }],
  ["volvo", /b\s*\d{2,3}|b7r|b8r/, "Volvo bus B8R", "bus", 12000, 2550, 3300, 6000, { long: true, rueda: 1.06 }],
  ["scania", /[rgps]\s*\d{3}|serie/, "Scania R", "tracto", 6100, 2500, 3800, 3700, { long: true, rueda: 1.06 }],
  ["freightliner|international|kenworth", /./, "Tracto americano", "tracto", 7000, 2500, 3900, 4400, { long: true, rueda: 1.06 }],
  ["volkswagen", /delivery|constellation|worker/, "Volkswagen Delivery", "camion", 6400, 2200, 2700, 3600, { long: true, rueda: 0.9 }],
  ["isuzu", /frr|fvr|ftr/, "Isuzu FRR", "camion", 7400, 2250, 2600, 4200, { long: true, rueda: 0.95 }],
  ["iveco", /daily/, "Iveco Daily", "van", 5980, 2000, 2650, 3520, { long: true, rueda: 0.72 }],
  ["peugeot", /boxer/, "Peugeot Boxer", "van", 5413, 2050, 2522, 3450, { rueda: 0.72 }],
  ["fiat", /ducato/, "Fiat Ducato", "van", 5413, 2050, 2522, 3450, { rueda: 0.72 }],
  ["citroen", /jumper/, "Citroën Jumper", "van", 5413, 2050, 2522, 3450, { rueda: 0.72 }],
  ["renault", /master/, "Renault Master", "van", 5550, 2070, 2500, 3682, { rueda: 0.72 }],
  ["ford", /transit/, "Ford Transit", "van", 5531, 2059, 2550, 3750, { long: true, rueda: 0.72 }],
  ["hyundai", /h-?350|solati/, "Hyundai H350", "van", 6195, 2038, 2665, 3670, { long: true, rueda: 0.74 }],
  ["hyundai", /staria/, "Hyundai Staria", "minivan", 5253, 1997, 1990, 3273, { rueda: 0.72 }],
  ["hyundai", /county/, "Hyundai County", "bus", 7085, 2035, 2755, 4085, { long: true, rueda: 0.8 }],
  ["toyota", /coaster/, "Toyota Coaster", "bus", 6990, 2080, 2635, 3935, { long: true, rueda: 0.8 }],
  ["bmw", /(serie|series)?\s*3|\b3\d\di\b/, "BMW Serie 3", "sedan", 4624, 1811, 1429, 2810, L],
  ["mercedes", /\bc\b|clase\s*c|c\s*\d{3}/, "Mercedes-Benz Clase C", "sedan", 4686, 1810, 1442, 2840, L],
];

/** Medidas típicas de cada carrocería, para los modelos que no están en la lista. */
const TIPICAS: Record<Carroceria, [largo: number, ancho: number, alto: number, entreEjes: number, rueda: number]> = {
  sedan: [4.4, 1.73, 1.47, 2.6, 0.62], hatchback: [3.95, 1.7, 1.48, 2.5, 0.6], station: [4.6, 1.78, 1.5, 2.7, 0.64],
  coupe: [4.3, 1.78, 1.36, 2.55, 0.64], suv: [4.4, 1.8, 1.65, 2.62, 0.7], todoterreno: [4.75, 1.86, 1.82, 2.78, 0.76],
  pickup: [5.3, 1.85, 1.8, 3.1, 0.76], minivan: [4.6, 1.78, 1.72, 2.8, 0.64], furgon: [4.35, 1.8, 1.8, 2.72, 0.64], van: [5.2, 1.9, 2.1, 3.2, 0.68],
  camion: [5.6, 1.9, 2.15, 3.0, 0.74], convertible: [4.3, 1.8, 1.32, 2.55, 0.64], bus: [11.0, 2.5, 3.2, 5.6, 1.0], tracto: [6.3, 2.5, 3.7, 3.8, 1.05],
};
const DESDE_TIPO: Partial<Record<TipoVehiculo, Carroceria>> = {
  sedan: "sedan", hatchback: "hatchback", station: "station", coupe: "coupe", convertible: "convertible", suv: "suv", todoterreno: "todoterreno",
  pickup: "pickup", minivan: "minivan", furgon: "furgon", van: "van", camion: "camion", tracto: "tracto", bus: "bus",
};
const LONGITUDINAL_POR_TIPO: Carroceria[] = ["pickup", "todoterreno", "van", "camion", "bus", "tracto"];
/** Llevan ruedas dobles atrás. */
export const RUEDAS_DOBLES: Carroceria[] = ["camion", "bus", "tracto"];

const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Las medidas del vehículo: las de fábrica si el modelo está en la lista, si no las típicas de su carrocería. */
export function medidasDe(v: { marca?: string | null; modelo?: string | null; anio?: number | string | null; tipo?: TipoVehiculo | null; version?: string | null }): Medidas {
  const marca = normal(v.marca ?? "").replace(/-benz$/, "").replace(/^gwm$/, "great wall");
  const modelo = normal(`${v.modelo ?? ""} ${v.version ?? ""}`);
  const anio = Number(v.anio) || 0;
  const ficha = marca && modelo
    ? FICHAS.find(([m, re, , , , , , , o]) => m.split("|").some((x) => marca.startsWith(x)) && re.test(modelo) && (!anio || ((!o?.desde || anio >= o.desde) && (!o?.hasta || anio <= o.hasta))))
    : undefined;
  if (ficha) {
    const [, , nombre, carroceria, largo, ancho, alto, entreEjes, o] = ficha;
    return { carroceria, largo: largo / 1000, ancho: ancho / 1000, alto: alto / 1000, entreEjes: entreEjes / 1000, rueda: o?.rueda ?? TIPICAS[carroceria][4], disposicion: o?.long ? "longitudinal" : "transversal", modelo: nombre };
  }
  const carroceria = (v.tipo && DESDE_TIPO[v.tipo]) || "sedan";
  const [largo, ancho, alto, entreEjes, rueda] = TIPICAS[carroceria];
  return { carroceria, largo, ancho, alto, entreEjes, rueda, disposicion: LONGITUDINAL_POR_TIPO.includes(carroceria) ? "longitudinal" : "transversal", modelo: "" };
}

/* ---------- Forma de la carrocería, vista de lado. x: 0 = parachoques delantero, crece hacia atrás. ---------- */

/** Proporciones del perfil de cada carrocería (fracción del largo y de la altura). */
const PERFIL: Record<Carroceria, { capo: number; techo: [number, number]; cola: number; altoCola: number; altoCapo: number; suelo: number }> = {
  sedan: { capo: 0.31, techo: [0.45, 0.7], cola: 0.86, altoCola: 0.69, altoCapo: 0.66, suelo: 0.14 },
  coupe: { capo: 0.33, techo: [0.47, 0.66], cola: 0.87, altoCola: 0.7, altoCapo: 0.64, suelo: 0.12 },
  hatchback: { capo: 0.27, techo: [0.43, 0.84], cola: 0.97, altoCola: 0.88, altoCapo: 0.64, suelo: 0.14 },
  station: { capo: 0.27, techo: [0.42, 0.9], cola: 0.98, altoCola: 0.9, altoCapo: 0.64, suelo: 0.14 },
  suv: { capo: 0.28, techo: [0.42, 0.9], cola: 0.985, altoCola: 0.9, altoCapo: 0.68, suelo: 0.19 },
  todoterreno: { capo: 0.29, techo: [0.42, 0.93], cola: 0.995, altoCola: 0.93, altoCapo: 0.66, suelo: 0.22 },
  minivan: { capo: 0.22, techo: [0.36, 0.93], cola: 0.99, altoCola: 0.9, altoCapo: 0.6, suelo: 0.15 },
  furgon: { capo: 0.2, techo: [0.32, 0.98], cola: 0.995, altoCola: 0.96, altoCapo: 0.56, suelo: 0.15 },
  van: { capo: 0.08, techo: [0.18, 0.98], cola: 0.995, altoCola: 0.96, altoCapo: 0.5, suelo: 0.17 },
  pickup: { capo: 0.25, techo: [0.36, 0.58], cola: 1, altoCola: 0.58, altoCapo: 0.62, suelo: 0.21 },
  camion: { capo: 0, techo: [0.05, 0.32], cola: 1, altoCola: 0.6, altoCapo: 0.48, suelo: 0.22 },
  bus: { capo: 0, techo: [0.03, 0.99], cola: 1, altoCola: 0.95, altoCapo: 0.36, suelo: 0.25 },
  tracto: { capo: 0, techo: [0.05, 0.36], cola: 1, altoCola: 0.3, altoCapo: 0.4, suelo: 0.25 },
  convertible: { capo: 0.33, techo: [0.42, 0.44], cola: 0.87, altoCola: 0.7, altoCapo: 0.66, suelo: 0.12 },
};

export interface Geometria {
  /** Perfil de la carrocería (sin los pasos de rueda; esos se recortan aparte). */
  contorno: [number, number][];
  /** Vidrios: parabrisas, laterales y luneta, como polígono de lado. */
  vidrio: [number, number][];
  ejeDel: number;
  ejeTras: number;
  radio: number;
  suelo: number;
  /** Dónde termina el vano del motor (cortafuego). */
  cortafuego: number;
  altoCapo: number;
  /** Solo camionetas y camiones: dónde empieza la caja de carga y a qué altura va su piso. */
  caja?: number;
  pisoCaja?: number;
  /** El tablero (distancia desde adelante y altura), el piso de la cabina y los asientos delanteros. */
  tableroX: number;
  altoTablero: number;
  pisoCabina: number;
  asientoX: number;
  /** Camiones y vans: la cabina va sobre el motor. */
  cabinaAdelantada: boolean;
  /** Todos los ejes, de adelante hacia atrás (los tractos llevan dos atrás). */
  ejes: number[];
}

export function geometria(m: Medidas): Geometria {
  const p = PERFIL[m.carroceria];
  const { largo: Lg, alto: H } = m;
  const radio = m.rueda / 2;
  const voladizo = Lg - m.entreEjes;
  // Motor delantero: el voladizo de adelante suele ser algo mayor que el de atrás, salvo en vans de cabina avanzada.
  const pesado = m.carroceria === "camion" || m.carroceria === "bus" || m.carroceria === "tracto";
  const ejeDel = voladizo * (m.carroceria === "van" ? 0.42 : pesado ? 0.45 : m.carroceria === "pickup" ? 0.48 : 0.55);
  const ejeTras = ejeDel + m.entreEjes;
  const ejes = m.carroceria === "tracto" ? [ejeDel, ejeTras - 0.68, ejeTras + 0.68] : [ejeDel, ejeTras];
  const suelo = p.suelo;
  const capo = H * p.altoCapo;
  const x = (f: number) => f * Lg;
  if (m.carroceria === "camion") {
    // Cabina sobre el motor, frente casi vertical, y caja de carga atrás.
    const cab = Math.min(1.8, Lg * 0.34);
    const borde = H * p.altoCola;
    return {
      contorno: [[0.02, suelo + 0.1], [0, 0.55], [0.01, H * 0.5], [0.07, H * 0.62], [0.22, H * 0.97], [0.3, H], [cab - 0.05, H], [cab, H * 0.97], [cab, borde], [cab + 0.06, borde], [Lg, borde], [Lg, suelo + 0.35], [Lg - 0.03, suelo + 0.1]],
      vidrio: [[0.08, H * 0.64], [0.23, H * 0.94], [cab - 0.08, H * 0.94], [cab - 0.08, H * 0.66]],
      ejeDel, ejeTras, radio, suelo, cortafuego: ejeDel + 0.7, altoCapo: H * p.altoCapo, caja: cab + 0.06, pisoCaja: borde - 0.42,
      tableroX: 0.32, altoTablero: H * 0.6, pisoCabina: H * 0.44, asientoX: cab - 0.5, cabinaAdelantada: true, ejes,
    };
  }
  if (m.carroceria === "bus") {
    return {
      contorno: [[0.02, suelo + 0.1], [0, 0.6], [0.03, H * 0.35], [0.12, H * 0.95], [0.3, H], [Lg - 0.2, H], [Lg, H * 0.95], [Lg, suelo + 0.3], [Lg - 0.03, suelo + 0.1]],
      vidrio: [[0.06, H * 0.4], [0.16, H * 0.92], [Lg - 0.3, H * 0.92], [Lg - 0.3, H * 0.58], [1.2, H * 0.58], [1.0, H * 0.4]],
      ejeDel, ejeTras, radio, suelo, cortafuego: ejeDel + 0.7, altoCapo: H * p.altoCapo,
      tableroX: 0.45, altoTablero: H * 0.45, pisoCabina: H * 0.3, asientoX: 1.4, cabinaAdelantada: true, ejes,
    };
  }
  if (m.carroceria === "tracto") {
    // Cabina alta sobre el motor; atrás solo el chasis con la quinta rueda.
    const cab = 2.3;
    const chasis = H * p.altoCola;
    return {
      contorno: [[0.02, suelo + 0.15], [0, 0.7], [0.03, H * 0.45], [0.1, H * 0.95], [0.3, H], [cab - 0.08, H], [cab, H * 0.96], [cab, chasis], [Lg, chasis], [Lg, suelo + 0.5], [Lg - 0.05, suelo + 0.15]],
      vidrio: [[0.06, H * 0.5], [0.14, H * 0.82], [cab * 0.55, H * 0.82], [cab * 0.55, H * 0.55]],
      ejeDel, ejeTras, radio, suelo, cortafuego: ejeDel + 0.8, altoCapo: H * p.altoCapo,
      tableroX: 0.4, altoTablero: H * 0.55, pisoCabina: H * 0.4, asientoX: 1.2, cabinaAdelantada: true, ejes,
    };
  }
  const contorno: [number, number][] = [
    [x(0.012), suelo + 0.08], [0, capo * 0.62], [x(0.01), capo * 0.88], [x(0.05), capo * 0.98],
    [x(p.capo), capo], [x(p.techo[0]), H * 0.985], [x(p.techo[0] + 0.03), H], [x(p.techo[1] - 0.02), H], [x(p.techo[1]), H * 0.985],
  ];
  if (m.carroceria === "convertible") {
    const parabrisas = H * 0.98;
    const c: [number, number][] = [
      [x(0.012), suelo + 0.08], [0, capo * 0.62], [x(0.01), capo * 0.88], [x(0.05), capo * 0.98], [x(p.capo), capo], [x(0.43), parabrisas], [x(0.44), parabrisas - 0.03],
      [x(0.45), capo + 0.1], [x(0.86), capo + 0.08], [Lg, capo * 0.95], [Lg, capo * 0.55], [x(0.99), suelo + 0.08],
    ];
    const cf = x(p.capo) + 0.04;
    return {
      contorno: c, vidrio: [[x(p.capo) + 0.05, capo + 0.02], [x(0.425), parabrisas - 0.02], [x(0.435), parabrisas - 0.04], [x(p.capo) + 0.1, capo + 0.02]],
      ejeDel, ejeTras, radio, suelo, cortafuego: cf, altoCapo: capo, tableroX: cf + 0.3, altoTablero: capo + 0.02, pisoCabina: suelo, asientoX: cf + 1.05, cabinaAdelantada: false, ejes,
    };
  }
  if (m.carroceria === "pickup") {
    const borde = capo + 0.08;
    contorno.push([x(p.techo[1] + 0.01), borde], [Lg, borde], [Lg, suelo + 0.12], [x(0.99), suelo + 0.08]);
  } else {
    contorno.push([x(p.cola), H * p.altoCola], [Lg, H * p.altoCola * 0.92], [Lg, capo * 0.55], [x(0.99), suelo + 0.08]);
  }
  const vidrio: [number, number][] = [
    [x(p.capo) + 0.05, capo + 0.02], [x(p.techo[0]) + 0.03, H * 0.96], [x(p.techo[1]) - 0.03, H * 0.96],
    m.carroceria === "pickup" ? [x(p.techo[1]) + 0.01, capo + 0.1] : m.carroceria === "sedan" || m.carroceria === "coupe" ? [x(p.cola) - 0.06, H * p.altoCola + 0.02] : [x(p.cola) - 0.01, H * p.altoCola * 0.98],
    m.carroceria === "pickup" ? [x(p.techo[1]) - 0.02, capo + 0.04] : [x(Math.min(p.cola, 0.97)) - 0.05, capo + 0.04],
  ];
  const cortafuego = x(p.capo) + 0.04;
  return {
    contorno, vidrio, ejeDel, ejeTras, radio, suelo, cortafuego, altoCapo: capo,
    caja: m.carroceria === "pickup" ? x(p.techo[1] + 0.01) : undefined, pisoCaja: m.carroceria === "pickup" ? capo - 0.25 : undefined,
    tableroX: cortafuego + 0.3, altoTablero: capo + 0.02, pisoCabina: suelo, asientoX: cortafuego + 1.05, cabinaAdelantada: m.carroceria === "van", ejes,
  };
}

/* ---------- Dónde va cada pieza en 3D. x hacia atrás desde el parachoques, y hacia arriba, z: negativo = lado del conductor. ---------- */

export type Punto3 = [number, number, number];

/** Altura de cada pieza dentro del vano, como fracción de la altura del capó. */
const ALTURA_VANO: Partial<Record<IdPieza, number>> = {
  radiador: 0.6, ventilador: 0.6, bateria: 0.78, caja_fusibles_motor: 0.82, filtro_aire: 0.85, maf: 0.85, cuerpo_aceleracion: 0.82,
  multiple_admision: 0.85, map: 0.9, valvula_egr: 0.78, bobinas: 0.92, inyectores: 0.84, multiple_escape: 0.62, sensor_ckp: 0.32,
  sensor_cmp: 0.88, alternador: 0.55, caja_cambios: 0.42, bomba_freno: 0.82, deposito_refrigerante: 0.84, termostato: 0.72,
  sensor_temperatura: 0.74, pcm: 0.78, unidad_abs: 0.66,
};

export function posiciones(id: IdPieza, m: Medidas, disposicion: Disposicion = m.disposicion): Punto3[] {
  const g = geometria(m);
  const mitad = m.ancho / 2;
  const fija = (PIEZAS[id] as { zonaFija?: string }).zonaFija;
  if (fija === "ruedas_delanteras" || fija === "ruedas_traseras") {
    const x = fija === "ruedas_delanteras" ? g.ejeDel : g.ejeTras;
    return [[x, g.radio, -(mitad - 0.12)], [x, g.radio, mitad - 0.12]];
  }
  const d = dondeMarcar(id, null, disposicion);
  if (!d) return [];
  const [px, py] = d.punto;
  if (d.vista === "motor") {
    // Dibujo del vano: x 30 (conductor) a 330 (acompañante); y 18 (parachoques) a 216 (cortafuego).
    const x = 0.08 + ((py - 18) / 198) * (g.cortafuego - 0.12);
    const z = ((px - 180) / 150) * (mitad - 0.12);
    return [[x, g.altoCapo * (ALTURA_VANO[id] ?? 0.8), z]];
  }
  if (d.vista === "bajo") {
    // Dibujo de lado: x 14 (adelante) a 352 (atrás); y 208 (suelo) a 56 (techo).
    const x = ((px - 14) / 338) * m.largo;
    const y = Math.max(g.suelo * 0.8, ((208 - py) / 152) * m.alto);
    return [[x, y, id === "estanque" || id === "bomba_combustible" ? 0 : -0.15]];
  }
  if (d.vista === "cabina") {
    // Dibujo del tablero: x 10 (conductor) a 350 (acompañante).
    const z = ((px - 180) / 170) * (mitad - 0.1);
    const tablero = g.tableroX + 0.05;
    if (py <= 120) return [[tablero, g.altoTablero + 0.1 - ((py - 48) / 72) * 0.3, z]];
    if (py >= 195) return [[g.tableroX - 0.18, g.pisoCabina + 0.2, z]];
    return [[tablero + ((py - 120) / 104) * 0.5, g.altoTablero - 0.14 - ((py - 120) / 104) * 0.25, z]];
  }
  return [];
}

/* ---------- Qué pieza señala cada código. ---------- */

const RANGOS_P: [number, number, IdPieza][] = [
  [0x0010, 0x0025, "sensor_cmp"], [0x0030, 0x0033, "sonda_antes"], [0x0036, 0x0038, "sonda_despues"], [0x0050, 0x0052, "sonda_antes"], [0x0056, 0x0058, "sonda_despues"],
  [0x0068, 0x0068, "maf"], [0x0087, 0x0093, "bomba_combustible"], [0x0100, 0x0104, "maf"], [0x0105, 0x0109, "map"], [0x0110, 0x0114, "maf"],
  [0x0115, 0x0119, "sensor_temperatura"], [0x0120, 0x0124, "cuerpo_aceleracion"], [0x0125, 0x0126, "sensor_temperatura"], [0x0128, 0x0128, "termostato"],
  [0x0130, 0x0135, "sonda_antes"], [0x0136, 0x0141, "sonda_despues"], [0x0150, 0x0155, "sonda_antes"], [0x0156, 0x0161, "sonda_despues"],
  [0x0171, 0x0175, "maf"], [0x0190, 0x0193, "bomba_combustible"], [0x0200, 0x0208, "inyectores"], [0x0217, 0x0217, "sensor_temperatura"],
  [0x0220, 0x0229, "cuerpo_aceleracion"], [0x0230, 0x0232, "bomba_combustible"], [0x0261, 0x0287, "inyectores"], [0x0300, 0x0312, "bobinas"],
  [0x0335, 0x0339, "sensor_ckp"], [0x0340, 0x0349, "sensor_cmp"], [0x0350, 0x0362, "bobinas"], [0x0365, 0x0369, "sensor_cmp"],
  [0x0400, 0x0409, "valvula_egr"], [0x0420, 0x0439, "catalizador"], [0x0440, 0x0459, "canister"], [0x0460, 0x0464, "estanque"],
  [0x0480, 0x0485, "ventilador"], [0x0486, 0x0489, "valvula_egr"], [0x0496, 0x0499, "canister"], [0x0500, 0x0503, "sensor_abs"],
  [0x0505, 0x0509, "cuerpo_aceleracion"], [0x0560, 0x0563, "bateria"], [0x0620, 0x0625, "alternador"], [0x0627, 0x0629, "bomba_combustible"],
  [0x0600, 0x0699, "pcm"], [0x0700, 0x0899, "caja_cambios"], [0x2002, 0x2002, "filtro_dpf"], [0x2100, 0x2119, "cuerpo_aceleracion"],
  [0x2120, 0x2134, "pedal_acelerador"], [0x2135, 0x2139, "cuerpo_aceleracion"], [0x242f, 0x242f, "filtro_dpf"], [0x2452, 0x2463, "filtro_dpf"],
];
const PIEZA_U: Record<string, IdPieza> = {
  U0100: "pcm", U0101: "caja_cambios", U0121: "unidad_abs", U0122: "unidad_abs", U0126: "sensor_angulo_direccion", U0140: "modulo_carroceria",
  U0151: "modulo_airbag", U0155: "tablero_instrumentos", U0131: "sensor_angulo_direccion", U0167: "antena_inmovilizador",
};

/** La pieza de un módulo, por su nombre: «ABS» → unidad del ABS. */
export function piezaDeModulo(nombre: string): IdPieza | null {
  const n = normal(nombre);
  if (/estacionamiento|epb/.test(n)) return "freno_estacionamiento";
  if (/tpms|neumatic/.test(n)) return "sensor_tpms";
  if (/inmoviliz/.test(n)) return "antena_inmovilizador";
  if (/airbag|srs|bolsa/.test(n)) return "modulo_airbag";
  if (/abs|freno|\besc\b|\besp\b/.test(n)) return "unidad_abs";
  if (/transmi|tcm|caja/.test(n)) return "caja_cambios";
  if (/direcci|eps|\bsas\b/.test(n)) return "sensor_angulo_direccion";
  if (/instrument|tablero|\bipc\b|cluster/.test(n)) return "tablero_instrumentos";
  if (/carrocer|\bbcm\b/.test(n)) return "modulo_carroceria";
  if (/motor|pcm|ecm|ecu|obd/.test(n)) return "pcm";
  return null;
}

/** La pieza que más probablemente señala un código. */
export function piezaDeCodigo(codigo: string, modulo = ""): IdPieza | null {
  const c = codigo.toUpperCase().trim().slice(0, 5);
  const n = parseInt(c.slice(1), 16);
  if (/^P[0-3][0-9A-F]{3}$/.test(c)) {
    for (const [a, b, id] of RANGOS_P) if (n >= a && n <= b) return id;
    return piezaDeModulo(modulo) ?? "pcm";
  }
  if (/^C/.test(c)) {
    if (n >= 0x0031 && n <= 0x0060) return "sensor_abs";
    return piezaDeModulo(modulo) ?? "unidad_abs";
  }
  if (/^B/.test(c)) {
    if (n >= 0x0001 && n <= 0x0099) return "modulo_airbag";
    return piezaDeModulo(modulo) ?? "modulo_carroceria";
  }
  if (/^U/.test(c)) return PIEZA_U[c] ?? piezaDeModulo(modulo) ?? "pcm";
  return piezaDeModulo(modulo);
}

/* ---------- Las marcas del auto 3D. ---------- */

export interface MarcaAuto {
  id: IdPieza;
  /** «falla»: lo dice un código leído (rojo). «causa»: lo propone el análisis (naranjo). */
  nivel: "falla" | "causa";
  codigos: CodigoLeido[];
  causas: CausaProbable[];
}

export function marcasDe(codigos: CodigoLeido[], causas: CausaProbable[] = [], red?: RedLeida | null): MarcaAuto[] {
  const porPieza = new Map<IdPieza, MarcaAuto>();
  const marca = (id: IdPieza, nivel: MarcaAuto["nivel"]) => {
    const m = porPieza.get(id) ?? { id, nivel, codigos: [], causas: [] };
    if (nivel === "falla") m.nivel = "falla";
    porPieza.set(id, m);
    return m;
  };
  for (const c of codigos) {
    const id = piezaDeCodigo(c.codigo, c.modulo);
    if (id) marca(id, "falla").codigos.push(c);
  }
  // Módulos de la red con fallas que no quedaron en ninguna pieza.
  for (const mod of red?.modulos ?? []) {
    if (!mod.fallas) continue;
    const id = piezaDeModulo(mod.nombre);
    if (id && !porPieza.has(id)) marca(id, "falla");
  }
  for (const c of causas) if (c.componente) marca(c.componente, "causa").causas.push(c);
  return [...porPieza.values()].sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === "falla" ? -1 : 1));
}

/** Color de la carrocería según el color anotado del vehículo. */
export function colorDe(texto: string | null | undefined): string {
  const t = normal(texto ?? "");
  const COLORES: [RegExp, string][] = [
    [/negr/, "#2a2d33"], [/blanc/, "#f3f4f6"], [/gris|grafit|plomo/, "#7d8590"], [/plat|plate/, "#b8bec7"], [/roj|burdeo|granate/, "#b3262b"],
    [/azul|celest/, "#2a5db0"], [/verd/, "#2f7d4f"], [/amarill/, "#e5b51b"], [/naranj/, "#e2701c"], [/caf|marron|bronce|beige|champ/, "#8a6a4a"],
  ];
  return COLORES.find(([re]) => re.test(t))?.[1] ?? "#9fb0c8";
}

/** Los modelos con medidas, para elegir a mano. */
export const MODELOS_3D: string[] = [...new Set(FICHAS.map((f) => f[2]))].sort((a, b) => a.localeCompare(b, "es"));

/** Las medidas de un modelo de la lista o de una carrocería elegida a mano. */
export function medidasElegidas(valor: string): Medidas | null {
  const carroceria = CARROCERIAS.find(([c]) => c === valor)?.[0];
  if (carroceria) {
    const [largo, ancho, alto, entreEjes, rueda] = TIPICAS[carroceria];
    return { carroceria, largo, ancho, alto, entreEjes, rueda, disposicion: LONGITUDINAL_POR_TIPO.includes(carroceria) ? "longitudinal" : "transversal", modelo: "" };
  }
  const ficha = FICHAS.find((f) => f[2] === valor);
  if (!ficha) return null;
  const [, , nombre, c, largo, ancho, alto, entreEjes, o] = ficha;
  return { carroceria: c, largo: largo / 1000, ancho: ancho / 1000, alto: alto / 1000, entreEjes: entreEjes / 1000, rueda: o?.rueda ?? TIPICAS[c][4], disposicion: o?.long ? "longitudinal" : "transversal", modelo: nombre };
}
