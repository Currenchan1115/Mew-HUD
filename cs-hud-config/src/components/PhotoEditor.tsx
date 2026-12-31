import { tr } from '../i18n'
import { useCallback, useState } from 'react'
import { Rnd } from 'react-rnd'
import HudCard from './HudCard'

interface Props {
  playerName: string
  photoUrl: string
  isT: boolean
  initialTransform?: { x: number; y: number; width: number; height: number }
  onSave: (transform: { x: number; y: number; width: number; height: number }) => void
}

const DEFAULT = { x: -60, y: 31, w: 204, h: 276 }
const SIZE_LIMITS = { minWidth: 60, maxWidth: 420, minHeight: 80, maxHeight: 560 }

export default function PhotoEditor({ playerName, photoUrl, isT, initialTransform, onSave }: Props) {
  const [ratioLocked, setRatioLocked] = useState(true)
  const [position, setPosition] = useState({
    x: Number.isFinite(initialTransform?.x) ? initialTransform!.x : DEFAULT.x,
    y: Number.isFinite(initialTransform?.y) ? initialTransform!.y : DEFAULT.y,
    w: Number.isFinite(initialTransform?.width) ? initialTransform!.width : DEFAULT.w,
    h: Number.isFinite(initialTransform?.height) ? initialTransform!.height : DEFAULT.h,
  })

  const reset = useCallback(() => setPosition(DEFAULT), [])

  const setWidth = (width: number) => {
    if (!Number.isFinite(width)) return
    setPosition(current => {
    const w = Math.max(SIZE_LIMITS.minWidth, Math.min(SIZE_LIMITS.maxWidth, width))
    if (!ratioLocked) return { ...current, w }
    const ratio = current.w / current.h
    const h = Math.max(SIZE_LIMITS.minHeight, Math.min(SIZE_LIMITS.maxHeight, Math.round(w / ratio)))
    return { ...current, w, h }
    })
  }

  const setHeight = (height: number) => {
    if (!Number.isFinite(height)) return
    setPosition(current => {
    const h = Math.max(SIZE_LIMITS.minHeight, Math.min(SIZE_LIMITS.maxHeight, height))
    if (!ratioLocked) return { ...current, h }
    const ratio = current.w / current.h
    const w = Math.max(SIZE_LIMITS.minWidth, Math.min(SIZE_LIMITS.maxWidth, Math.round(h * ratio)))
    return { ...current, w, h }
    })
  }
  const setAxis = (axis: 'x' | 'y', value: number) => {
    if (!Number.isFinite(value)) return
    setPosition(current => ({ ...current, [axis]: Math.round(value) }))
  }

  return (
    <div className="photo-editor-layout">
      <div className="photo-editor-stage">
        <div className="stage-grid" aria-hidden="true" />
        <div className="stage-card">
          <HudCard
            playerName={playerName}
            photoUrl={photoUrl}
            isT={isT}
            photoStyle={{ left: position.x, top: position.y, width: position.w, height: position.h }}
          />
          {photoUrl && (
            <Rnd
              position={{ x: position.x, y: position.y }}
              size={{ width: position.w, height: position.h }}
              lockAspectRatio={ratioLocked}
              onDragStop={(_event, data) => setPosition(current => ({ ...current, x: data.x, y: data.y }))}
              onResizeStop={(_event, _direction, ref, _delta, nextPosition) => {
                const width = parseFloat(ref.style.width)
                const height = parseFloat(ref.style.height)
                if (![nextPosition.x, nextPosition.y, width, height].every(Number.isFinite)) return
                setPosition({
                  x: nextPosition.x,
                  y: nextPosition.y,
                  w: width,
                  h: height,
                })
              }}
              enableResizing={{ top: true, right: true, bottom: true, left: true, topRight: true, bottomRight: true, bottomLeft: true, topLeft: true }}
              className="photo-rnd"
            >
              <div className="photo-rnd-outline" />
            </Rnd>
          )}
        </div>
        <div className="stage-registration"><i /><span>FRAME ALIGNMENT</span><i /></div>
      </div>

      <div className="calibration-controls">
        <div className="calibration-readout">
          <div className="scope-line"><span>{tr("机械坐标")}</span><span>PX / ABS</span></div>
          <div className="calibration-value">
            <label htmlFor="coordinate-x">{tr("X 偏移")}</label>
            <input id="coordinate-x" type="number" step="1" value={position.x} onChange={event => setAxis('x', event.currentTarget.valueAsNumber)} />
          </div>
          <div className="calibration-value">
            <label htmlFor="coordinate-y">{tr("Y 偏移")}</label>
            <input id="coordinate-y" type="number" step="1" value={position.y} onChange={event => setAxis('y', event.currentTarget.valueAsNumber)} />
          </div>
          <div className="calibration-value">
            <label htmlFor="coordinate-width">{tr("宽度")}</label>
            <input id="coordinate-width" type="number" step="1" min={SIZE_LIMITS.minWidth} max={SIZE_LIMITS.maxWidth} value={position.w} onChange={event => setWidth(event.currentTarget.valueAsNumber)} />
          </div>
          <div className="calibration-value">
            <label htmlFor="coordinate-height">{tr("高度")}</label>
            <input id="coordinate-height" type="number" step="1" min={SIZE_LIMITS.minHeight} max={SIZE_LIMITS.maxHeight} value={position.h} onChange={event => setHeight(event.currentTarget.valueAsNumber)} />
          </div>
        </div>
        <div className="image-size-control">
          <div className="size-control-head">
            <strong>{tr("图像尺寸")}</strong>
            <button
              type="button"
              className={ratioLocked ? 'ratio-lock is-locked' : 'ratio-lock'}
              onClick={() => setRatioLocked(value => !value)}
              aria-pressed={ratioLocked}
              title={ratioLocked ? tr('解除宽高比锁定') : tr('锁定宽高比')}
            >
              <span className="material-symbols-rounded">{ratioLocked ? 'link' : 'link_off'}</span>
            </button>
          </div>
          <label className="size-slider">
            <span>{tr("宽度")} <output>{position.w}px</output></span>
            <input type="range" min={SIZE_LIMITS.minWidth} max={SIZE_LIMITS.maxWidth} value={position.w} onChange={event => setWidth(Number(event.target.value))} />
          </label>
          <label className="size-slider">
            <span>{tr("高度")} <output>{position.h}px</output></span>
            <input type="range" min={SIZE_LIMITS.minHeight} max={SIZE_LIMITS.maxHeight} value={position.h} onChange={event => setHeight(Number(event.target.value))} />
          </label>
        </div>
        <button type="button" className="mechanical-btn" onClick={reset}>
          <span className="material-symbols-rounded">restart_alt</span>{tr("复位")}
        </button>
        <button type="button" className="mechanical-btn primary" onClick={() => onSave({ x: position.x, y: position.y, width: position.w, height: position.h })}>
          <span className="material-symbols-rounded">center_focus_strong</span>{tr("写入构图")}
        </button>
      </div>
    </div>
  )
}
