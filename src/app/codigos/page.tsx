import { redirect } from "next/navigation";

/** Los códigos de falla ahora están en el Escáner, en su propia pestaña. */
export default async function Pagina({ searchParams }: { searchParams: Promise<{ [clave: string]: string | string[] | undefined }> }) {
  const { c } = await searchParams;
  const codigo = typeof c === "string" ? c : "";
  redirect(`/escaner?ver=codigos${codigo ? `&c=${encodeURIComponent(codigo)}` : ""}`);
}
