interface TetrisArenaLogoProps {
  height?: number;
  className?: string;
}

export function TetrisArenaLogo({
  height = 26,
  className = '',
}: TetrisArenaLogoProps) {
  return (
    <svg
      height={height}
      viewBox="0 0 392 68"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label="TetrisArena"
    >
      <defs>
        <filter id="ta-cyan-glow" x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="2.4" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Glowing Cyan 4-Cell T-Tetromino */}
      <g filter="url(#ta-cyan-glow)">
        <path
          d="M 4 11 H 73 V 34 H 50 V 57 H 27 V 34 H 4 Z"
          fill="#060910"
          stroke="#7AF8FF"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        {/* Subtle inner square dividers */}
        <line x1="27" y1="12" x2="27" y2="34" stroke="#00F0FF" strokeOpacity="0.55" strokeWidth="1.4" />
        <line x1="50" y1="12" x2="50" y2="34" stroke="#00F0FF" strokeOpacity="0.55" strokeWidth="1.4" />
        <line x1="27" y1="34" x2="50" y2="34" stroke="#00F0FF" strokeOpacity="0.55" strokeWidth="1.4" />
      </g>

      {/* Crisp Angular "etrisArena" Wordmark */}
      <g fill="#FFFFFF" fillRule="evenodd">
        {/* e */}
        <path d="M 80 37 L 86 31 L 109 31 L 109 36 L 96 49 L 108 49 L 103 56 L 86 56 L 80 50 Z M 87.5 37.5 L 99.5 37.5 L 87.5 47 Z" />

        {/* t */}
        <path d="M 116 15 L 123.5 21.5 L 123.5 31 L 135.5 31 L 131 37.5 L 123.5 37.5 L 123.5 49 L 136 49 L 131.5 56 L 122 56 L 116 50 Z" />

        {/* r */}
        <path d="M 142 31 L 165 31 L 159 38 L 153.5 38 L 149.5 42 L 149.5 56 L 142 56 Z" />

        {/* i (45-degree slashed dot + stem) */}
        <path d="M 170 24 L 177.5 16.5 L 177.5 22.5 L 170 30 Z" />
        <path d="M 170 37.5 L 177.5 30 L 177.5 56 L 170 56 Z" />

        {/* s */}
        <path d="M 190.5 31 L 212 31 L 207 36.5 L 193 36.5 L 193 40.5 L 206.5 40.5 L 212 46 L 212 50.5 L 206.5 56 L 185 56 L 190 50.5 L 204 50.5 L 204 46.5 L 190.5 46.5 L 185 41 L 185 36.5 Z" />

        {/* A */}
        <path d="M 218 56 L 244 15 L 257 15 L 257 56 L 248.5 56 L 248.5 46 L 233.3 46 L 227 56 Z M 237.1 40 L 248.5 40 L 248.5 22 Z" />

        {/* r */}
        <path d="M 265 31 L 288 31 L 282 38 L 276.5 38 L 272.5 42 L 272.5 56 L 265 56 Z" />

        {/* e */}
        <path d="M 291 37 L 297 31 L 320 31 L 320 36 L 307 49 L 319 49 L 314 56 L 297 56 L 291 50 Z M 298.5 37.5 L 310.5 37.5 L 298.5 47 Z" />

        {/* n */}
        <path d="M 326 31 L 347.5 31 L 353 36.5 L 353 56 L 345.5 56 L 345.5 40 L 343 37.5 L 337 37.5 L 333.5 41 L 333.5 56 L 326 56 Z" />

        {/* a */}
        <path d="M 364.5 31 L 382.5 31 L 388 36.5 L 388 56 L 365.5 56 L 360 50.5 L 360 45.5 L 365.5 40.5 L 380.5 40.5 L 380.5 36.5 L 360.5 36.5 Z M 367.5 46 L 380.5 46 L 380.5 50.5 L 367.5 50.5 Z" />
      </g>
    </svg>
  );
}