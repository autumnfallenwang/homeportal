export function Logo({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="8" className="fill-brand" />
      <path d="M7 15.6 16 8l9 7.6V23a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2z" fill="white" />
      <path d="M13.5 25v-5a2.5 2.5 0 0 1 5 0v5z" className="fill-brand" />
    </svg>
  );
}
