/**
 * Años aproximados a los que corresponden las medidas de `catalogo.ts`.
 * Son rangos prudentes: el cambio de generación varía según el país y la versión.
 * El Jimny se omite a propósito: la nómina del SII mezcla dos generaciones en los mismos años.
 * El Alto y el EcoSport se omiten porque sus medidas no se pudieron confirmar.
 * Si un modelo no está aquí, la app no afirma que sus medidas sean las de ese año.
 */
export const GENERACIONES: Record<string, [desde: number, hasta: number]> = {
  "Toyota Corolla Cross": [2021, 2025], "Toyota Corolla": [2020, 2025], "Toyota Hilux": [2016, 2024], "Toyota RAV4": [2019, 2025],
  "Toyota Prado": [2014, 2023], "Toyota Fortuner": [2016, 2025], "Toyota Rush": [2018, 2025], "Toyota Hiace": [2019, 2025],
  "Suzuki Swift": [2018, 2023], "Suzuki Baleno": [2016, 2021], "Suzuki Celerio": [2022, 2025],
  "Suzuki Dzire": [2018, 2024], "Suzuki Vitara": [2015, 2025],
  "Hyundai Accent": [2018, 2022], "Hyundai Elantra": [2021, 2025], "Hyundai Tucson": [2016, 2020], "Hyundai Creta": [2020, 2025],
  "Hyundai Santa Fe": [2019, 2023], "Hyundai Grand i10": [2014, 2019], "Hyundai H-1": [2008, 2021],
  "Kia Morning": [2017, 2023], "Kia Rio": [2018, 2023], "Kia Cerato": [2019, 2024], "Kia Sportage": [2016, 2021], "Kia Seltos": [2020, 2025],
  "Kia Sorento": [2021, 2025],
  "Chevrolet Sail": [2016, 2023], "Chevrolet Onix": [2020, 2025], "Chevrolet Groove": [2021, 2025], "Chevrolet Tracker": [2020, 2025],
  "Chevrolet Captiva": [2019, 2025], "Chevrolet Silverado": [2019, 2025], "Chevrolet Camaro": [2016, 2024],
  "Nissan Versa": [2020, 2025], "Nissan Sentra": [2020, 2025], "Nissan March": [2011, 2020], "Nissan Navara": [2015, 2025],
  "Nissan X-Trail": [2022, 2025], "Nissan Qashqai": [2014, 2021], "Nissan Kicks": [2017, 2024],
  "Ford Ranger": [2012, 2022], "Ford F-150": [2015, 2020], "Ford Escape": [2020, 2025], "Ford Territory": [2019, 2022],
  "Ford Explorer": [2020, 2025], "Ford Mustang": [2015, 2023],
  "Volkswagen Polo": [2018, 2025], "Volkswagen Jetta": [2019, 2025], "Volkswagen T-Cross": [2019, 2025], "Volkswagen Amarok": [2011, 2022],
  "Mazda CX-30": [2020, 2025], "Mazda CX-5": [2017, 2025], "Mazda BT-50": [2021, 2025], "Mazda Mazda2": [2015, 2025], "Mazda Mazda3": [2019, 2025],
  "Mazda MX-5": [2016, 2025],
  "Mitsubishi L200": [2019, 2023], "Mitsubishi Montero Sport": [2020, 2025], "Mitsubishi Outlander": [2013, 2021], "Mitsubishi ASX": [2020, 2023],
  "Peugeot 208": [2020, 2025], "Peugeot 301": [2012, 2021], "Peugeot 2008": [2020, 2025], "Peugeot 3008": [2017, 2023], "Peugeot Partner": [2019, 2025],
  "Citroën C3": [2017, 2023], "Citroën Berlingo": [2019, 2025], "Renault Kwid": [2017, 2022], "Renault Duster": [2018, 2024], "Renault Oroch": [2016, 2022],
  "MG ZS": [2018, 2024], "MG ZX": [2020, 2025], "MG HS": [2019, 2024], "Maxus T60": [2017, 2025], "Maxus Deliver 9": [2020, 2025],
  "Great Wall Poer": [2020, 2025], "Honda Civic": [2017, 2021], "Honda CR-V": [2017, 2022], "Honda HR-V": [2015, 2021],
  "Subaru Forester": [2019, 2024], "Subaru XV": [2018, 2023], "Fiat Argo": [2018, 2025], "Fiat Strada": [2021, 2025],
  "Jeep Wrangler": [2018, 2025], "Jeep Renegade": [2015, 2025], "Jeep Grand Cherokee": [2011, 2021], "Ram 700": [2021, 2025], "Ram 1500": [2019, 2025],
  "BMW Serie 3": [2019, 2025], "BMW X3": [2018, 2024], "BMW X5": [2019, 2025], "Audi A4": [2020, 2025], "Mercedes-Benz Clase C": [2014, 2021],
  "Volvo XC60": [2018, 2025],
};
