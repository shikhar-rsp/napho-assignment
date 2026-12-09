import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown } from 'lucide-react'

export type DropdownOption = { value: string; label: string }

export function Dropdown({ ariaLabel, className = '', value, options, onChange }: { ariaLabel: string; className?: string; value: string; options: DropdownOption[]; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null)
  const controlRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const selected = options.find((option) => option.value === value)

  useEffect(() => {
    if (!open) return
    const placeMenu = () => {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (!rect) return
      const width = Math.min(Math.max(rect.width, 180), window.innerWidth - 16)
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
      const spaceBelow = window.innerHeight - rect.bottom - 12
      const spaceAbove = rect.top - 12
      const estimatedHeight = Math.min(320, Math.max(100, options.length * 40 + 8))
      const openAbove = spaceBelow < estimatedHeight && spaceAbove > spaceBelow
      const maxHeight = Math.max(100, Math.min(320, openAbove ? spaceAbove : Math.max(100, spaceBelow)))
      const top = openAbove ? Math.max(8, rect.top - maxHeight - 6) : Math.min(rect.bottom + 6, window.innerHeight - maxHeight - 8)
      setPosition({ top, left, width, maxHeight })
    }
    const closeOutside = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Node && !controlRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false)
        setPosition(null)
      }
    }
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        setPosition(null)
        triggerRef.current?.focus()
      }
    }
    placeMenu()
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    window.addEventListener('resize', placeMenu)
    window.addEventListener('scroll', placeMenu, true)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
      window.removeEventListener('resize', placeMenu)
      window.removeEventListener('scroll', placeMenu, true)
    }
  }, [open, options.length])

  const moveMenuFocus = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const items = menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')
    if (!items?.length) return
    event.preventDefault()
    const index = Array.from(items).indexOf(document.activeElement as HTMLButtonElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    items[(index + step + items.length) % items.length].focus()
  }

  return <>
    <div className={`dropdown-control ${className}`} ref={controlRef}>
      <button ref={triggerRef} type="button" className="dropdown-trigger" aria-label={ariaLabel} aria-haspopup="menu" aria-expanded={open} onClick={() => { setPosition(null); setOpen((current) => !current) }}>
        <span>{selected?.label ?? value}</span><ChevronDown size={15} aria-hidden="true"/>
      </button>
    </div>
    {open && position && createPortal(
      <div ref={menuRef} className="dropdown-menu" role="menu" aria-label={ariaLabel} style={position} onKeyDown={moveMenuFocus}>
        {options.map((option) => <button key={option.value} type="button" role="menuitemradio" aria-checked={option.value === value} className={`dropdown-option ${option.value === value ? 'selected' : ''}`} onClick={() => { onChange(option.value); setOpen(false); setPosition(null); triggerRef.current?.focus() }}>{option.label}</button>)}
      </div>,
      document.body,
    )}
  </>
}
