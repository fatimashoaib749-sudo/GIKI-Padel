import { CheckCheck, Lock, MessageSquareText } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import SlotFinder from '../components/SlotFinder'

const POINTS = [
  [MessageSquareText, 'Ask in plain English', 'Mention a day, a time of day, a court or how long you want to play.'],
  [CheckCheck, 'Only real free slots', 'Every suggestion is checked against live availability and your 2-hour daily limit before you see it.'],
  [Lock, 'You stay in control', 'The AI never books for you. Tap “Book this” to review and confirm the slot yourself.'],
]

export default function Finder() {
  return (
    <div>
      <PageHeader eyebrow="Powered by Google Gemini" title="Smart slot" accent="finder." />
      <SlotFinder />
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {POINTS.map(([Icon, title, text]) => (
          <div key={title} className="glass rounded-[26px] p-6">
            <Icon className="h-5 w-5 text-lime" />
            <h3 className="mt-4 font-bold text-white">{title}</h3>
            <p className="mt-1.5 text-sm text-mist">{text}</p>
          </div>
        ))}
      </div>
    </div>
  )
}
