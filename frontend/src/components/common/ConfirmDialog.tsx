import { ShieldAlert } from 'lucide-react'
import { useForm } from 'react-hook-form'
import type { ReactNode } from 'react'
import { Button } from './Button'
import { Modal } from './Modal'

interface Props {
  open: boolean
  title: string
  message: ReactNode
  confirmLabel?: string
  /** When set, the user must type this exact text (destructive actions). */
  requireText?: string
  danger?: boolean
  onConfirm: () => void
  onClose: () => void
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', requireText, danger, onConfirm, onClose }: Props) {
  const { register, handleSubmit, reset, formState: { errors } } = useForm<{ text: string }>()
  const close = () => { reset(); onClose() }
  const submit = handleSubmit(() => { reset(); onConfirm() })
  return (
    <Modal open={open} onClose={close} title={<span className="flex items-center gap-2"><ShieldAlert className={danger ? 'h-4 w-4 text-red-400' : 'h-4 w-4 text-amber-300'} />{title}</span>}
      footer={<><Button variant="ghost" onClick={close}>Cancel</Button><Button variant={danger ? 'danger' : 'primary'} onClick={submit}>{confirmLabel}</Button></>}>
      <form onSubmit={submit} className="space-y-4 text-sm text-ink-200">
        <div>{message}</div>
        {requireText && (
          <div className="space-y-1.5">
            <label className="text-xs text-ink-300">Type <code className="rounded bg-ink-700 px-1.5 py-0.5 font-mono text-ink-100">{requireText}</code> to confirm</label>
            <input autoFocus className="input font-mono" {...register('text', { validate: (v) => v === requireText || 'Text does not match' })} />
            {errors.text && <p className="text-xs text-red-400">{errors.text.message}</p>}
          </div>
        )}
      </form>
    </Modal>
  )
}
