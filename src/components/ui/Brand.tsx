interface BrandProps {
  href: string;
  ariaLabel?: string;
}

/**
 * EpixTools mark: three tapered signal bars inside a deep-pine glass tile,
 * with the bottom bar in the brand's warm accent. Static-render friendly.
 */
export default function Brand({ href, ariaLabel = 'EpixTools — home' }: BrandProps) {
  return (
    <a className="brand" href={href} aria-label={ariaLabel}>
      <svg
        className="brand-mark"
        viewBox="0 0 36 36"
        width="34"
        height="34"
        aria-hidden="true"
      >
        <rect x="1" y="1" width="34" height="34" rx="11" fill="#112d26" />
        <rect
          x="1.5"
          y="1.5"
          width="33"
          height="33"
          rx="10.5"
          fill="none"
          stroke="rgba(255,255,255,.24)"
        />
        <rect x="9" y="9.4" width="18" height="4.2" rx="2.1" fill="#f6faf5" />
        <rect x="9" y="15.85" width="13" height="4.2" rx="2.1" fill="#f6faf5" opacity=".8" />
        <rect x="9" y="22.3" width="18" height="4.2" rx="2.1" fill="#ff8b61" />
      </svg>
      <span className="brand-word" aria-hidden="true">
        Epix<span className="brand-tools">Tools</span>
      </span>
    </a>
  );
}
