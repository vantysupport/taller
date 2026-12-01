import type { TipoVehiculo } from "./tipos";
import { normalizar } from "./texto";

type Entrada = [modelo: string, tipo: TipoVehiculo];

/** Modelos frecuentes, para reconocerlos al dictar. El selector usa la nómina completa del SII. */
const CATALOGO: Record<string, Entrada[]> = {
  Toyota: [
    ["Corolla Cross", "suv"], ["Corolla", "sedan"], ["Yaris", "hatchback"],
    ["Hilux", "pickup"], ["RAV4", "suv"], ["Prado", "suv"],
    ["Fortuner", "suv"], ["Rush", "suv"], ["Hiace", "van"],
    ["Coaster", "bus"],
  ],
  Suzuki: [
    ["Swift", "hatchback"], ["Baleno", "hatchback"], ["Alto", "hatchback"],
    ["Celerio", "hatchback"], ["Dzire", "sedan"], ["Vitara", "suv"],
    ["Jimny", "todoterreno"],
  ],
  Hyundai: [
    ["Accent", "sedan"], ["Elantra", "sedan"], ["Tucson", "suv"],
    ["Creta", "suv"], ["Santa Fe", "suv"], ["Grand i10", "hatchback"],
    ["H-1", "van"], ["HD78", "camion"], ["County", "bus"],
  ],
  Kia: [
    ["Morning", "hatchback"], ["Rio", "sedan"], ["Cerato", "sedan"],
    ["Sportage", "suv"], ["Seltos", "suv"], ["Sorento", "suv"],
    ["Frontier", "camion"],
  ],
  Chevrolet: [
    ["Sail", "sedan"], ["Aveo", "sedan"], ["Onix", "hatchback"],
    ["Spark", "hatchback"], ["Groove", "suv"], ["Tracker", "suv"],
    ["Captiva", "suv"], ["D-Max", "pickup"], ["Colorado", "pickup"],
    ["Silverado", "pickup"], ["Camaro", "coupe"], ["N300", "furgon"],
  ],
  Nissan: [
    ["Versa", "sedan"], ["Sentra", "sedan"], ["March", "hatchback"],
    ["Navara", "pickup"], ["Terrano", "pickup"], ["X-Trail", "suv"],
    ["Qashqai", "suv"], ["Kicks", "suv"],
  ],
  Ford: [
    ["Ranger", "pickup"], ["F-150", "pickup"], ["EcoSport", "suv"],
    ["Escape", "suv"], ["Territory", "suv"], ["Explorer", "suv"],
    ["Fiesta", "hatchback"], ["Focus", "hatchback"], ["Mustang", "coupe"],
    ["Transit", "van"],
  ],
  Volkswagen: [
    ["Gol", "hatchback"], ["Polo", "hatchback"], ["Jetta", "sedan"],
    ["T-Cross", "suv"], ["Tiguan", "suv"], ["Amarok", "pickup"],
    ["Transporter", "van"],
  ],
  Mazda: [
    ["CX-30", "suv"], ["CX-5", "suv"], ["BT-50", "pickup"],
    ["Mazda2", "hatchback"], ["Mazda3", "hatchback"], ["MX-5", "coupe"],
  ],
  Mitsubishi: [
    ["L200", "pickup"], ["Montero Sport", "suv"], ["Outlander", "suv"],
    ["ASX", "suv"], ["Canter", "camion"],
  ],
  Peugeot: [
    ["208", "hatchback"], ["301", "sedan"], ["2008", "suv"],
    ["3008", "suv"], ["Partner", "furgon"], ["Boxer", "van"],
  ],
  Citroën: [["C3", "hatchback"], ["C4 Cactus", "suv"], ["Berlingo", "furgon"]],
  Renault: [
    ["Symbol", "sedan"], ["Logan", "sedan"], ["Kwid", "hatchback"],
    ["Duster", "suv"], ["Oroch", "pickup"], ["Master", "van"],
  ],
  MG: [["MG3", "hatchback"], ["ZS", "suv"], ["ZX", "suv"], ["HS", "suv"]],
  Chery: [["Tiggo 2", "suv"], ["Tiggo 3", "suv"], ["Tiggo 7", "suv"], ["Tiggo 8", "suv"]],
  Changan: [["CS15", "suv"], ["CS35", "suv"], ["Hunter", "pickup"]],
  Maxus: [["T60", "pickup"], ["T90", "pickup"], ["Deliver 9", "van"]],
  "Great Wall": [["Wingle 5", "pickup"], ["Wingle", "pickup"], ["Poer", "pickup"]],
  JAC: [["S2", "suv"], ["T6", "pickup"], ["T8", "pickup"]],
  Honda: [["Civic", "sedan"], ["Accord", "sedan"], ["CR-V", "suv"], ["HR-V", "suv"]],
  Subaru: [["Impreza", "hatchback"], ["Forester", "suv"], ["XV", "suv"]],
  Fiat: [["Argo", "hatchback"], ["Strada", "pickup"], ["Ducato", "van"]],
  Jeep: [["Wrangler", "todoterreno"], ["Grand Cherokee", "suv"], ["Renegade", "suv"]],
  Ram: [["700", "pickup"], ["1500", "pickup"]],
  BMW: [["Serie 3", "sedan"], ["X3", "suv"], ["X5", "suv"]],
  Audi: [["A3", "hatchback"], ["A4", "sedan"], ["Q5", "suv"]],
  "Mercedes-Benz": [
    ["Clase C", "sedan"], ["GLC", "suv"], ["Sprinter", "van"],
    ["Actros", "camion"],
  ],
  Volvo: [["XC60", "suv"], ["FH", "camion"], ["FMX", "camion"]],
  Isuzu: [["NPR", "camion"], ["NQR", "camion"], ["FTR", "camion"]],
  Hino: [["Serie 300", "camion"], ["Serie 500", "camion"]],
  Scania: [["Serie R", "camion"], ["Serie P", "camion"]],
};

