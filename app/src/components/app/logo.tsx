import logo from '@/assets/logo.svg'
import { cn } from '@/lib/utils'

export function Wordmark({ className, size = 'sm' }: { className?: string; size?: 'sm' | 'lg' }) {
  const lg = size === 'lg'
  return (
    <span className={cn('inline-flex items-center gap-2 font-display font-semibold tracking-tight', lg ? 'flex-col gap-3 text-4xl' : 'text-lg', className)}>
      <img src={logo} alt="" className={lg ? 'size-24 drop-shadow-[0_6px_24px_rgb(255_90_31/0.25)]' : 'size-8'} />
      <span>WiFried</span>
    </span>
  )
}
