import DOMPurify from "isomorphic-dompurify";
import type { Config as DOMPurifyConfig } from "dompurify";

/**
 * Saneado de HTML editable (CMS / rich_text) — AUDITORÍA B14.
 *
 * Isomórfico (DOM real en el navegador, jsdom en el servidor) vía
 * DOMPurify con una ALLOWLIST estricta del esquema de TipTap: sin
 * scripts, estilos, iframes, objetos, formularios ni atributos de
 * evento. Se aplica EN DOBLE SENTIDO:
 *  · al renderizar en el storefront (src/components/fu/rich-text.tsx)
 *  · al guardar desde el panel (src/lib/data.ts → saveSettings)
 *
 * Antes era un sanitizador regex propio, evadible con anidamiento
 * `<scr<script>ipt>` o separadores `/` en los handlers.
 */
const RICH_TEXT_CONFIG: DOMPurifyConfig = {
  ALLOWED_TAGS: [
    "p", "br", "strong", "em", "b", "i", "u", "s", "mark", "sub", "sup",
    "h1", "h2", "h3", "h4", "blockquote", "ul", "ol", "li",
    "a", "span", "div", "hr", "code", "pre", "small",
  ],
  ALLOWED_ATTR: ["href", "target", "rel", "title", "class", "data-type"],
  ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
  FORBID_ATTR: ["style", "onerror", "onload", "onclick"],
  FORBID_TAGS: [
    "script", "style", "iframe", "object", "embed", "form", "input",
    "button", "base", "meta", "link", "svg", "math", "video", "audio", "source",
  ],
};

export function sanitizeRichText(html: string): string {
  if (!html) return "";
  const clean = DOMPurify.sanitize(html, {
    ...RICH_TEXT_CONFIG,
    RETURN_TRUSTED_TYPE: false,
  });
  // Refuerzo defensivo: enlaces externos sin rel de seguridad se cierran.
  return String(clean).replace(
    /<a\s+((?:(?!rel=)[^>])*?)href=(["'])(https?:\/\/[^"']+)\2((?:(?!rel=)[^>])*?)>/gi,
    (_m, pre: string, _q: string, url: string, post: string) =>
      `<a ${pre}href="${url}"${post} target="_blank" rel="noopener noreferrer nofollow">`
  );
}
