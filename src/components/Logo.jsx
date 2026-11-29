import { Link } from 'react-router-dom'

export function BallMark({ className = 'h-8 w-8' }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <circle cx="32" cy="32" r="26" fill="#d4ff3a" />
      <path d="M11 24c11 3 19 11 22 26M53 40c-11-3-19-11-22-26" stroke="#050a08" strokeWidth="4" fill="none" strokeLinecap="round" />
    </svg>
  )
}

export default function Logo({ to = '/' }) {
  return (
    <Link to={to} className="group flex items-center gap-2.5" aria-label="GIKI Padel home">
      <BallMark className="h-8 w-8 transition-transform duration-500 group-hover:rotate-[200deg]" />
      <span className="text-[1.05rem] font-extrabold tracking-tight text-white">
        GIKI<span className="font-serif text-[1.25rem] font-normal italic text-lime"> padel</span>
      </span>
    </Link>
  )
}
