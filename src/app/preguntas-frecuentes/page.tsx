import { permanentRedirect } from "next/navigation";

/**
 * /preguntas-frecuentes → /legal/preguntas-frecuentes (308 permanente).
 *
 * La FAQ vive en un único URL canónico (la página legal con FAQPage
 * JSON-LD); esta ruta permite enlazarla "corta" y Google la consolida
 * sin contenido duplicado. Rich Results: valida sobre el destino.
 */
export default function FaqRedirect() {
  permanentRedirect("/legal/preguntas-frecuentes");
}
