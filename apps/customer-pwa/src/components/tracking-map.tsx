export function TrackingMap() {
  return (
    <div className="relative h-full w-full overflow-hidden bg-gradient-to-br from-emerald-50 to-cream-100">
      {/* Grid pattern */}
      <svg
        className="absolute inset-0 h-full w-full opacity-40"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path
              d="M 24 0 L 0 0 0 24"
              fill="none"
              stroke="rgba(10,92,54,0.12)"
              strokeWidth="1"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#grid)" />
      </svg>

      {/* Fake roads */}
      <svg
        viewBox="0 0 400 260"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full"
      >
        <path
          d="M -20 200 Q 100 180 200 190 T 420 170"
          stroke="rgba(15,23,42,0.1)"
          strokeWidth="18"
          fill="none"
        />
        <path
          d="M 100 -20 Q 120 80 160 130 T 240 240"
          stroke="rgba(15,23,42,0.08)"
          strokeWidth="14"
          fill="none"
        />
        <path
          d="M -20 60 Q 120 90 250 70 T 420 90"
          stroke="rgba(15,23,42,0.06)"
          strokeWidth="12"
          fill="none"
        />

        {/* Route line */}
        <path
          d="M 60 210 Q 140 180 200 170 T 340 90"
          stroke="#FF7A00"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray="1 8"
          fill="none"
        />
        <path
          d="M 60 210 Q 140 180 200 170 T 340 90"
          stroke="#FF7A00"
          strokeWidth="4"
          strokeLinecap="round"
          fill="none"
          strokeDasharray="240"
          strokeDashoffset="80"
        />

        {/* Pickup pin */}
        <g transform="translate(60 210)">
          <circle r="9" fill="#FF7A00" stroke="white" strokeWidth="3" />
        </g>
        {/* Dropoff pin */}
        <g transform="translate(340 90)">
          <circle r="11" fill="#0A5C36" stroke="white" strokeWidth="3" />
        </g>
        {/* Runner marker */}
        <g transform="translate(200 170)">
          <circle r="18" fill="rgba(255,122,0,0.2)">
            <animate
              attributeName="r"
              from="18"
              to="26"
              dur="1.4s"
              repeatCount="indefinite"
            />
            <animate
              attributeName="opacity"
              from="0.4"
              to="0"
              dur="1.4s"
              repeatCount="indefinite"
            />
          </circle>
          <circle r="12" fill="white" />
          <circle r="8" fill="#FF7A00" />
        </g>
      </svg>

      {/* Pill labels */}
      <div className="absolute left-3 top-3 rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-bold text-ink shadow-soft backdrop-blur">
        <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-orange-500" /> Mama Ngozi Kitchen
      </div>
      <div className="absolute right-3 top-3 rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-bold text-ink shadow-soft backdrop-blur">
        <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-emerald-600" /> 12 Market Rd
      </div>
    </div>
  );
}
