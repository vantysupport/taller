import { describe, expect, it } from "vitest";
import { anioDelTitulo, elegirFotos, esDeWikimedia, nombresPara, type Candidata } from "../src/lib/fotos";

const foto = (titulo: string, extra: Partial<Candidata> = {}): Candidata => ({
  titulo, url: "https://upload.wikimedia.org/a.jpg", pagina: "https://commons.wikimedia.org/wiki/File:a", autor: "Autor", licencia: "CC BY-SA 4.0",
  licenciaUrl: null, ancho: 4000, alto: 2500, mime: "image/jpeg", ...extra,
});
const elegir = (titulos: string[], marca: string, modelo: string, anio: number | null = null) =>
  elegirFotos(titulos.map((t) => foto(t)), { marca, modelo, anio }).map((f) => f.titulo);

describe("fotos reales", () => {
  // Títulos reales que devolvió Wikimedia Commons.
  it("descarta usos especiales, prototipos, eléctricos y otras generaciones", () => {
    expect(
      elegir(
        [
          "Alsager Carnival - fire service Toyota Hilux - Jun 2025.jpg", "Toyota HiLux GR Sport 1X7A7281.jpg", "Toyota HiLux FCEV Prototype, IAA 2024, Hanover (P1200041).jpg",
          "2026 Toyota Hilux Z.jpg", "2026 Toyota Hilux BEV.jpg", "1982 Toyota Hilux 1.jpg", "Toyota Hilux 4x2 2.4 J security truck 20221015.jpg",
        ],
        "Toyota", "Hilux", 2021,
      ),
    ).toEqual(["Toyota HiLux GR Sport 1X7A7281.jpg"]);
  });

  it("usa el nombre equivalente y prefiere la generación correcta de frente", () => {
    expect(nombresPara({ marca: "Kia", modelo: "Morning" })).toEqual([["Kia", "Picanto"]]);
    const fotos = elegir(
      ["Kia Picanto (SA) DSC 7987.jpg", "2017 Kia Picanto GT-Line S 1.2 Rear.jpg", "2017 Kia Picanto GT-Line S 1.2 Front.jpg", "2024 Kia Picanto (JA) IAA 2025 DSC 1271.jpg"],
      "Kia", "Morning", 2018,
    );
    expect(fotos[0]).toBe("2017 Kia Picanto GT-Line S 1.2 Front.jpg");
    expect(fotos).not.toContain("2017 Kia Picanto GT-Line S 1.2 Rear.jpg");
    expect(fotos).not.toContain("2024 Kia Picanto (JA) IAA 2025 DSC 1271.jpg");
  });

  it("no confunde modelos parecidos ni de otra marca", () => {
    expect(elegir(["Chery Tiggo 3x Plus IMG003.jpg", "Chery Tiggo 8 2.jpg", "MVM X22 02 2024-07-31.jpg", "Chery Tiggo 5 001.jpg"], "Chery", "Tiggo 2", 2020)).toEqual([]);
    expect(elegir(["2021 Toyota Corolla Cross front.jpg", "2021 Toyota Corolla front.jpg"], "Toyota", "Corolla", 2021)).toEqual(["2021 Toyota Corolla front.jpg"]);
    expect(elegir(["Suzuki Grand Vitara front.jpg"], "Suzuki", "Vitara", 2018)).toEqual([]);
    expect(elegir(["2024 Fiat Ducato DSC 7199.jpg", "Rhonegletscher.jpg"], "Peugeot", "Boxer", 2020)).toEqual([]);
    expect(elegir(["Great Wall Wingle 5.jpg"], "Great Wall", "Wingle5", 2016)).toEqual(["Great Wall Wingle 5.jpg"]);
  });

  it("descarta los errores encontrados al revisar las fotos en la app", () => {
    expect(elegir(["2019 Hyundai Accent 1.6 GL taxicab, front right.jpg"], "Hyundai", "Accent", 2020)).toEqual([]);
    expect(elegir(["2019 Hyundai Accent front.jpg"], "Hyundai", "Accent", 2016)).toEqual([]);
    expect(elegir(["2016 Toyota Hilux FX.jpg"], "Toyota", "Hilux", 2021)).toEqual([]);
    expect(elegir(["2013-2017 Isuzu Elf NHR 55 CC 2.8 (20190131).jpg"], "Isuzu", "NPR", 2017)).toEqual([]);
    expect(elegir(["Isuzu Elf Mio.jpg", "Isuzu Elf.jpg"], "Isuzu", "NPR", 2017)).toEqual([]);
    expect(elegir(["2025 Toyota Hilux Travo Prerunner Smart-Cab 2.8 Premium.jpg"], "Toyota", "Hilux", 2021)).toEqual([]);
    expect(elegir(["2017 Toyota Hilux.jpg", "2020 Toyota Hilux.jpg"], "Toyota", "Hilux", 2021)[0]).toBe("2020 Toyota Hilux.jpg");
    expect(elegir(["2015 Isuzu Elf NPR.jpg"], "Isuzu", "NPR", 2017)).toHaveLength(1);
  });

  it("prefiere fotos tomadas en Chile y exige licencia y formato adecuados", () => {
    expect(elegir(["Maxus T60 MAX Auto Zuerich 2025 DSC 3516.jpg", "Maxus T60 DX Valpo.jpg"], "Maxus", "T60", 2021)[0]).toBe("Maxus T60 DX Valpo.jpg");
    const v = { marca: "Suzuki", modelo: "Swift", anio: 2020 };
    const t = "Suzuki Swift front.jpg";
    expect(elegirFotos([foto(t, { licencia: "CC BY-NC 4.0" }), foto(t, { licencia: "" }), foto(t, { ancho: 2000, alto: 3000 }), foto(t, { mime: "image/svg+xml" })], v)).toEqual([]);
    expect(elegirFotos([foto(t, { licencia: "CC0" })], v)).toHaveLength(1);
  });

  it("separa el año del modelo de la fecha de la foto", () => {
    expect(anioDelTitulo("2018 Suzuki Swift SZ5.jpg")).toBe(2018);
    expect(anioDelTitulo("Peugeot Boxer (2014) IMG 1829.jpg")).toBe(2014);
    expect(anioDelTitulo("Kia Picanto (JA; 2017).jpg")).toBe(2017);
    expect(anioDelTitulo("Chevrolet Sail 3 Sanming 02 2022-08-03.jpg")).toBeNull();
    expect(anioDelTitulo("Maxus T60 20190708 142849.jpg")).toBeNull();
  });

  it("acepta solo direcciones seguras de Wikimedia", () => {
    expect(esDeWikimedia("https://upload.wikimedia.org/a.jpg")).toBe(true);
    expect(esDeWikimedia("http://upload.wikimedia.org/a.jpg")).toBe(false);
    expect(esDeWikimedia("https://wikimedia.org.ejemplo.com/a.jpg")).toBe(false);
    expect(esDeWikimedia("javascript:alert(1)")).toBe(false);
  });
});
