/**
 * The tracking illustration behind the live order card.
 *
 * It is a drawing, not a map: there is no map provider wired into the customer
 * app and `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is still empty. The two pins and
 * the route are decoration, but the two LABELS are not — they used to be
 * hard-coded to "Mama Ngozi Kitchen" and "12 Market Rd", which on a real order
 * from a different vendor is simply wrong, so they now come from the order.
 *
 * When a real map lands, this component's props are already the right shape:
 * the caller passes the two endpoints and their names.
 */
export function TrackingMap({ fromLabel, toLabel }: { fromLabel: string; toLabel: string }) {
  return (
    <div className="to-cream-100 relative h-full w-full overflow-hidden bg-gradient-to-br from-emerald-50">
      {/* Grid pattern */}
      <svg
        className="absolute inset-0 h-full w-full opacity-40"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M 24 0 L 0 0 0 24" fill="none" stroke="rgba(10,92,54,0.12)" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#grid)" />
      </svg>

      {/* Roads and the route */}
      <svg
        viewBox="0 0 400 260"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full"
        aria-hidden="true"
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

        <g transform="translate(60 210)">
          <circle r="9" fill="#FF7A00" stroke="white" strokeWidth="3" />
        </g>
        <g transform="translate(340 90)">
          <circle r="11" fill="#0A5C36" stroke="white" strokeWidth="3" />
        </g>
        <g transform="translate(200 170)">
          <circle r="18" fill="rgba(255,122,0,0.2)">
            <animate attributeName="r" from="18" to="26" dur="1.4s" repeatCount="indefinite" />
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

      {/* Along the BOTTOM, not the top: the page used to float a back button
          over the top-left corner and at 360px the pickup label landed
          underneath it, reading "...binna's Grill". `bottom-3` since the map
          became a card of its own with nothing overlapping its lower edge. */}
      <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
        <span className="text-ink shadow-soft max-w-[48%] truncate rounded-full bg-white/95 px-3 py-1.5 text-caption font-bold backdrop-blur">
          <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-orange-500" />
          {fromLabel}
        </span>
        <span className="text-ink shadow-soft max-w-[48%] truncate rounded-full bg-white/95 px-3 py-1.5 text-caption font-bold backdrop-blur">
          <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-emerald-600" />
          {toLabel}
        </span>
      </div>
    </div>
  );
}
