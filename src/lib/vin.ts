/*
 * Lo que dice el VIN por sí solo: la marca (por sus 3 primeras letras, el código del fabricante)
 * y el año del modelo (la letra 10). El modelo exacto no se puede saber sin la base de cada fabricante.
 */

const FABRICANTES: [RegExp, string][] = [
  [/^KM[HJ]/, "Hyundai"], [/^KMF/, "Hyundai"], [/^KN[ACDE]/, "Kia"], [/^KPT|^KPA/, "SsangYong"],
  [/^JT|^MR0|^MHF|^8AJ|^9BR|^NMT|^SB1|^VNK|^AHT|^6T1|^4T|^5T|^2T/, "Toyota"],
  [/^JN|^3N|^VSK|^MNT|^94D|^1N|^5N|^SJN|^MDH/, "Nissan"],
  [/^JS|^MA3|^TSM|^MBH|^VSE/, "Suzuki"],
  [/^KL|^9BG|^8AG|^LSG|^1G|^2G|^3G|^KPC|^MMM/, "Chevrolet"],
  [/^1F|^2F|^3F|^9BF|^MAJ|^WF0|^8AF|^MNB|^6FP/, "Ford"],
  [/^JM|^MM8|^4F|^PE1/, "Mazda"], [/^VF3|^8AD|^936/, "Peugeot"], [/^VF7|^935|^8BC/, "Citroën"], [/^VF1|^93Y|^8A1|^VF6|^9FB/, "Renault"],
  [/^9BW|^WVW|^8AW|^WV1|^WV2|^3VW|^1VW|^LFV|^LSV/, "Volkswagen"], [/^JMB|^JMY|^MMB|^MMC|^JA4|^8A4|^93X/, "Mitsubishi"],
  [/^LGW|^LZG/, "Great Wall"], [/^LSJ|^SDP/, "MG"], [/^LVV|^LVT/, "Chery"], [/^LJ1|^LJ8/, "JAC"], [/^JAL|^JAA|^MPA|^J8Z|^JAC/, "Isuzu"],
  [/^JF[12]|^4S/, "Subaru"], [/^WBA|^WBS|^WBX|^4US|^5UX/, "BMW"], [/^WDD|^WDB|^WDC|^W1K|^W1N|^4JG/, "Mercedes-Benz"],
  [/^LVS|^LFP/, "Ford"], [/^LS5|^LDC/, "Changan"], [/^LB3|^L6T/, "Geely"], [/^LRW|^5YJ/, "Tesla"], [/^JHM|^1HG|^2HG|^93H|^MRH/, "Honda"],
  [/^LGB|^LDN/, "Dongfeng"], [/^LVB|^LFF|^LVC/, "Foton"], [/^JHF|^JHD/, "Hino"], [/^LKL|^LWV/, "Kia"], [/^SAL/, "Land Rover"], [/^SAJ/, "Jaguar"],
  [/^WAU|^TRU/, "Audi"], [/^VSS/, "Seat"], [/^TMB/, "Skoda"], [/^ZFA|^9BD/, "Fiat"], [/^ZAR/, "Alfa Romeo"], [/^YV1/, "Volvo"], [/^1C4|^1C6|^3C4/, "Jeep"],
  [/^1C3|^2C3/, "Chrysler"], [/^WMW/, "Mini"], [/^WP0|^WP1/, "Porsche"], [/^JDA|^JD1/, "Daihatsu"], [/^MAL/, "Hyundai"], [/^MAK|^MAT/, "Tata"], [/^MA1|^MAN/, "Mahindra"],
];

const LETRAS_ANIO = "ABCDEFGHJKLMNPRSTVWXY123456789";

export function marcaDeVin(vin: string): string {
  const v = vin.toUpperCase().trim();
  if (v.length < 3) return "";
  return FABRICANTES.find(([re]) => re.test(v))?.[1] ?? "";
}

/** El año del modelo (letra 10). Entre los dos ciclos posibles (1980–2009 y 2010–2039) se queda con el más nuevo que no sea futuro. */
export function anioDeVin(vin: string, hoy = new Date().getFullYear()): number | null {
  const v = vin.toUpperCase().trim();
  if (v.length !== 17) return null;
  const i = LETRAS_ANIO.indexOf(v[9]);
  if (i < 0) return null;
  const nuevo = 2010 + i;
  return nuevo <= hoy + 1 ? nuevo : 1980 + i;
}

/** Lo que se sacó del VIN en la base NHTSA. Los campos vacíos no se supieron. */
export interface InfoVin {
  marca: string;
  modelo: string;
  anio: string;
  motor: string;
  combustible: string;
  /** El tipo de vehículo de la app (sedan, pickup, camion…), si la carrocería se reconoce. */
  tipo: string;
}

const CARROCERIA_VPIC: [RegExp, string][] = [
  [/truck-?tractor/i, "tracto"], [/\bbus\b/i, "bus"], [/low cab forward|cab ?over|chassis cab|incomplete|stripped|straight truck/i, "camion"],
  [/pickup/i, "pickup"], [/minivan/i, "minivan"], [/cargo van|\bvan\b/i, "van"], [/sport utility|suv|multi-?purpose|crossover/i, "suv"],
  [/convertible|cabriolet|roadster/i, "convertible"], [/coupe/i, "coupe"], [/wagon/i, "station"], [/hatchback|liftback/i, "hatchback"], [/sedan|saloon|notchback/i, "sedan"],
];

const limpio = (x: unknown, max = 60) => (typeof x === "string" ? x.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max) : "");
const capital = (t: string) => t.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

export function infoDeVpic(x: unknown): InfoVin {
  const r = (typeof x === "object" && x !== null ? x : {}) as Record<string, unknown>;
  const cuerpo = `${limpio(r.BodyClass, 120)} ${limpio(r.VehicleType, 60)}`;
  const litros = limpio(r.DisplacementL, 8);
  const motor = [litros && Number(litros) ? `${Number(Number(litros).toFixed(1))} L` : "", limpio(r.EngineModel, 30)].filter(Boolean).join(" ");
  const comb = limpio(r.FuelTypePrimary, 40);
  return {
    marca: capital(limpio(r.Make, 40)),
    modelo: limpio(r.Model, 60),
    anio: /^(19|20)\d{2}$/.test(limpio(r.ModelYear, 4)) ? limpio(r.ModelYear, 4) : "",
    motor,
    combustible: /diesel/i.test(comb) ? "Diésel" : /gasoline/i.test(comb) ? "Bencina" : /electric/i.test(comb) ? "Eléctrico" : "",
    tipo: CARROCERIA_VPIC.find(([re]) => re.test(cuerpo))?.[1] ?? (/truck/i.test(cuerpo) ? "camion" : ""),
  };
}

/** Revisa lo que devolvió la ruta /api/vin antes de usarlo. */
export function leerInfoVin(x: unknown): InfoVin {
  const r = (typeof x === "object" && x !== null ? x : {}) as Record<string, unknown>;
  const tipo = limpio(r.tipo, 20);
  return {
    marca: limpio(r.marca, 40), modelo: limpio(r.modelo, 60), anio: /^(19|20)\d{2}$/.test(limpio(r.anio, 4)) ? limpio(r.anio, 4) : "",
    motor: limpio(r.motor, 40), combustible: limpio(r.combustible, 20), tipo: /^[a-z]{3,12}$/.test(tipo) ? tipo : "",
  };
}
