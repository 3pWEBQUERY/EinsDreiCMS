"use client";

import { usePathname } from "next/navigation";

/** Navigation mit Markierung der aktuellen Seite. */
export function NavList({ items }: { items: { id: string; label: string | null; href: string | null }[] }) {
  const path = usePathname();
  return (
    <ul className="l-nav__list">
      {items.map((item) => {
        const href = item.href ?? "/";
        // Startseite (auch /fr) nur genau dort markieren, nicht auf allen Unterseiten.
        const home = href === "/" || /^\/[a-z]{2}$/.test(href);
        const current = href === path || (!home && path.startsWith(`${href}/`));
        return (
          <li key={item.id}>
            <a className="l-nav__link" href={href} aria-current={current ? "page" : undefined}>
              {item.label}
            </a>
          </li>
        );
      })}
    </ul>
  );
}
