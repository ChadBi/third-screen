import { QRCodeSVG } from 'qrcode.react'
import type { BlockProps } from '../../renderer/types'

export default function QrRenderer({ props }: BlockProps) {
  const value = typeof props.value === 'string' ? props.value.trim() : ''
  const caption = typeof props.caption === 'string' ? props.caption : ''

  if (!value) {
    return (
      <p className="text-[var(--muted)]" style={{ fontSize: 'calc(2.8 * var(--fsu) * var(--font-scale, 1))' }}>
        还没有链接
      </p>
    )
  }

  return (
    <div className="flex h-full min-h-0 items-center justify-center gap-[2vw]">
      <QRCodeSVG
        value={value}
        bgColor="transparent"
        fgColor="currentColor"
        style={{ width: 'calc(16 * var(--fsu))', height: 'calc(16 * var(--fsu))' }}
      />
      {caption ? (
        <p
          className="text-[var(--muted)]"
          style={{ fontSize: 'calc(2.6 * var(--fsu) * var(--font-scale, 1))' }}
        >
          {caption}
        </p>
      ) : null}
    </div>
  )
}
