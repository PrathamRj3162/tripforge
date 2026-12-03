import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

// A small accessible confirmation dialog (replaces window.confirm): Escape and the backdrop cancel,
// focus starts on the safe button, and Tab stays inside the dialog.
export function ConfirmDialog({ open, title, body, confirmLabel = 'Confirm', cancelLabel = 'Cancel', destructive = false, busy = false, onConfirm, onCancel }) {
  const cancelRef = useRef(null)
  const panelRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const previous = document.activeElement
    cancelRef.current?.focus()
    const onKey = (e) => {
      if (e.key === 'Escape') onCancel()
      if (e.key === 'Tab') {
        const items = panelRef.current?.querySelectorAll('button:not([disabled])')
        if (!items?.length) return
        const first = items[0]
        const last = items[items.length - 1]
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      }
    }
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      previous?.focus?.()
    }
  }, [open, onCancel])

  if (!open) return null
  return createPortal(
    <div className='fixed inset-0 z-[100] flex items-end justify-center p-4 sm:items-center'>
      <div className='absolute inset-0 bg-black/40 animate-in fade-in' onClick={busy ? undefined : onCancel} aria-hidden='true' />
      <div
        ref={panelRef}
        role='alertdialog'
        aria-modal='true'
        aria-labelledby='confirm-title'
        aria-describedby='confirm-body'
        className='relative w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl animate-in fade-in zoom-in-95'
      >
        <h2 id='confirm-title' className='text-lg font-bold text-gray-900'>{title}</h2>
        {body && <p id='confirm-body' className='mt-2 text-sm leading-relaxed text-gray-500'>{body}</p>}
        <div className='mt-6 flex justify-end gap-2'>
          <button ref={cancelRef} type='button' onClick={onCancel} disabled={busy} className='rounded-xl px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-50'>
            {cancelLabel}
          </button>
          <button
            type='button'
            onClick={onConfirm}
            disabled={busy}
            className={`rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 ${destructive ? 'bg-red-600 hover:bg-red-700' : 'bg-ink hover:bg-black'}`}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
