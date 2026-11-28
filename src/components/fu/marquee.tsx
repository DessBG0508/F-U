"use client";

import { useSettings } from "./settings-provider";

export function Marquee() {
  const s = useSettings();
  const items = s.marquee.length > 0 ? s.marquee : ["F&U Perfumes"];
  const row = [...items, ...items];
  return (
    <div
      aria-hidden="true"
      className="relative overflow-hidden border-y border-gold-bright/25 bg-ink py-3.5"
    >
      <div className="animate-marquee flex w-max items-center">
        {row.map((item, i) => (
          <span key={i} className="flex items-center">
            <span className="whitespace-nowrap px-6 font-serif text-[15px] italic tracking-wide text-gold-soft/90">
              {item}
            </span>
            <span className="text-[11px] text-gold-bright/80">✦</span>
          </span>
        ))}
      </div>
    </div>
  );
}
