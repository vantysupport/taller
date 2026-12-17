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
