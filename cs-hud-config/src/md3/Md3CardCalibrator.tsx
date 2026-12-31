import { tr } from '../i18n'
import { useState, type CSSProperties, type ReactNode } from 'react'
import { Rnd } from 'react-rnd'
import HudSideCardPreview from './HudSideCardPreview'
import { Field, Icon, IconButton } from './components'

export type CardTransform = { x: number; y: number; width: number; height: number }

type Props = {
  playerName: string
  photoUrl: string
  initial: CardTransform
  onChange: (transform: CardTransform) => void
  syncControl?: ReactNode
}

const LIMITS = { minWidth: 60, maxWidth: 420, minHeight: 80, maxHeight: 560 }
const DEFAULT: CardTransform = { x: -50, y: 45, width: 182, height: 250 }

function safeTransform(input: CardTransform): CardTransform {
  return {
    x: Number.isFinite(input.x) ? input.x : DEFAULT.x,
    y: Number.isFinite(input.y) ? input.y : DEFAULT.y,
    width: Number.isFinite(input.width) ? input.width : DEFAULT.width,
    height: Number.isFinite(input.height) ? input.height : DEFAULT.height,
  }
}

export default function Md3CardCalibrator({ playerName, photoUrl, initial, onChange, syncControl }: Props) {
  const [value, setValue] = useState(() => safeTransform(initial))
  const [locked, setLocked] = useState(true)
  const [side, setSide] = useState<'ct' | 't'>('ct')

  const update = (next: CardTransform) => {
    if (!Object.values(next).every(Number.isFinite)) return
    const normalized = {
      x: Math.round(next.x),
      y: Math.round(next.y),
      width: Math.round(next.width),
      height: Math.round(next.height),
    }
    setValue(normalized)
    onChange(normalized)
  }

  const setAxis = (key: keyof CardTransform, nextValue: number) => {
    if (!Number.isFinite(nextValue)) return
    if ((key === 'width' || key === 'height') && locked) {
      const ratio = value.width / value.height
      if (key === 'width') {
        const width = Math.min(LIMITS.maxWidth, Math.max(LIMITS.minWidth, nextValue))
        return update({ ...value, width, height: width / ratio })
      }
      const height = Math.min(LIMITS.maxHeight, Math.max(LIMITS.minHeight, nextValue))
      return update({ ...value, height, width: height * ratio })
    }
    update({ ...value, [key]: nextValue })
  }

  return (
    <section className="m3-calibration-surface m3-card-calibrator">
      <div className="m3-calibrator-heading">
        <div className="m3-section-title">
          <span className="m3-section-icon secondary"><Icon>dashboard_customize</Icon></span>
          <div><h3>{tr("HUD 卡片预览")}</h3><p>{tr("与游戏内侧边卡片使用相同的 138 × 230 坐标系")}</p></div>
        </div>
        <div className="m3-segmented m3-side-segment" aria-label={tr("预览阵营")}>
          <button type="button" className={side === 'ct' ? 'is-selected' : ''} onClick={() => setSide('ct')}>{side === 'ct' && <Icon>check</Icon>}CT</button>
          <button type="button" className={side === 't' ? 'is-selected' : ''} onClick={() => setSide('t')}>{side === 't' && <Icon>check</Icon>}T</button>
        </div>
      </div>

      <div className="m3-calibrator-body">
        <div className="m3-card-preview-stage">
          <div className="m3-card-preview-canvas">
            <HudSideCardPreview
              playerName={playerName || 'PLAYER'}
              photoUrl={photoUrl}
              isT={side === 't'}
              kills={12}
              deaths={6}
              money={4200}
              photoStyle={{ left: value.x, top: value.y, width: value.width, height: value.height }}
            />
            {photoUrl && (
              <Rnd
                position={{ x: value.x, y: value.y }}
                size={{ width: value.width, height: value.height }}
                lockAspectRatio={locked}
                onDragStop={(_event, data) => update({ ...value, x: data.x, y: data.y })}
                onResizeStop={(_event, _direction, ref, _delta, position) => update({
                  x: position.x,
                  y: position.y,
                  width: parseFloat(ref.style.width),
                  height: parseFloat(ref.style.height),
                })}
                className="m3-card-photo-rnd"
              >
                <span className="m3-resize-outline" />
              </Rnd>
            )}
          </div>
          {!photoUrl && <div className="m3-preview-empty"><Icon>add_a_photo</Icon><span>{tr("上传照片后可校准")}</span></div>}
        </div>

        <div className="m3-calibrator-controls">
          <div className="m3-control-toolbar">
            <span>{tr("图像坐标")}</span>
            <IconButton label={locked ? tr('解除宽高比锁定') : tr('锁定宽高比')} className={locked ? 'm3-tonal-icon' : ''} type="button" onClick={() => setLocked(current => !current)}>
              <Icon>{locked ? 'link' : 'link_off'}</Icon>
            </IconButton>
          </div>
          <div className="m3-coordinate-grid">
            <Field label="X"><input type="number" value={value.x} onChange={event => setAxis('x', event.currentTarget.valueAsNumber)} /></Field>
            <Field label="Y"><input type="number" value={value.y} onChange={event => setAxis('y', event.currentTarget.valueAsNumber)} /></Field>
            <Field label={tr("宽度")}><input type="number" min={LIMITS.minWidth} max={LIMITS.maxWidth} value={value.width} style={{ '--range-progress': `${((value.width - LIMITS.minWidth) / (LIMITS.maxWidth - LIMITS.minWidth)) * 100}%` } as CSSProperties} onChange={event => setAxis('width', event.currentTarget.valueAsNumber)} /></Field>
            <Field label={tr("高度")}><input type="number" min={LIMITS.minHeight} max={LIMITS.maxHeight} value={value.height} onChange={event => setAxis('height', event.currentTarget.valueAsNumber)} /></Field>
          </div>
          <label className="m3-calibration-slider"><span>{tr("图片尺寸")} <output>{value.width} × {value.height}</output></span><input type="range" min={LIMITS.minWidth} max={LIMITS.maxWidth} value={value.width} style={{ '--range-progress': `${((value.width - LIMITS.minWidth) / (LIMITS.maxWidth - LIMITS.minWidth)) * 100}%` } as CSSProperties} onChange={event => setAxis('width', Number(event.target.value))} /></label>
          <button type="button" className="m3-tonal-button" onClick={() => update(DEFAULT)}><Icon>restart_alt</Icon>{tr("恢复默认构图")}</button>
          {syncControl}
        </div>
      </div>
    </section>
  )
}
