/**
 * Minimalist geometric monogram for PH Studio.
 * Clean Swiss typographic emblem without generic AI clichés.
 */
export function StudioMark({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Crisp geometric P + H architectural monogram */}
      <path
        d="M3.5 5H9.2C11.15 5 12.5 6.2 12.5 8.15C12.5 10.1 11.15 11.3 9.2 11.3H6.1V19H3.5V5ZM6.1 7.2V9.1H8.85C9.55 9.1 9.95 8.75 9.95 8.15C9.95 7.55 9.55 7.2 8.85 7.2H6.1Z"
        fill="currentColor"
      />
      <path
        d="M14.2 5H16.8V10.75H19.9V5H22.5V19H19.9V13.05H16.8V19H14.2V5Z"
        fill="currentColor"
        fillOpacity="0.82"
      />
    </svg>
  );
}
