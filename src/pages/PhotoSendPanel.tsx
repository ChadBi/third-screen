import { useEffect, useRef, useState } from 'react'
import { formatBytes, PHOTO_MAX_BYTES } from '../core/photoTransfer'
import type { PhotoSendState } from '../data/client/photoShip'
import {
  EMPTY_SEND_STATE,
  preparePhotoForSend,
  sendPhotoToSpace,
} from '../data/client/photoShip'
import type { PhotoSendHandle, PreparedPhoto } from '../data/client/photoShip'
import { useSpaceStore } from '../stores/spaceStore'

/**
 * 「发送照片到屏幕」：先选图、再显式点发送，两者分开（D084）。
 * 没有局域网直连时给可读提示与重试，不静默失败，也不退回云端。
 */
export function PhotoSendPanel({ albumId }: { albumId: string }) {
  const transportKind = useSpaceStore((state) => state.transportKind)
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null)
  const [preview, setPreview] = useState('')
  const [preparing, setPreparing] = useState(false)
  const [state, setState] = useState<PhotoSendState>(EMPTY_SEND_STATE)
  const [notice, setNotice] = useState('')
  const handle = useRef<PhotoSendHandle | null>(null)

  // 预览 URL 只在选好图后创建，换图或卸载立即 revoke。
  useEffect(() => {
    if (!photo) {
      setPreview('')
      return
    }
    const url = URL.createObjectURL(photo.blob)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photo])

  useEffect(
    () => () => {
      handle.current?.cancel()
    },
    [],
  )

  const busy = state.phase === 'sending' || state.phase === 'verifying'

  const pick = async (file: File): Promise<void> => {
    handle.current?.cancel()
    handle.current = null
    setNotice('')
    setState(EMPTY_SEND_STATE)
    setPreparing(true)
    const result = await preparePhotoForSend(file)
    setPreparing(false)
    if (!result.ok) {
      setPhoto(null)
      setNotice(result.reason)
      return
    }
    setPhoto(result.photo)
  }

  const send = (): void => {
    if (!photo || busy) return
    setNotice('')
    handle.current?.cancel()
    handle.current = sendPhotoToSpace({
      photo,
      albumId,
      onState: (next) => {
        setState(next)
        if (next.phase === 'done') handle.current = null
      },
    })
  }

  const cancel = (): void => {
    handle.current?.cancel()
    handle.current = null
  }

  const linkHint =
    transportKind === 'p2p'
      ? '局域网直连已就绪'
      : transportKind === 'local'
        ? '单机模式：照片本就在屏端可见，跨设备发送需两端加入同一空间'
        : '等待局域网直连（屏端加入同一空间并保持同一 WiFi）'

  const showRetry =
    photo !== null &&
    !busy &&
    (state.phase === 'failed' || state.phase === 'cancelled' || state.phase === 'waiting-link')

  return (
    <div className="mt-3 border-t border-[var(--surface)] pt-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] text-[var(--muted)]">照片上屏 · {linkHint}</p>
        <label className="min-h-8 cursor-pointer rounded-full border border-[var(--bg)] px-3 text-[11px] leading-8 text-[var(--text)]">
          {preparing ? '处理中…' : '选择照片'}
          <input
            type="file"
            accept="image/*"
            data-testid="photo-send-input"
            className="hidden"
            disabled={preparing || busy}
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void pick(file)
            }}
          />
        </label>
      </div>

      {photo ? (
        <div className="mt-2 flex items-center gap-2">
          {preview ? (
            <img
              src={preview}
              alt="待发送照片"
              className="size-14 shrink-0 rounded-lg object-cover"
            />
          ) : (
            <div className="size-14 shrink-0 rounded-lg bg-[var(--surface)]" aria-hidden="true" />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] text-[var(--text)]">{photo.name}</p>
            <p className="text-[10px] text-[var(--muted)]">
              {formatBytes(photo.blob.size)} · {photo.width}×{photo.height} · 上限{' '}
              {formatBytes(PHOTO_MAX_BYTES)}
            </p>
          </div>
        </div>
      ) : null}

      {busy ? (
        <div className="mt-2">
          <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--surface)]">
            <div
              className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-150"
              style={{ width: `${Math.round(state.ratio * 100)}%` }}
            />
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-[var(--muted)]">
            <span>{state.message || '正在发送…'}</span>
            <span>
              {formatBytes(state.sentBytes)} / {formatBytes(state.totalBytes)}
            </span>
          </div>
        </div>
      ) : null}

      {!busy && state.message ? (
        <p
          className={`mt-2 text-[10px] leading-relaxed ${
            state.phase === 'done' ? 'text-[var(--success)]' : 'text-[var(--warn)]'
          }`}
        >
          {state.message}
          {state.phase === 'done' && state.rounds > 0 ? `（补发 ${state.rounds} 轮）` : ''}
        </p>
      ) : null}

      {notice ? (
        <p className="mt-2 text-[10px] leading-relaxed text-[var(--danger)]">{notice}</p>
      ) : null}

      <div className="mt-2 flex gap-2">
        {busy ? (
          <button
            type="button"
            onClick={cancel}
            className="min-h-8 flex-1 rounded-full border border-[var(--bg)] text-[11px] text-[var(--muted)]"
          >
            取消发送
          </button>
        ) : (
          <button
            type="button"
            disabled={!photo}
            onClick={send}
            className="min-h-8 flex-1 rounded-full bg-[var(--accent)] text-[11px] font-medium text-[var(--bg)] disabled:opacity-40"
          >
            {showRetry ? '重试发送' : '发送照片到屏幕'}
          </button>
        )}
      </div>
      <p className="mt-1 text-[10px] leading-relaxed text-[var(--muted)]">
        只有点「发送照片到屏幕」才会传输；不扫相册、不同步整库，照片不经云端。
      </p>
    </div>
  )
}
