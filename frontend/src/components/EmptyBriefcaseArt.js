/** Flat briefcase + floating docs illustration for empty states. */
export default function EmptyBriefcaseArt({ className = "h-36 w-auto" }) {
  return (
    <svg
      viewBox="0 0 220 160"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden
    >
      {/* Briefcase body */}
      <rect x="48" y="78" width="124" height="62" rx="10" fill="#E8EAED" />
      <rect x="48" y="78" width="124" height="62" rx="10" stroke="#D1D5DB" strokeWidth="1.5" />
      {/* Handle */}
      <path
        d="M88 78V68c0-8 6.5-14.5 14.5-14.5h15C125.5 53.5 132 60 132 68v10"
        stroke="#9CA3AF"
        strokeWidth="7"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M88 78V68c0-8 6.5-14.5 14.5-14.5h15C125.5 53.5 132 60 132 68v10"
        stroke="#E5E7EB"
        strokeWidth="3.5"
        strokeLinecap="round"
        fill="none"
      />
      {/* Latch */}
      <rect x="100" y="100" width="20" height="8" rx="2" fill="#C4C9D1" />

      {/* Back small doc */}
      <g transform="translate(128 34) rotate(12)">
        <rect width="46" height="58" rx="5" fill="#F3F4F6" stroke="#D1D5DB" strokeWidth="1.2" />
        <rect x="8" y="10" width="22" height="3" rx="1.5" fill="#D1D5DB" />
        <rect x="8" y="18" width="28" height="3" rx="1.5" fill="#E5E7EB" />
        <rect x="8" y="26" width="18" height="3" rx="1.5" fill="#E5E7EB" />
        <rect x="28" y="8" width="5" height="5" rx="1" fill="hsl(340 72% 48%)" />
        <rect x="35" y="8" width="5" height="5" rx="1" fill="#60A5FA" />
      </g>

      {/* Front large doc */}
      <g transform="translate(52 22) rotate(-14)">
        <rect width="72" height="90" rx="6" fill="#FAFAFA" stroke="#D1D5DB" strokeWidth="1.4" />
        <rect x="12" y="14" width="36" height="3.5" rx="1.75" fill="#D4D4D8" />
        <rect x="12" y="24" width="42" height="3.5" rx="1.75" fill="#E4E4E7" />
        <rect x="12" y="34" width="30" height="3.5" rx="1.75" fill="#E4E4E7" />
        <rect x="12" y="44" width="38" height="3.5" rx="1.75" fill="#E4E4E7" />
        {/* Color chips */}
        <rect x="42" y="12" width="6" height="6" rx="1.2" fill="#60A5FA" />
        <rect x="50" y="12" width="6" height="6" rx="1.2" fill="#3B82F6" />
        <rect x="58" y="12" width="6" height="6" rx="1.2" fill="hsl(340 72% 48%)" />
        <rect x="50" y="20" width="6" height="6" rx="1.2" fill="hsl(340 72% 40%)" />
        <rect x="58" y="20" width="6" height="6" rx="1.2" fill="#FBBF24" />
        {/* Signature squiggle */}
        <path
          d="M16 68c6-6 12 4 18-2s10-2 16 4"
          stroke="#6B7280"
          strokeWidth="2"
          strokeLinecap="round"
          fill="none"
        />
      </g>

      {/* Accents */}
      <path d="M108 10a10 10 0 0 1 10 10h-20a10 10 0 0 1 10-10z" fill="#FBBF24" />
      <path d="M38 48l10 16H28l10-16z" fill="hsl(340 72% 48%)" />
      <path d="M186 56l-9 15h18l-9-15z" fill="#60A5FA" />
    </svg>
  );
}
