import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

type SeedProduct = {
  slug: string;
  name: string;
  subtitle: string;
  category: string;
  family: string;
  type: string;
  description: string;
  notesTop: string;
  notesHeart: string;
  notesBase: string;
  duration: string;
  projection: string;
  sizes: { ml: number; label?: string; price: number }[];
  price: number;
  comparePrice?: number;
  isNew?: boolean;
  rating: number;
  reviews: number;
  image: string;
};

const products: SeedProduct[] = [
  // ---------------- MUJER · Dorado holográfico ----------------
  {
    slug: "aurelia",
    name: "AURÉLIA",
    subtitle: "Ambre Étoilé",
    category: "MUJER",
    family: "ORIENTAL",
    type: "PERFUME",
    description:
      "La firma de la casa. Un oriental ambarado que abraza la piel con azahar y jazmín, y deja tras de sí un rastro envolvente de ámbar y vainilla. Elegancia ceremonial en cada gota.",
    notesTop: "Bergamota · Mandarina · Pimienta rosa",
    notesHeart: "Azahar · Jasmín · Iris",
    notesBase: "Ámbar · Sándalo · Vainilla",
    duration: "8-10 horas",
    projection: "Media-alta",
    sizes: [
      { ml: 30, price: 65 },
      { ml: 50, price: 95 },
      { ml: 100, price: 140 },
    ],
    price: 140,
    isNew: true,
    rating: 4.8,
    reviews: 124,
    image: "/products/aurelia.jpg",
  },
  {
    slug: "ambar-royale",
    name: "AMBAR ROYALE",
    subtitle: "Oud Imperial",
    category: "MUJER",
    family: "ORIENTAL",
    type: "ELIXIR",
    description:
      "Un elixir de veludo para noches de gala: azafrán y rosa turca sobre un corazón de oud noble. Intenso, magnético, inolvidable.",
    notesTop: "Azafrán · Rosa turca",
    notesHeart: "Oud · Pachulí",
    notesBase: "Ámbar gris · Cuero suave",
    duration: "10-12 horas",
    projection: "Alta",
    sizes: [
      { ml: 30, price: 80 },
      { ml: 50, price: 120 },
      { ml: 100, price: 180 },
    ],
    price: 180,
    rating: 4.7,
    reviews: 96,
    image: "/products/ambar-royale.jpg",
  },
  {
    slug: "oro-liquido",
    name: "ORO LIQUIDO",
    subtitle: "Miel & Vainilla",
    category: "MUJER",
    family: "GOURMAND",
    type: "PERFUME",
    description:
      "Luz líquida en frasco: miel, flor de tilo y vainilla bourbon. Un gourmand luminoso que convierte cada día en uno soleado.",
    notesTop: "Miel dorada · Naranja",
    notesHeart: "Flor de tilo · Ylang-ylang",
    notesBase: "Vainilla bourbon · Tonka",
    duration: "6-8 horas",
    projection: "Media",
    sizes: [
      { ml: 30, price: 45 },
      { ml: 50, price: 65 },
      { ml: 100, price: 95 },
    ],
    price: 95,
    comparePrice: 120,
    rating: 4.6,
    reviews: 148,
    image: "/products/oro-liquido.jpg",
  },
  {
    slug: "mystique-or",
    name: "MYSTIQUE OR",
    subtitle: "Noche Dorada",
    category: "MUJER",
    family: "ORIENTAL",
    type: "ELIXIR",
    description:
      "Misterio en estado puro: cardamomo chispeante, orquídea nocturna e incienso resinoso. El favorito de quienes entran y no se olvidan.",
    notesTop: "Cardamomo · Bergamota",
    notesHeart: "Orquídea · Incienso",
    notesBase: "Ámbar · Almizcle",
    duration: "8-10 horas",
    projection: "Media-alta",
    sizes: [
      { ml: 30, price: 55 },
      { ml: 50, price: 80 },
      { ml: 100, price: 120 },
    ],
    price: 120,
    isNew: true,
    rating: 4.9,
    reviews: 87,
    image: "/products/mystique-or.jpg",
  },
  {
    slug: "eau-doree",
    name: "EAU DORÉE",
    subtitle: "Jardín de Azahar",
    category: "MUJER",
    family: "FLORAL",
    type: "MIST",
    description:
      "Bruma fresca de azahar y peonía con un fondo de almizcle blanco. Ligera como seda, para renovar el aroma a lo largo del día.",
    notesTop: "Neroli · Limón",
    notesHeart: "Azahar · Peonía",
    notesBase: "Almizcle blanco",
    duration: "4-6 horas",
    projection: "Suave",
    sizes: [
      { ml: 30, price: 40 },
      { ml: 50, price: 60 },
      { ml: 100, price: 110 },
    ],
    price: 110,
    rating: 4.5,
    reviews: 63,
    image: "/products/eau-doree.jpg",
  },
  // ---------------- HOMBRE · Plateado holográfico ----------------
  {
    slug: "silver-999",
    name: "SILVER 999",
    subtitle: "Chrome Edition",
    category: "HOMBRE",
    family: "AMADERADO",
    type: "PERFUME",
    description:
      "Precisión arquitectónica: pomelo y pimienta negra sobre salvia, ciprés y cedro. Un amaderado aromático de precisión refinada.",
    notesTop: "Pomelo · Pimienta negra",
    notesHeart: "Salvia · Ciprés",
    notesBase: "Cedro · Vetiver",
    duration: "8-10 horas",
    projection: "Media-alta",
    sizes: [
      { ml: 30, price: 35 },
      { ml: 50, price: 55 },
      { ml: 100, price: 85 },
    ],
    price: 85,
    isNew: true,
    rating: 4.6,
    reviews: 112,
    image: "/products/silver-999.jpg",
  },
  {
    slug: "noir-acier",
    name: "NOIR ACIER",
    subtitle: "Steel & Smoke",
    category: "HOMBRE",
    family: "CUERO",
    type: "PERFUME",
    description:
      "Cuero ahumado con iris frío y un fondo de tabaco dulce. Fragancia de carácter, para quienes dejan huella al cruzar la puerta.",
    notesTop: "Bergamota ahumada",
    notesHeart: "Cuero · Iris",
    notesBase: "Tabaco · Ámbar",
    duration: "10-12 horas",
    projection: "Alta",
    sizes: [
      { ml: 30, price: 55 },
      { ml: 50, price: 85 },
      { ml: 100, price: 145 },
    ],
    price: 145,
    comparePrice: 180,
    rating: 4.8,
    reviews: 134,
    image: "/products/noir-acier.jpg",
  },
  {
    slug: "carbon-royale",
    name: "CARBON ROYALE",
    subtitle: "Intense Carbon",
    category: "HOMBRE",
    family: "AMADERADO",
    type: "ELIXIR",
    description:
      "Elixir denso de ládan y maderas profundas con un trazo de oud. Templado como el acero, durable como el carbón.",
    notesTop: "Cardamomo · Limón",
    notesHeart: "Ládan · Madera de cedro",
    notesBase: "Oud · Almizcle",
    duration: "10-12 horas",
    projection: "Alta",
    sizes: [
      { ml: 30, price: 45 },
      { ml: 50, price: 70 },
      { ml: 100, price: 110 },
    ],
    price: 110,
    comparePrice: 135,
    rating: 4.7,
    reviews: 78,
    image: "/products/carbon-royale.jpg",
  },
  {
    slug: "bois-noir",
    name: "BOIS NOIR",
    subtitle: "Dark Woods",
    category: "HOMBRE",
    family: "AMADERADO",
    type: "PERFUME",
    description:
      "Bosque al atardecer: enebro y pimienta sobre sándalo cremoso y cacao amargo. Madera noble en su expresión más profunda.",
    notesTop: "Enebro · Pimienta",
    notesHeart: "Sándalo · Cacao",
    notesBase: "Vetiver · Cedro",
    duration: "8-10 horas",
    projection: "Media",
    sizes: [
      { ml: 30, price: 60 },
      { ml: 50, price: 90 },
      { ml: 100, price: 160 },
    ],
    price: 160,
    rating: 4.5,
    reviews: 54,
    image: "/products/bois-noir.jpg",
  },
  {
    slug: "cuir-argent",
    name: "CUIR ARGENT",
    subtitle: "Silver Leather",
    category: "HOMBRE",
    family: "CUERO",
    type: "ELIXIR",
    description:
      "Cuero suave con azafrán y rosa intensa, sostenido por castaña y almizcle. Sofisticación masculina de carácter.",
    notesTop: "Azafrán · Cítricos",
    notesHeart: "Cuero · Rosa oscura",
    notesBase: "Castaña · Almizcle",
    duration: "10-12 horas",
    projection: "Alta",
    sizes: [
      { ml: 30, price: 65 },
      { ml: 50, price: 100 },
      { ml: 100, price: 180 },
    ],
    price: 180,
    rating: 4.8,
    reviews: 69,
    image: "/products/cuir-argent.jpg",
  },
  // ---------------- UNISEX · Acuático & Mineral ----------------
  {
    slug: "iris-diamond",
    name: "IRIS DIAMOND",
    subtitle: "Crystal Aquatic",
    category: "UNISEX",
    family: "ACUATICO",
    type: "PERFUME",
    description:
      "Un cristal líquido: notas marinas e iris pulido sobre un fondo mineral. Contemporáneo, fluido, de una elegancia sin edad ni género.",
    notesTop: "Notas marinas · Limón",
    notesHeart: "Iris · Lirio de agua",
    notesBase: "Mineral · Almizcle",
    duration: "5-7 horas",
    projection: "Suave-media",
    sizes: [
      { ml: 30, price: 45 },
      { ml: 50, price: 75 },
      { ml: 100, price: 130 },
    ],
    price: 130,
    isNew: true,
    rating: 4.5,
    reviews: 91,
    image: "/products/iris-diamond.jpg",
  },
  {
    slug: "ocean-noir",
    name: "OCEAN NOIR",
    subtitle: "Deep Waters",
    category: "UNISEX",
    family: "ACUATICO",
    type: "PERFUME",
    description:
      "La profundidad del océano al anochecer: sal marina y menta sobre algas y madera a la deriva, con ámbar gris al fondo.",
    notesTop: "Sal marina · Menta",
    notesHeart: "Alga · Geranio",
    notesBase: "Ámbar gris · Madera flotante",
    duration: "6-8 horas",
    projection: "Media",
    sizes: [
      { ml: 30, price: 55 },
      { ml: 50, price: 90 },
      { ml: 100, price: 165 },
    ],
    price: 165,
    comparePrice: 199,
    rating: 4.7,
    reviews: 103,
    image: "/products/ocean-noir.jpg",
  },
  {
    slug: "aqua-mystique",
    name: "AQUA MYSTIQUE",
    subtitle: "Lagoon Mist",
    category: "UNISEX",
    family: "ACUATICO",
    type: "MIST",
    description:
      "Bruma de laguna al alba: pepino fresco, bambú y té verde con musgo húmedo. La frescura hecha ritual diario.",
    notesTop: "Pepino · Menta",
    notesHeart: "Bambú · Té verde",
    notesBase: "Almizcle · Musgo",
    duration: "4-6 horas",
    projection: "Suave",
    sizes: [
      { ml: 30, price: 35 },
      { ml: 50, price: 55 },
      { ml: 100, price: 105 },
    ],
    price: 105,
    rating: 4.4,
    reviews: 47,
    image: "/products/aqua-mystique.jpg",
  },
  {
    slug: "deep-blue",
    name: "DEEP BLUE",
    subtitle: "Sapphire Absolute",
    category: "UNISEX",
    family: "MINERAL",
    type: "ELIXIR",
    description:
      "Frescura absoluta: ozono y bergamota sobre pedernal y lavanda. Un elixir mineral de frialdad elegante.",
    notesTop: "Bergamota · Ozono",
    notesHeart: "Pedernal · Lavanda",
    notesBase: "Piedra húmeda · Cedro",
    duration: "8-10 horas",
    projection: "Media-alta",
    sizes: [
      { ml: 30, price: 55 },
      { ml: 50, price: 85 },
      { ml: 100, price: 150 },
    ],
    price: 150,
    rating: 4.6,
    reviews: 58,
    image: "/products/deep-blue.jpg",
  },
  {
    slug: "seabreeze",
    name: "SEABREEZE",
    subtitle: "Citrus Tide",
    category: "UNISEX",
    family: "CITRICO",
    type: "MIST",
    description:
      "Marea cítrica: lima y yuzu con neroli salino, secando hacia madera flotante. Energía costera para climas cálidos.",
    notesTop: "Lima · Yuzu",
    notesHeart: "Sal marina · Neroli",
    notesBase: "Madera flotante · Almizcle",
    duration: "4-6 horas",
    projection: "Suave",
    sizes: [
      { ml: 30, price: 30 },
      { ml: 50, price: 50 },
      { ml: 100, price: 115 },
    ],
    price: 115,
    rating: 4.3,
    reviews: 39,
    image: "/products/seabreeze.jpg",
  },
  // ---------------- KITS · Descuentos & sets ----------------
  {
    slug: "kit-signature",
    name: "KIT SIGNATURE",
    subtitle: "Trío Icónico",
    category: "KIT",
    family: "KIT",
    type: "KIT",
    description:
      "Los tres iconos de la casa en formato 30 ml: AURÉLIA, SILVER 999 e IRIS DIAMOND. Tres universos olfativos, una firma.",
    notesTop: "Bergamota · Pomelo · Notas marinas",
    notesHeart: "Azahar · Salvia · Iris",
    notesBase: "Ámbar · Cedro · Mineral",
    duration: "6-10 horas",
    projection: "Media-alta",
    sizes: [{ ml: 90, label: "3 × 30 ml", price: 310 }],
    price: 310,
    comparePrice: 355,
    rating: 5.0,
    reviews: 210,
    image: "/products/kit-signature.jpg",
  },
  {
    slug: "kit-descubrimiento",
    name: "KIT DESCUBRIMIENTO",
    subtitle: "Set de Miniaturas",
    category: "KIT",
    family: "KIT",
    type: "KIT",
    description:
      "Cuatro miniaturas de 10 ml para encontrar tu firma: oriental, amaderado, mineral y floral. El primer paso hacia tu universo olfativo.",
    notesTop: "Selección cítrica",
    notesHeart: "Selección floral",
    notesBase: "Selección ambarada",
    duration: "4-8 horas",
    projection: "Variable",
    sizes: [{ ml: 40, label: "4 × 10 ml", price: 60 }],
    price: 60,
    isNew: true,
    rating: 4.9,
    reviews: 156,
    image: "/products/kit-descubrimiento.jpg",
  },
];

async function main() {
  console.log("Seeding F&U Perfumes catalog...");
  await db.order.deleteMany();
  await db.product.deleteMany();
  for (const p of products) {
    await db.product.create({
      data: {
        slug: p.slug,
        name: p.name,
        subtitle: p.subtitle,
        category: p.category,
        family: p.family,
        type: p.type,
        description: p.description,
        notesTop: p.notesTop,
        notesHeart: p.notesHeart,
        notesBase: p.notesBase,
        duration: p.duration,
        projection: p.projection,
        sizes: JSON.stringify(p.sizes),
        price: p.price,
        comparePrice: p.comparePrice ?? null,
        isNew: p.isNew ?? false,
        rating: p.rating,
        reviews: p.reviews,
        image: p.image,
      },
    });
  }
  console.log(`Seeded ${products.length} products.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
