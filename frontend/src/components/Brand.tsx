
type BrandProps = {
  logoSrc?: string;
  logoAlt?: string;
};

export default function Brand({
  logoSrc = "/logo-cbjlaje.png",
  logoAlt = "Logo CBJLAJE",
}: BrandProps) {
  return (
    <div className="brand" aria-label="CBJLAJE">
      <span className="brand-mark">
        <img
          className="brand-logo"
          src={logoSrc}
          alt={logoAlt}
        />
      </span>

      <span className="brand-wordmark">
        <span className="brand-name">
          CBJLAJE<span className="brand-light">+</span>
        </span>
        <span className="brand-caption">
          CONSÓRCIOS
        </span>
      </span>
    </div>
  );
}
