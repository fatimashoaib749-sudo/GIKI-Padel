import { useEffect } from 'react'
import { X } from 'lucide-react'

export default function Modal({ open, onClose, title, children, labelledBy = 'modal-title' }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && onClose?.()
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby={labelledBy}>
      <button className="absolute inset-0 animate-fade bg-black/70 backdrop-blur-sm" onClick={onClose} aria-label="Close dialog" />
      <div className="glass-strong relative max-h-[92vh] w-full max-w-lg animate-rise overflow-y-auto rounded-t-[28px] p-6 sm:rounded-[28px] sm:p-8">
        <div className="mb-5 flex items-start justify-between gap-4">
          <h2 id={labelledBy} className="text-2xl font-bold tracking-tight text-white">{title}</h2>
          <button onClick={onClose} className="rounded-full p-2 text-mist transition hover:bg-white/10 hover:text-white" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
