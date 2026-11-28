"use client";

import {
  Candy,
  Citrus,
  Cloud,
  Droplets,
  Flame,
  Flower2,
  Gem,
  Gift,
  Layers,
  Package,
  SprayCan,
  TreePine,
  Waves,
  type LucideIcon,
} from "lucide-react";

export const FAMILY_ICON: Record<string, LucideIcon> = {
  CITRICO: Citrus,
  FLORAL: Flower2,
  ORIENTAL: Flame,
  AMADERADO: TreePine,
  ACUATICO: Waves,
  GOURMAND: Candy,
  CUERO: Layers,
  MINERAL: Gem,
  KIT: Package,
};

export const TYPE_ICON: Record<string, LucideIcon> = {
  PERFUME: SprayCan,
  ELIXIR: Droplets,
  MIST: Cloud,
  KIT: Gift,
};
