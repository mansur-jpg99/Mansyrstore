export function BrandMark({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect width="64" height="64" rx="14" fill="#1E45FB" />
      <path
        d="M16 46V18H23.5L32 31.5L40.5 18H48V46H41.5V29.5L33.8 41.5H30.2L22.5 29.5V46H16Z"
        fill="#FFFFFF"
      />
      <rect x="44" y="13" width="7" height="7" rx="2" fill="#CDF22B" />
    </svg>
  );
}
