"use client";

import { motion } from "framer-motion";

/* Deterministic particle positions — identical on server & client (no hydration drift) */
const PARTICLES = [
  { x: 8, y: 22, s: 5, d: 7, delay: 0.2, o: 0.7 },
  { x: 18, y: 68, s: 3, d: 9, delay: 1.1, o: 0.5 },
  { x: 27, y: 12, s: 4, d: 8, delay: 0.6, o: 0.6 },
  { x: 36, y: 45, s: 2, d: 10, delay: 1.8, o: 0.4 },
  { x: 44, y: 82, s: 5, d: 7.5, delay: 0.4, o: 0.6 },
  { x: 52, y: 30, s: 3, d: 9.5, delay: 2.2, o: 0.5 },
  { x: 61, y: 74, s: 4, d: 8.5, delay: 1.4, o: 0.7 },
  { x: 69, y: 18, s: 2, d: 10.5, delay: 0.9, o: 0.4 },
  { x: 77, y: 58, s: 5, d: 7.2, delay: 2.6, o: 0.6 },
  { x: 85, y: 36, s: 3, d: 9.2, delay: 1.7, o: 0.5 },
  { x: 92, y: 66, s: 4, d: 8.8, delay: 0.3, o: 0.55 },
  { x: 96, y: 14, s: 2, d: 10.2, delay: 2.0, o: 0.45 },
  { x: 12, y: 88, s: 3, d: 9.8, delay: 1.3, o: 0.5 },
  { x: 50, y: 8, s: 2, d: 8.2, delay: 2.4, o: 0.4 },
];

export function GoldSparkles({
  className = "",
  color = "#d4af37",
  count,
}: {
  className?: string;
  color?: string;
  count?: number;
}) {
  const list = count ? PARTICLES.slice(0, count) : PARTICLES;
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
    >
      {list.map((p, i) => (
        <motion.span
          key={i}
          className="absolute rounded-full"
          style={{
            left: `${p.x}%`,
            top: `${p.y}%`,
            width: p.s,
            height: p.s,
            background: color,
            boxShadow: `0 0 ${p.s * 3}px ${color}`,
            opacity: p.o,
          }}
          animate={{ y: [0, -22, 0], opacity: [p.o * 0.4, p.o, p.o * 0.4], scale: [1, 1.35, 1] }}
          transition={{
            duration: p.d,
            repeat: Infinity,
            ease: "easeInOut",
            delay: p.delay,
          }}
        />
      ))}
    </div>
  );
}
