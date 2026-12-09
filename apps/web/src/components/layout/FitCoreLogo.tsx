import Link from 'next/link';

interface FitCoreLogoProps {
  href?: string;
  badge?: string;
}

export function FitCoreLogo({ href = '/', badge }: FitCoreLogoProps) {
  return (
    <Link href={href} className="fc-no-brutal inline-flex items-center gap-2.5 select-none">
      <svg
        width="28"
        height="24"
        viewBox="0 0 28 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <path d="M0 18L10 2H17L7 18H0Z" fill="#FF5500" />
        <path d="M12 22L20 9H27L19 22H12Z" fill="#FF5500" />
      </svg>
      <div className="flex items-start gap-1">
        <span className="text-lg font-extrabold tracking-tight text-white">FitCore</span>
        {badge ? (
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#FF5500]">
            {badge}
          </span>
        ) : null}
      </div>
    </Link>
  );
}