export interface ModeloCatalogo {
  marca: string;
  modelo: string;
  tipo: TipoVehiculo;
}

export const MODELOS: ModeloCatalogo[] = Object.entries(CATALOGO).flatMap(([marca, entradas]) =>
  entradas.map(([modelo, tipo]) => ({ marca, modelo, tipo })),
);

export const MARCAS = Object.keys(CATALOGO);

export const ALIAS_MARCA: Record<string, string> = {
  mercedes: "Mercedes-Benz",
  "mercedes benz": "Mercedes-Benz",
  vw: "Volkswagen",
  chevy: "Chevrolet",
};

const compacto = (texto: string) => normalizar(texto).replace(/[^a-z0-9]/g, "");

/** Busca el modelo en el catálogo; acepta versiones ("Hilux SRV 4x4"). */
export function buscarModelo(marca: string, modelo: string): ModeloCatalogo | null {
  const m = compacto(marca);
  const texto = compacto(modelo);
  if (!m || !texto) return null;
  const candidatos = MODELOS.filter((x) => compacto(x.marca) === m);
  return (
    candidatos.find((x) => compacto(x.modelo) === texto) ??
    candidatos.filter((x) => texto.startsWith(compacto(x.modelo))).sort((a, b) => b.modelo.length - a.modelo.length)[0] ??
    null
  );
}

export const COLORES: Record<string, string> = {
  Blanco: "#eef1f5",
  Negro: "#1a1e27",
  Gris: "#6d7480",
  Plata: "#b7bec8",
  Azul: "#1d4fb8",
  Celeste: "#7fb2e5",
  Rojo: "#b3202a",
  Burdeo: "#5c1424",
  Verde: "#24573d",
  Amarillo: "#e3b51f",
  Naranjo: "#d9641e",
  Café: "#5a3d2b",
  Beige: "#cdbf9f",
};

export function colorHex(color: string | null): string {
  const clave = normalizar(color ?? "");
  return Object.entries(COLORES).find(([nombre]) => clave.startsWith(normalizar(nombre)))?.[1] ?? "#2a55c4";
}

export const COMBUSTIBLES = ["Bencina", "Diésel", "GLP", "GNC", "Híbrido", "Eléctrico"];
export const TRANSMISIONES = ["Manual", "Automática", "CVT"];
export const TRACCIONES = ["Delantera", "Trasera", "4x2", "4x4 / AWD", "6x2", "6x4", "6x6", "8x4"];
