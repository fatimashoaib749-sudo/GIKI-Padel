import Logo from '../components/Logo'
import { IMAGES } from '../lib/images'

export default function AuthLayout({ eyebrow, title, accent, subtitle, children }) {
  return (
    <div className="grid min-h-[100svh] lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden lg:block">
        <img src={IMAGES.auth} alt="Padel player ready to smash" className="photo-tint absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-obsidian via-obsidian/40 to-obsidian/10" />
        <div className="absolute inset-0 bg-emerald-900/25 mix-blend-color" />
        <div className="absolute left-10 top-10"><Logo /></div>
        <blockquote className="absolute inset-x-10 bottom-12">
          <p className="display text-6xl text-white xl:text-7xl">
            Less admin.<br /><span className="font-serif font-normal italic text-lime">More padel.</span>
          </p>
          <p className="mt-5 max-w-md text-chrome/80">Live availability, instant confirmation and an AI assistant that finds your slot.</p>
        </blockquote>
      </aside>

      <main className="relative flex flex-col px-5 py-6 sm:px-10">
        <div className="lg:hidden"><Logo /></div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <p className="eyebrow animate-rise">{eyebrow}</p>
          <h1 className="display mt-3 animate-rise text-5xl text-white [animation-delay:60ms] sm:text-6xl">
            {title} <span className="font-serif font-normal italic text-lime">{accent}</span>
          </h1>
          {subtitle && <p className="mt-4 animate-rise text-mist [animation-delay:120ms]">{subtitle}</p>}
          <div className="mt-8 animate-rise [animation-delay:180ms]">{children}</div>
        </div>
      </main>
    </div>
  )
}
