type BrandProps = {
  logoSrc?: string;
  logoAlt?: string;
};

export default function Brand({
  logoSrc = "/logo-cbjlaje.png",
  logoAlt = "Logo CBJLAJE",
}: BrandProps) {
  return (
    <>
      <div className="brand" aria-label="Casa da Laje">
        <span className="brand-mark">
          <img
            className="brand-logo"
            src={logoSrc}
            alt={logoAlt}
          />
        </span>

        <span className="brand-wordmark">
          <span className="brand-name">CASA DA LAJE</span>
          <span className="brand-caption">CONSÓRCIOS</span>
        </span>
      </div>

      <style>{`
        .brand {
          display: inline-flex;
          align-items: center;
          gap: 10px;
          max-width: 100%;
        }

        .brand-mark {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex: 0 0 auto;
        }

        .brand-logo {
          display: block;
          width: clamp(34px, 8vw, 48px);
          height: auto;
          max-height: 48px;
          object-fit: contain;
        }

        .brand-wordmark {
          display: flex;
          flex-direction: column;
          min-width: 0;
          line-height: 1.05;
        }

        .brand-name {
          font-size: clamp(13px, 3.2vw, 19px);
          font-weight: 800;
          letter-spacing: 0.035em;
          white-space: nowrap;
        }

        .brand-caption {
          margin-top: 4px;
          font-size: clamp(9px, 2.2vw, 11px);
          font-weight: 700;
          letter-spacing: 0.18em;
          white-space: nowrap;
        }

        @media (max-width: 480px) {
          .brand {
            gap: 7px;
          }

          .brand-logo {
            width: 34px;
            max-height: 34px;
          }

          .brand-name {
            font-size: 13px;
          }

          .brand-caption {
            margin-top: 3px;
            font-size: 9px;
          }
        }
      `}</style>
    </>
  );
}
