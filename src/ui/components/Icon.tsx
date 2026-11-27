import { ICONS, type IconName } from '../icons.generated.ts';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** A game-icons.net glyph (CC BY 3.0). Inherits color via currentColor. */
export function Icon({
  name,
  size = 20,
  title,
  className,
}: {
  name: IconName;
  size?: number;
  title?: string;
  className?: string;
}) {
  const icon = ICONS[name];
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox={icon.viewBox}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: trusted, generated from a vetted icon set
      dangerouslySetInnerHTML={{
        __html: (title ? `<title>${escapeHtml(title)}</title>` : '') + icon.body,
      }}
    />
  );
}

/** The same glyph as an SVG <g> for use inside a larger SVG scene. */
export function SceneIcon({
  name,
  x,
  y,
  size,
  className,
}: {
  name: IconName;
  x: number;
  y: number;
  size: number;
  className?: string;
}) {
  const icon = ICONS[name];
  const [, , w] = icon.viewBox.split(' ').map(Number);
  const s = size / (w || 512);
  return (
    <g
      className={className}
      transform={`translate(${x - size / 2} ${y - size / 2}) scale(${s})`}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: trusted, generated from a vetted icon set
      dangerouslySetInnerHTML={{ __html: icon.body }}
    />
  );
}
