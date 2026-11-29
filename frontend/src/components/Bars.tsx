// The brand's one decorative device: three rising bars, short to tall, round ends.
const RATIOS = [1 / 3, 2 / 3, 1];

/**
 * Bars sized to `height` pixels. `mirror` runs tall to short for the right of the mic.
 * `level` (0 to 1) makes them follow the microphone.
 */
export function Bars({
  height,
  mirror = false,
  level,
  lit = 3,
  className = "bg-kesar",
}: {
  height: number;
  mirror?: boolean;
  level?: number;
  /** How many bars are coloured, for step progress. */
  lit?: number;
  className?: string;
}) {
  const ratios = mirror ? [...RATIOS].reverse() : RATIOS;
  const width = Math.max(4, Math.round(height / 4.2));
  return (
    <span aria-hidden className="flex shrink-0 items-center" style={{ height, gap: Math.max(3, width / 2) }}>
      {ratios.map((ratio, i) => {
        const live = level === undefined ? 1 : 0.55 + Math.min(1, level * 1.3) * (i === 1 ? 0.45 : 0.35);
        return (
          <span
            key={i}
            className={`rounded-full transition-[height] duration-100 motion-reduce:transition-none ${i < lit ? className : "bg-malai-deep"}`}
            style={{ width, height: Math.round(height * Math.min(1, ratio * live)) }}
          />
        );
      })}
    </span>
  );
}
