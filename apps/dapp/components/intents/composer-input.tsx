'use client'

import { cn } from '@intent/ui'
import { ArrowUp, Plus, Sparkles, type LucideIcon } from 'lucide-react'
import { useState, type KeyboardEvent } from 'react'

function MenuItem({
  icon: Icon,
  label,
  onClick,
}: {
  icon: LucideIcon
  label: string
  onClick: () => void
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-foreground hover:bg-muted flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition-colors"
    >
      <Icon className="text-muted-foreground h-4 w-4" />
      {label}
    </button>
  )
}

export function ComposerInput({
  onSubmit,
  disabled = false,
  examples = [],
  onReset,
  placeholder = 'Describe the outcome you want…',
}: {
  onSubmit: (text: string) => void
  disabled?: boolean
  examples?: readonly string[]
  onReset?: () => void
  placeholder?: string
}): JSX.Element {
  const [text, setText] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)

  function submit(): void {
    const trimmed = text.trim()
    if (!trimmed || disabled) return
    onSubmit(trimmed)
    setText('')
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>): void {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      submit()
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {examples.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {examples.map((ex) => (
            <button
              key={ex}
              type="button"
              disabled={disabled}
              onClick={() => onSubmit(ex)}
              className="bg-bubble-me/60 text-bubble-me-foreground hover:bg-bubble-me rounded-full px-3 py-1.5 text-xs transition-colors disabled:opacity-50"
            >
              {ex}
            </button>
          ))}
        </div>
      ) : null}

      <div
        className={cn(
          'bg-muted/60 focus-within:border-brand/40 focus-within:bg-background flex items-end gap-2 rounded-[26px] border border-transparent p-1.5 transition-colors',
          disabled && 'opacity-60'
        )}
      >
        {onReset ? (
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="More"
              aria-expanded={menuOpen}
              className={cn(
                'bg-background text-muted-foreground hover:text-foreground flex h-9 w-9 shrink-0 items-center justify-center rounded-full shadow-sm transition-all',
                menuOpen && 'text-foreground rotate-45'
              )}
            >
              <Plus className="h-4 w-4" />
            </button>
            {menuOpen ? (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
                <div className="border-border bg-card absolute bottom-full left-0 z-20 mb-2 w-52 overflow-hidden rounded-2xl border p-1 shadow-xl">
                  <MenuItem
                    icon={Sparkles}
                    label="New intent"
                    onClick={() => {
                      setMenuOpen(false)
                      onReset()
                    }}
                  />
                </div>
              </>
            ) : null}
          </div>
        ) : null}

        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          disabled={disabled}
          rows={1}
          placeholder={placeholder}
          className="placeholder:text-muted-foreground max-h-40 min-h-[2.25rem] flex-1 resize-none self-center bg-transparent px-2 py-1.5 text-sm outline-none"
          aria-label="Describe your intent"
        />
        <button
          type="button"
          onClick={submit}
          disabled={disabled || !text.trim()}
          aria-label="Send intent"
          className="bg-brand text-brand-foreground flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-all hover:opacity-90 disabled:scale-90 disabled:opacity-30"
        >
          <ArrowUp className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
