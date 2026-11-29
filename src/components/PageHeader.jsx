export default function PageHeader({ eyebrow, title, accent, children }) {
  return (
    <div className="mb-8 flex flex-col gap-5 sm:mb-10 md:flex-row md:items-end md:justify-between">
      <div className="animate-rise">
        {eyebrow && <p className="eyebrow mb-3">{eyebrow}</p>}
        <h1 className="display text-[2.6rem] text-white sm:text-6xl">
          {title} {accent && <span className="font-serif font-normal italic tracking-normal text-lime">{accent}</span>}
        </h1>
      </div>
      {children && <div className="animate-rise [animation-delay:80ms]">{children}</div>}
    </div>
  )
}
