// Shared translucent face wash bottle artwork used by both the Splash Screen and Hero.

export interface BottleSvgProps {
  idPrefix: 'hero' | 'splash';
  mode?: 'hero' | 'splash';
  className?: string;
  svgAttr?: 'hero' | 'splash';
}

export default function BottleSvg({
  idPrefix,
  mode = 'hero',
  className = 'h-auto w-full drop-shadow-none',
}: BottleSvgProps) {
  const glassGradId = `${idPrefix}-bottle-glass`;
  const liquidGradId = `${idPrefix}-liquid-fill`;
  const pumpGradId = `${idPrefix}-pump-glass`;
  const bodyClipId = `${idPrefix}-body-clip`;

  const isSplash = mode === 'splash';

  return (
    <svg
      role={isSplash ? 'progressbar' : 'img'}
      aria-label={isSplash ? 'Loading progress' : 'MIVESSORA face wash bottle'}
      aria-valuemin={isSplash ? 0 : undefined}
      aria-valuemax={isSplash ? 100 : undefined}
      aria-valuenow={isSplash ? 0 : undefined}
      data-hero-bottle={isSplash ? undefined : ''}
      data-splash-bottle-svg={isSplash ? '' : undefined}
      viewBox="0 0 260 520"
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id={glassGradId} x1="48" y1="138" x2="212" y2="472" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--surface)" stopOpacity="0.72" />
          <stop offset="38%" stopColor="var(--ice-blue)" stopOpacity="0.64" />
          <stop offset="100%" stopColor="var(--glacier-blue)" stopOpacity="0.58" />
        </linearGradient>
        <linearGradient id={liquidGradId} x1="56" y1="224" x2="204" y2="466" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--accent-soft)" stopOpacity="0.76" />
          <stop offset="55%" stopColor="var(--glacier-blue)" stopOpacity="0.74" />
          <stop offset="100%" stopColor="var(--ice-blue)" stopOpacity="0.82" />
        </linearGradient>
        <linearGradient id={pumpGradId} x1="100" y1="20" x2="164" y2="128" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--surface)" stopOpacity="0.82" />
          <stop offset="100%" stopColor="var(--ice-blue)" stopOpacity="0.62" />
        </linearGradient>
        <clipPath id={bodyClipId}>
          <rect x="48" y="138" width="164" height="332" rx="34" />
        </clipPath>
      </defs>

      <g aria-hidden="true">
        {/* Soft contact shadow */}
        <ellipse cx="130" cy="488" rx="72" ry="13" fill="var(--primary)" fillOpacity="0.12" />

        {/* Pump dispenser head + nozzle + collar */}
        <path
          d="M114 48 H172 C178 48 182 52 182 58 C182 63 178 66 172 66 H144 V88 H114 Z"
          fill={`url(#${pumpGradId})`}
          stroke="var(--surface)"
          strokeWidth="1.5"
        />
        <rect
          x="104"
          y="88"
          width="52"
          height="28"
          rx="7"
          fill={`url(#${pumpGradId})`}
          stroke="var(--silver)"
          strokeWidth="1.4"
        />
        <rect
          x="92"
          y="114"
          width="76"
          height="24"
          rx="6"
          fill="var(--ice-blue)"
          fillOpacity="0.78"
          stroke="var(--surface)"
          strokeWidth="1.5"
        />

        {/* Main glass cylinder */}
        <rect
          x="48"
          y="138"
          width="164"
          height="332"
          rx="34"
          fill={`url(#${glassGradId})`}
          stroke="var(--surface)"
          strokeWidth="2"
        />

        {/* Internal dip tube visible through translucent upper bottle */}
        <path
          d="M130 138 V438 Q130 452 142 456"
          stroke="var(--surface)"
          strokeOpacity="0.82"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <path
          d="M130 138 V438 Q130 452 142 456"
          stroke="var(--silver)"
          strokeOpacity="0.65"
          strokeWidth="1.2"
          strokeLinecap="round"
        />

        {/* Liquid cleanser inside bottle: exact resting level L at 100% */}
        <g clipPath={`url(#${bodyClipId})`}>
          {isSplash ? (
            <g className="mvs-splash-liquid-lift">
              <path
                d="M44 232 Q94 224 130 232 T216 230 V474 H44 Z"
                fill={`url(#${liquidGradId})`}
              />
              <path
                d="M52 232 Q98 225 130 232 T208 230"
                stroke="var(--surface)"
                strokeOpacity="0.78"
                strokeWidth="1.6"
              />
              <g className="mvs-splash-waves">
                <path
                  className="mvs-splash-wave-a"
                  d="M0 232 Q65 219 130 232 T260 232 T390 232 T520 232 V262 H0 Z"
                  fill={`url(#${liquidGradId})`}
                  fillOpacity="0.6"
                />
                <path
                  className="mvs-splash-wave-b"
                  d="M0 232 Q65 242 130 232 T260 232 T390 232 T520 232 V262 H0 Z"
                  fill={`url(#${liquidGradId})`}
                  fillOpacity="0.42"
                />
              </g>
            </g>
          ) : (
            <>
              <path
                d="M44 232 Q94 224 130 232 T216 230 V474 H44 Z"
                fill={`url(#${liquidGradId})`}
              />
              <path
                d="M52 232 Q98 225 130 232 T208 230"
                stroke="var(--surface)"
                strokeOpacity="0.78"
                strokeWidth="1.6"
              />
            </>
          )}
        </g>

        {/* Subtle glass edge highlight & inner depth */}
        <rect
          x="56"
          y="148"
          width="10"
          height="306"
          rx="5"
          fill="var(--surface)"
          fillOpacity="0.46"
        />
        <rect
          x="196"
          y="152"
          width="8"
          height="298"
          rx="4"
          fill="var(--heading)"
          fillOpacity="0.06"
        />

        {/* Laboratory measurement ticks along right wall */}
        <g stroke="var(--silver)" strokeOpacity="0.85" strokeWidth="1.4" strokeLinecap="round">
          <line x1="184" y1="210" x2="196" y2="210" />
          <line x1="188" y1="238" x2="196" y2="238" />
          <line x1="182" y1="266" x2="196" y2="266" />
          <line x1="188" y1="294" x2="196" y2="294" />
          <line x1="182" y1="322" x2="196" y2="322" />
          <line x1="188" y1="350" x2="196" y2="350" />
          <line x1="184" y1="378" x2="196" y2="378" />
        </g>

        {/* Frosted glass bottle label */}
        <rect
          x="70"
          y="258"
          width="120"
          height="122"
          rx="14"
          fill="var(--surface)"
          fillOpacity="0.62"
          stroke="var(--border)"
          strokeWidth="1.2"
        />
        <text
          x="130"
          y="311"
          textAnchor="middle"
          fontSize="14.5"
          fontWeight="700"
          letterSpacing="3.4"
          style={{ fontFamily: 'var(--font-manrope), system-ui, sans-serif' }}
          fill="var(--heading)"
        >
          MIVESSORA
        </text>
        <line x1="94" y1="324" x2="166" y2="324" stroke="var(--silver)" strokeWidth="1.2" />
        <text
          x="130"
          y="343"
          textAnchor="middle"
          fontSize="11.5"
          fontWeight="500"
          letterSpacing="1.6"
          style={{ fontFamily: 'var(--font-manrope), system-ui, sans-serif' }}
          fill="var(--text)"
        >
          Face Wash
        </text>

        {isSplash ? (
          <text
            data-splash-pct-text=""
            x="130"
            y="366"
            textAnchor="middle"
            fontSize="13.5"
            fontWeight="700"
            className="mvs-splash-pct-text"
            style={{
              fontVariantNumeric: 'tabular-nums',
              fontFamily: 'system-ui, -apple-system, sans-serif',
            }}
            fill="var(--heading)"
          >
            0%
          </text>
        ) : null}
      </g>
    </svg>
  );
}
