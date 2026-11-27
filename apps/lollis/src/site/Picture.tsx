import type { MediaRef } from "@einsdrei/cms";

interface Props {
  image: MediaRef;
  /** Wie breit das Bild im Layout ist, z. B. "(min-width: 1280px) 25vw, 50vw". */
  sizes: string;
  className?: string;
  /** Sofort laden (Stimmungsbild oben auf der Seite). */
  priority?: boolean;
  /** Leerer Alternativtext, wenn das Bild nur schmückt und der Text daneben alles sagt. */
  decorative?: boolean;
}

/** Bild aus der Mediathek: AVIF und WebP in passenden Grössen, Ausschnitt nach Fokuspunkt. */
export function Picture({ image, sizes, className, priority = false, decorative = false }: Props) {
  const srcSet = (format: "avif" | "webp") =>
    image.sources
      .filter((source) => source.format === format)
      .map((source) => `${source.url} ${String(source.width)}w`)
      .join(", ");
  const fallback = image.sources.filter((source) => source.format === "webp").find((source) => source.width >= 960) ?? image.sources.at(-1);
  return (
    <picture>
      <source type="image/avif" srcSet={srcSet("avif")} sizes={sizes} />
      <source type="image/webp" srcSet={srcSet("webp")} sizes={sizes} />
      <img
        className={className}
        src={fallback?.url ?? image.url}
        alt={decorative ? "" : image.alt}
        width={image.width}
        height={image.height}
        loading={priority ? "eager" : "lazy"}
        decoding={priority ? "sync" : "async"}
        fetchPriority={priority ? "high" : "auto"}
        style={{ objectPosition: `${String(Math.round(image.focalPoint.x * 100))}% ${String(Math.round(image.focalPoint.y * 100))}%` }}
      />
    </picture>
  );
}
