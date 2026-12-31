import { tr } from '../i18n'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Rnd } from 'react-rnd'
import { Field, Icon, IconButton } from './components'

export type VerticalCardTransform = { x: number; y: number; width: number; height: number }

type Props = {
  playerName: string
  photoUrl: string
  initial: VerticalCardTransform
  onChange: (transform: VerticalCardTransform) => void
  syncControl?: ReactNode
}

const LIMITS = { minWidth: 48, maxWidth: 240, minHeight: 64, maxHeight: 340 }
const DEFAULT: VerticalCardTransform = { x: 78, y: -3, width: 157, height: 212 }
const CARD_WIDTH = 362
const FRAME_TOP = 24
const CARD_TOP = 24
const CARD_LEFT = 24
const PREVIEW_URL = 'http://localhost:3000/group3/index.html?scale=2&padding=12'

function safeTransform(input: VerticalCardTransform): VerticalCardTransform {
  return {
    x: Number.isFinite(input.x) ? input.x : DEFAULT.x,
    y: Number.isFinite(input.y) ? input.y : DEFAULT.y,
    width: Number.isFinite(input.width) ? input.width : DEFAULT.width,
    height: Number.isFinite(input.height) ? input.height : DEFAULT.height,
  }
}

export default function Md3VerticalCardCalibrator({ playerName, photoUrl, initial, onChange, syncControl }: Props) {
  const [value, setValue] = useState(() => safeTransform(initial))
  const [locked, setLocked] = useState(true)
  const [side, setSide] = useState<'ct' | 't'>('ct')
  const [frameReady, setFrameReady] = useState(false)
  const frameRef = useRef<HTMLIFrameElement | null>(null)

  const update = (next: VerticalCardTransform) => {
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

  const setAxis = (key: keyof VerticalCardTransform, nextValue: number) => {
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

  const cardLeft = CARD_LEFT
  const photoLeft = cardLeft + (side === 'ct' ? value.x : CARD_WIDTH - value.x - value.width)
  const photoTop = FRAME_TOP + CARD_TOP + value.y

  const updateFromStage = (stageX: number, stageY: number, width: number, height: number) => {
    const localLeft = stageX - cardLeft
    update({
      x: side === 'ct' ? localLeft : CARD_WIDTH - localLeft - width,
      y: stageY - FRAME_TOP - CARD_TOP,
      width,
      height,
    })
  }

  useEffect(() => {
    if (!frameReady) return
    const photoStyle = side === 'ct'
      ? { left: `${value.x}px`, right: 'auto', top: `${value.y}px`, width: `${value.width}px`, height: `${value.height}px` }
      : { left: 'auto', right: `${value.x}px`, top: `${value.y}px`, width: `${value.width}px`, height: `${value.height}px` }
    frameRef.current?.contentWindow?.postMessage({
      type: 'mew-hud-player',
      player: {
        name: playerName || 'PLAYER',
        team: side === 't' ? 'T' : 'CT',
        playerNumber: 2,
        hp: 100,
        armor: 100,
        hasHelmet: true,
        isAlive: true,
        isRight: side === 't',
        isObserved: false,
        photo: photoUrl,
        photoStyle,
        kills: 12,
        deaths: 6,
        money: 4200,
        roundKills: 1,
        hasDefuser: side === 'ct',
        hasC4: side === 't',
        showAvatars: true,
        showWeaponIcons: true,
        showGrenadeIcons: true,
        showCash: true,
        weapon: 'weapon_awp',
        grenades: [
          { type: 'smokegrenade', count: 1 },
          { type: 'flashbang', count: 1 },
          { type: 'hegrenade', count: 1 },
        ],
        weapons: {
          active: { name: 'weapon_awp' },
          primary: { name: 'weapon_awp' },
          slots: [
            { name: 'weapon_awp', state: 'active' },
            { name: 'weapon_smokegrenade', state: 'holstered' },
            { name: 'weapon_flashbang', state: 'holstered' },
            { name: 'weapon_hegrenade', state: 'holstered' },
          ],
        },
      },
    }, '*')
  }, [frameReady, photoUrl, playerName, side, value])

  return (
    <section className="m3-calibration-surface m3-card-calibrator m3-vertical-card-calibrator">
      <div className="m3-calibrator-heading">
        <div className="m3-section-title">
          <span className="m3-section-icon tertiary"><Icon>view_sidebar</Icon></span>
          <div><h3>{tr("竖版侧卡定妆照预览")}</h3><p>{tr("使用 362 × 98 直播侧卡与左右锚点")}</p></div>
        </div>
        <div className="m3-segmented m3-side-segment" aria-label={tr("竖版侧卡预览位置")}>
          <button type="button" className={side === 'ct' ? 'is-selected' : ''} onClick={() => setSide('ct')}>{side === 'ct' && <Icon>check</Icon>}{tr("左侧")}</button>
          <button type="button" className={side === 't' ? 'is-selected' : ''} onClick={() => setSide('t')}>{side === 't' && <Icon>check</Icon>}{tr("右侧")}</button>
        </div>
      </div>

      <div className="m3-calibrator-body m3-vertical-calibrator-body">
        <div className="m3-card-preview-stage m3-vertical-card-preview-stage">
          <div className="m3-vertical-card-preview-canvas">
            <iframe
              ref={frameRef}
              className="m3-vertical-card-preview-frame"
              src={PREVIEW_URL}
              aria-label={tr("竖版侧卡实际效果预览")}
              style={{ top: FRAME_TOP }}
              onLoad={() => setFrameReady(true)}
            />
            {photoUrl && (
              <Rnd
                position={{ x: photoLeft, y: photoTop }}
                size={{ width: value.width, height: value.height }}
                lockAspectRatio={locked}
                onDragStop={(_event, data) => updateFromStage(data.x, data.y, value.width, value.height)}
                onResizeStop={(_event, _direction, ref, _delta, position) => {
                  const width = parseFloat(ref.style.width)
                  const height = parseFloat(ref.style.height)
                  updateFromStage(position.x, position.y, width, height)
                }}
                className="m3-vertical-card-photo-rnd"
              >
                <span className="m3-resize-outline" />
              </Rnd>
            )}
          </div>
          {!photoUrl && <div className="m3-preview-empty"><Icon>add_a_photo</Icon><span>{tr("上传照片后可校准竖版侧卡")}</span></div>}
        </div>

        <div className="m3-calibrator-controls m3-vertical-calibrator-controls">
          <div className="m3-control-toolbar">
            <span>{tr("图像坐标")}</span>
            <IconButton label={locked ? tr('解除宽高比锁定') : tr('锁定宽高比')} className={locked ? 'm3-tonal-icon' : ''} type="button" onClick={() => setLocked(current => !current)}>
              <Icon>{locked ? 'link' : 'link_off'}</Icon>
            </IconButton>
          </div>
          <div className="m3-coordinate-grid">
            <Field label={side === 'ct' ? tr('左侧 X') : tr('右侧 X')}><input type="number" value={value.x} onChange={event => setAxis('x', event.currentTarget.valueAsNumber)} /></Field>
            <Field label="Y"><input type="number" value={value.y} onChange={event => setAxis('y', event.currentTarget.valueAsNumber)} /></Field>
            <Field label={tr("宽度")}><input type="number" min={LIMITS.minWidth} max={LIMITS.maxWidth} value={value.width} onChange={event => setAxis('width', event.currentTarget.valueAsNumber)} /></Field>
            <Field label={tr("高度")}><input type="number" min={LIMITS.minHeight} max={LIMITS.maxHeight} value={value.height} onChange={event => setAxis('height', event.currentTarget.valueAsNumber)} /></Field>
          </div>
          <label className="m3-calibration-slider">
            <span>{tr("图片尺寸")} <output>{value.width} × {value.height}</output></span>
            <input
              type="range"
              min={LIMITS.minWidth}
              max={LIMITS.maxWidth}
              value={value.width}
              style={{ '--range-progress': `${((value.width - LIMITS.minWidth) / (LIMITS.maxWidth - LIMITS.minWidth)) * 100}%` } as CSSProperties}
              onChange={event => setAxis('width', Number(event.target.value))}
            />
          </label>
          <button type="button" className="m3-tonal-button" onClick={() => update(DEFAULT)}><Icon>restart_alt</Icon>{tr("恢复竖版默认构图")}</button>
          {syncControl}
        </div>
      </div>
    </section>
  )
}
