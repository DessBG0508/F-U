/**
 * Migración al catálogo normalizado — F&U Perfumes.
 *
 * Mueve los 17 productos legacy (sizes JSON) al modelo Sephora-grade:
 * categorías en árbol, variantes con stock, galería de imágenes,
 * pirámide olfativa, colecciones y reseñas semilla.
 * Idempotente: re-ejecutar reemplaza variantes/notas y conserva imágenes.
 *
 *   bunx prisma db push && bun scripts/migrate-catalog.ts
 */
import { db } from "../src/lib/db";
import { buildSku, ensureCategories, ensureFamilyCategory } from "../src/lib/catalog";
import { FAMILY_LABEL } from "../src/lib/types";
import { normalizeText } from "../src/lib/types";

const GENDER_SLUG: Record<string, string> = {
  MUJER: "mujer",
  HOMBRE: "hombre",
  UNISEX: "unisex",
  KIT: "kits",
};

/** Stock determinista por producto+ml (variado, realista). */
function stockFor(name: string, ml: number, idx: number): number {
  const base = (normalizeText(name).length * 7 + ml + idx * 3) % 16;
  return Math.max(1, base);
}

async function main() {
  console.log("· Asegurando categorías…");
  await ensureCategories();

  /* Colecciones editoriales */
  const collectionsData = [
    {
      slug: "novedades-otono-2026",
      name: "Novedades Otoño 2026",
      description:
        "Las piezas más recientes de la selección: orientales ambarados, aceros ahumados y acuáticos luminosos de la temporada.",
      bannerUrl: "/products/hero-aureum.jpg",
    },
    {
      slug: "edicion-limitada",
      name: "Edición Limitada",
      description:
        "Tiradas cortas con las materias primas más exclusivas. Cuando se agotan, no se repiten.",
      bannerUrl: "/products/bottle-100.png",
    },
  ];
  for (const c of collectionsData) {
    await db.collection.upsert({
      where: { slug: c.slug },
      update: { name: c.name, description: c.description },
      create: c,
    });
  }
  const colNovedades = await db.collection.findUnique({
    where: { slug: "novedades-otono-2026" },
  });
  const colEdicion = await db.collection.findUnique({
    where: { slug: "edicion-limitada" },
  });

  /* Usuarios demo para reseñas */
  const demoUsers = await db.user.findMany({
    where: { email: { in: ["prueba@test.com", "carlos@test.mx"] } },
    select: { id: true, name: true, email: true },
  });
  const userByName = new Map(demoUsers.map((u) => [u.email, u]));

  const legacy = await db.product.findMany({ orderBy: { createdAt: "asc" } });
  console.log(`· Migrando ${legacy.length} productos…`);

  let count = 0;
  for (let i = 0; i < legacy.length; i++) {
    const p = legacy[i];
    const topSlug = GENDER_SLUG[p.category] ?? "unisex";
    const familyName = FAMILY_LABEL[p.family] ?? p.family;
    const familySlug = normalizeText(p.family);
    const isKit = p.category === "KIT";
    const categoryId = isKit
      ? (await db.category.findUniqueOrThrow({ where: { slug: topSlug } })).id
      : await ensureFamilyCategory(topSlug, familySlug, familyName);

    const sizes = JSON.parse(p.sizes) as { ml: number; price: number }[];
    const maxMl = Math.max(...sizes.map((s) => s.ml));

    const data = {
      sku: buildSku(p.slug, maxMl),
      name: p.name,
      subtitle: p.subtitle,
      description: p.description,
      categoryId,
      family: p.family,
      format: p.type,
      duration: p.duration,
      projection: p.projection,
      isActive: p.active,
      isFeatured: p.featured,
      isNew: p.isNew,
    };

    const existing = await db.catalogProduct.findUnique({ where: { slug: p.slug } });
    const product = await db.catalogProduct.upsert({
      where: { slug: p.slug },
      update: data,
      create: { ...data, slug: p.slug },
    });

    /* Variantes (reemplazo) */
    await db.productVariant.deleteMany({ where: { productId: product.id } });
    await db.productVariant.createMany({
      data: sizes.map((s) => ({
        productId: product.id,
        sizeMl: s.ml,
        price: s.price,
        oldPrice: null,
        stock:
          p.slug === "aurelia" && s.ml === 100
            ? 3 // demo de alerta de bajo stock
            : stockFor(p.name, s.ml, i),
        sku: buildSku(p.slug, s.ml),
        barcode: `84${String(1000000000 + i * 97 + s.ml).slice(0, 10)}`,
        isDefault: s.ml === maxMl,
      })),
    });

    /* Notas (reemplazo). AURÉLIA: 3 salida · 2 corazón · 2 fondo = 7 notas. */
    await db.productNote.deleteMany({ where: { productId: product.id } });
    const split = (s: string) =>
      s
        .split("·")
        .map((x) => x.trim())
        .filter(Boolean);
    const notes =
      p.slug === "aurelia"
        ? [
            ...split(p.notesTop).map((ingredient, k) => ({ noteType: "salida", ingredient, sortOrder: k })),
            ...["Jasmín", "Iris"].map((ingredient, k) => ({ noteType: "corazon", ingredient, sortOrder: k })),
            ...["Sándalo", "Vainilla"].map((ingredient, k) => ({ noteType: "fondo", ingredient, sortOrder: k })),
          ]
        : [
            ...split(p.notesTop).map((ingredient, k) => ({ noteType: "salida", ingredient, sortOrder: k })),
            ...split(p.notesHeart).map((ingredient, k) => ({ noteType: "corazon", ingredient, sortOrder: k })),
            ...split(p.notesBase).map((ingredient, k) => ({ noteType: "fondo", ingredient, sortOrder: k })),
          ];
    await db.productNote.createMany({
      data: notes.map((n) => ({ ...n, productId: product.id })),
    });

    /* Imágenes: la legacy es la frontal; AURÉLIA recibe galería completa */
    const existingImages = await db.productImage.count({
      where: { productId: product.id },
    });
    if (existingImages === 0) {
      await db.productImage.create({
        data: {
          productId: product.id,
          url: p.image,
          alt: `${p.name} — flacone frontal`,
          sortOrder: 0,
          isPrimary: true,
        },
      });
      if (p.slug === "aurelia") {
        await db.productImage.createMany({
          data: [
            {
              productId: product.id,
              url: "/products/aurelia-back.jpg",
              alt: `${p.name} — reverso del flacone`,
              sortOrder: 1,
              isPrimary: false,
            },
            {
              productId: product.id,
              url: "/products/aurelia-lifestyle.jpg",
              alt: `${p.name} — escena lifestyle con azahar y bergamota`,
              sortOrder: 2,
              isPrimary: false,
            },
          ],
        });
      }
    }

    /* Colecciones */
    await db.collectionProduct.deleteMany({
      where: { productId: product.id, collectionId: { in: [colNovedades!.id, colEdicion!.id] } },
    });
    if (p.isNew && colNovedades) {
      await db.collectionProduct.create({
        data: { collectionId: colNovedades.id, productId: product.id },
      });
    }
    if (p.featured && colEdicion) {
      await db.collectionProduct.create({
        data: { collectionId: colEdicion.id, productId: product.id },
      });
    }

    /* Reseñas semilla (solo la primera migración) */
    const reviewCount = await db.productReview.count({
      where: { productId: product.id },
    });
    if (reviewCount === 0) {
      const ana = userByName.get("prueba@test.com");
      const carlos = userByName.get("carlos@test.mx");
      const seedReviews = [
        ana && {
          userId: ana.id,
          authorName: ana.name || "Ana P.",
          rating: 5,
          title: "Una joya de la selección",
          body: `Llevo ${p.name} desde el primer lote y sigue siendo mi firma. La proyección es preciosa y la entrega personal fue impecable.`,
          isVerified: true,
        },
        carlos && {
          userId: carlos.id,
          authorName: carlos.name || "Carlos M.",
          rating: 4,
          title: "Muy recomendable",
          body: "Se nota la elaboración a mano. El 50 ml me duró casi cuatro meses usándolo a diario.",
          isVerified: true,
        },
        {
          userId: null,
          authorName: "Lucía G.",
          rating: 5,
          title: "Regalo perfecto",
          body: "Lo regalé por aniversario y fue un acierto total. El empaque y los detalles cuentan.",
          isVerified: false,
        },
      ].filter(Boolean) as {
        userId: string | null;
        authorName: string;
        rating: number;
        title: string;
        body: string;
        isVerified: boolean;
      }[];
      await db.productReview.createMany({
        data: seedReviews.map((r) => ({ ...r, productId: product.id })),
      });
    }

    count++;
    console.log(`  ✓ ${p.name} → ${isKit ? topSlug : `${topSlug}/${familySlug}`} · ${sizes.length} variantes · ${notes.length} notas`);
  }

  const totals = {
    categorias: await db.category.count(),
    productos: await db.catalogProduct.count(),
    variantes: await db.productVariant.count(),
    imagenes: await db.productImage.count(),
    notas: await db.productNote.count(),
    resenas: await db.productReview.count(),
    colecciones: await db.collection.count(),
  };
  console.log("· Migración completada:", totals, `(${count} productos procesados)`);
  await db.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
