import React, { useId } from "react";

/**
 * LoveCrafted Signature C1 Brand Logo
 * Sculpted calligraphy heart completed by a luminous solitaire sparkle emblem.
 */
export function BrandLogoMark({ className = "size-9 sm:size-10", withBadge = false }) {
  const uid = useId().replace(/:/g, "");
  const gradId = `lc-rose-${uid}`;

  const svg = (
    <svg
      viewBox="0 0 44 44"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={withBadge ? "size-7" : `${className} drop-shadow-[0_0_12px_rgba(232,180,184,0.35)]`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="6" y1="8" x2="38" y2="38" gradientUnits="userSpaceOnUse">
          <stop stopColor="#f5e6d3" />
          <stop offset="0.5" stopColor="#e8b4b8" />
          <stop offset="1" stopColor="#d48b95" />
        </linearGradient>
      </defs>

      {/* Main heart stroke with intentional solitaire gap on upper-right crest */}
      <path
        d="M28.2 9.4C25.3 8.1 22.8 9.8 21.5 12.6C20.2 9.8 17.6 8.2 14.5 8.4C10.1 8.7 6.8 12.6 6.8 17.4C6.8 26.5 21.5 36.2 21.5 36.2C21.5 36.2 33.8 28.4 36.1 19.6"
        stroke={`url(#${gradId})`}
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Inner champagne infinity ribbon flowing toward the sparkle */}
      <path
        d="M12.2 18.2C12.2 14.8 14.8 12.8 17.4 13.1C20.1 13.4 21 16.4 21.7 19C22.4 21.8 24.4 24.5 27.6 23.2C29.6 22.4 31.4 20.1 32.5 17.2"
        stroke="#dfc19c"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeOpacity="0.92"
      />

      {/* Solitaire 4-point sparkle bridging and completing the heart */}
      <path
        d="M34.2 5.2L35.6 10.2L40.6 11.6L35.6 13L34.2 18L32.8 13L27.8 11.6L32.8 10.2L34.2 5.2Z"
        fill="#f5e6d3"
      />
    </svg>
  );

  if (withBadge) {
    return (
      <div
        className={`grid place-items-center rounded-full border border-[#dfc19c]/25 bg-[#12070b] shadow-[0_0_24px_rgba(212,139,149,0.28)] ${className}`}
      >
        {svg}
      </div>
    );
  }

  return svg;
}

export default function BrandLogo({
  iconClassName = "size-8 sm:size-10",
  textClassName = "",
  showText = true,
  withBadge = false,
}) {
  return (
    <span className="inline-flex items-center gap-2 sm:gap-2.5 select-none">
      <BrandLogoMark
        className={`${iconClassName} transition-transform duration-300 group-hover:scale-105 shrink-0`}
        withBadge={withBadge}
      />
      {showText && (
        <span className={`inline-flex items-baseline tracking-tight leading-none ${textClassName}`}>
          <span className="font-serif text-lg sm:text-2xl font-bold text-[#f5e6d3] group-hover:text-white transition-colors">
            Love
          </span>
          <span className="font-['Great_Vibes','Dancing_Script',cursive] text-2xl sm:text-[1.95rem] font-normal text-[#e8b4b8] group-hover:text-[#f5e6d3] transition-colors ml-0.5 leading-none">
            Crafted
          </span>
        </span>
      )}
    </span>
  );
}
