import { useState } from 'react'
import type { WidgetPropValue } from '../core/model'

interface ImageWidgetProps {
  props: Record<string, WidgetPropValue>
}

export function ImageWidget({ props }: ImageWidgetProps) {
  const [failed, setFailed] = useState(false)
  const src = typeof props.src === 'string' ? props.src : ''
  const caption = typeof props.caption === 'string' ? props.caption : ''

  if (!src || failed) {
    return (
      <div className="flex h-full min-h-0 items-center justify-center rounded-2xl border border-dashed border-[var(--muted)] p-[3vw] text-center text-[var(--muted)]">
        <p style={{ fontSize: 'calc(2.8 * var(--fsu) * var(--font-scale, 1))' }}>
          {caption || '图片未能加载，可在控制端更换地址'}
        </p>
      </div>
    )
  }

  return (
    <figure className="flex h-full min-h-0 w-full flex-col justify-center">
      <img
        src={src}
        alt={caption || '空间图片'}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className="min-h-0 w-full flex-1 rounded-2xl object-cover"
      />
      {caption ? (
        <figcaption
          className="mt-[1.2vw] text-center text-[var(--muted)]"
          style={{ fontSize: 'calc(2.2 * var(--fsu) * var(--font-scale, 1))' }}
        >
          {caption}
        </figcaption>
      ) : null}
    </figure>
  )
}
