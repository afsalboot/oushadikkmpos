/*
 * Oushadhi brand mark: the emblem + wordmark, traced from the official artwork
 * into vector (public/brand/*.svg) so it stays sharp at any size. It is drawn
 * as a CSS mask, so it takes the current text colour: green on light
 * surfaces, cream on the dark sidebar.
 */
export default function OushadhiLogo({
  compact = false,
  showPos = false,
  tone = "brand",
  className = "",
}) {
  const label = showPos ? "Oushadhi POS" : "Oushadhi";

  return (
    <span
      className={`oushadhi-logo oushadhi-logo--${tone}${compact ? " oushadhi-logo--compact" : ""}${className ? ` ${className}` : ""}`}
      role="img"
      aria-label={label}
    >
      <span className={`oushadhi-logo__mark${compact ? " is-emblem" : ""}`} aria-hidden="true" />
      {showPos && !compact ? (
        <span className="oushadhi-logo__pos" aria-hidden="true">POS</span>
      ) : null}
    </span>
  );
}
