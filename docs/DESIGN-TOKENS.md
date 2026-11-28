# F&U Perfumes — Design Tokens (A4/A5)

Fuente única de verdad: `src/app/globals.css` → bloque `@theme inline`.
Consumo directo como utilidades Tailwind (ej. `rounded-card`, `shadow-md`)
o `var(--token)` en CSS arbitrario (`shadow-[var(--shadow-gold)]`).

## 1. Color — paleta

| Token | Valor | Uso |
|---|---|---|
| `pearl` | `#fbf6f2` | Fondo principal (canvas) |
| `pearl-deep` | `#f3eae2` | Fondos secundarios, gradientes |
| `ink` | `#2a1f26` | Texto, CTAs sólidos |
| `gold` / `gold-bright` / `gold-deep` / `gold-soft` | `#b89968` `#d4af37` `#8b6f47` `#f4dcc0` | Marca, acentos, CTA dorado |
| `gold-line` | `#d9c3a3` | Bordes dorados de badges (migración A4 desde hex inline) |
| `gold-tint` | `#f3e8d8` | Fondos dorados apagados del panel admin |
| `success` / `success-soft` / `success-line` | `#4f7247` `#e9f0e6` `#bdd3b6` | Estados de validación/pago OK (admin) |
| `silver` / `silver-mid` / `silver-deep` / `silver-soft` | `#b0b0b0` `#8b8b8b` `#5e5e5e` `#f0f0f0` | Universo hombre (acc. gris) |
| `ocean` / `ocean-bright` / `ocean-holo` / `ocean-soft` | `#1e3a8a` `#2563eb` `#06b6d4` `#67e8f9` | Universo unisex (holo azul) |
| `blush` | `#e8c5c0` | Detalles románticos puntuales |

Semánticos shadcn (light/dark): `background` `foreground` `card` `muted`
`muted-foreground` `accent` `destructive` `border` `ring`… definidos en
`:root` y `.dark` — **no** hardcodear hex fuera de este bloque.

Contraste AA verificado: `ink` sobre `pearl` ≈ 13.2:1; `gold-deep` sobre
blanco ≈ 5.0:1 (texto pequeño OK); `gold` puro solo para grande/bordes.

## 2. Tipografía

| Token | Valor | Uso |
|---|---|---|
| `font-sans` | Inter (`--font-inter`) | UI general |
| `font-serif` | Cormorant (`--font-cormorant`) | Títulos, "momentos marca" |
| Escala | text-[9px] kicker → text-[13px] cuerpo → serif 4xl/5xl hero | Ver componentes |

## 3. Radios

| Token | Valor | Uso |
|---|---|---|
| `--radius-pill` | 999px | Botones, chips, inputs redondos |
| `--radius-card` | 1.25rem | Cards, tiles de producto |
| `--radius-sheet` | 2rem | Drawers, modales, secciones grandes |
| `--radius-media` | 1.75rem | Imágenes hero/destacadas |

## 4. Sombras

| Token | Valor | Uso |
|---|---|---|
| `--shadow-sm` | `0 6px 18px -10px rgba(ink, .18)` | hover sutil, chips |
| `--shadow-md` | `0 20px 50px -30px rgba(ink, .35)` | cards flotantes |
| `--shadow-lg` | `0 40px 70px -28px rgba(ink, .40)` | media hero |
| `--shadow-gold` | `0 16px 36px -14px rgba(gold, .70)` | CTA dorado |

## 5. Transiciones

| Token | Valor | Uso |
|---|---|---|
| `--duration-fast` | 150ms | micro (chips, iconos) |
| `--duration-ui` | 200ms | hover/focus estándar |
| `--duration-slow` | 300ms | narrativa (reveal, drawers) |
| `--ease-brand` | `cubic-bezier(0.22, 1, 0.36, 1)` | easing marca |

Escala de espaciado: la de Tailwind (4px base). Sección vertical:
`--space-section-y` 4rem (móvil) / `--space-section-y-lg` 6rem (desktop).
Gutters: `--space-gutter` 1.5rem / `--space-gutter-lg` 2rem.

## 6. Componentes base (A5)

Librería shadcn/ui New York en `src/components/ui/` (Button con variantes
primary/secondary/ghost/destructive + sm/md/lg, Card, Input, Select,
Dialog/Drawer, Badge, Avatar…). Estados hover/focus/active/disabled:
- focus: clase `.focusable` (anillo dorado 2px, `globals.css`).
- hover: `hover:scale-[1.02]` en CTAs; borde gold en cards/inputs.
- active: `active:scale-[0.98]`.
- disabled: `disabled:opacity-50/60` + `cursor-not-allowed` global (A8).

Reglas de consistencia:
1. Botones SIEMPRE `Button` (ui/button) o el patrón pill del sistema
   (`h-11 rounded-full` + focusable) — nunca `<button>` pelado con estilos nuevos.
2. Cards: `rounded-[2rem] border border-ink/8 bg-white/85` + `shadow-md`.
3. Inputs: pill, `border-ink/15`, icono interior con `pl-10`.
4. Iconos decorativos: `aria-hidden`; iconos-botón: `aria-label` (A6).
5. Dark mode: tokens shadcn en `.dark` definidos — los componentes solo
   consumen variables, nunca hex.

## 7. Reglas de migración

Nuevo código usa tokens; refactor progresivo sustituye hardcoded por
token cuando se toque ese archivo (no hay freeze del roadmap).
