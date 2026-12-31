import type { CSSProperties } from 'react'

type Props = {
  playerName: string
  photoUrl: string
  isT: boolean
  photoStyle: CSSProperties
  hp?: number
  kills?: number
  deaths?: number
  money?: number
  playerNumber?: number
}

const HUD_ICON_BASE = 'http://localhost:3000/assets/icons/icons/'

const CT_COLORS = {
  '--side-bg': '#1D2139', '--side-primary': '#7C8DF5', '--side-dark': '#3C4EC0',
  '--side-light': '#C6CDF5', '--side-trail': '#B4C2FF',
  '--side-shadow-start': 'rgba(74,98,255,0)', '--side-shadow-end': 'rgba(60,78,192,1)',
} as CSSProperties

const T_COLORS = {
  '--side-bg': '#351213', '--side-primary': '#E36C81', '--side-dark': '#C03C61',
  '--side-light': '#F5C6CF', '--side-trail': '#F0A0B0',
  '--side-shadow-start': 'rgba(227,108,129,0)', '--side-shadow-end': 'rgba(192,60,97,1)',
} as CSSProperties

const equipment = ['molotov.svg', 'hegrenade.svg', 'smokegrenade.svg', 'flashbang.svg']

export default function HudSideCardPreview({ playerName, photoUrl, isT, photoStyle, hp = 100, kills = 12, deaths = 6, money = 4200, playerNumber = 1 }: Props) {
  const hpHeight = Math.round(Math.max(0, Math.min(100, hp)) / 100 * 73)
  const icon = (path: string) => HUD_ICON_BASE + path

  return (
    <div className={'hud-side-card-preview ' + (isT ? 'is-t' : 'is-ct')} style={isT ? T_COLORS : CT_COLORS}>
      <div className="hud-preview-card__plate" />
      <div className="hud-preview-card__hp-trail" style={{ height: hpHeight }} />
      <div className="hud-preview-card__hp-bar" style={{ height: hpHeight }} />
      <div className="hud-preview-card__stats-bg" />
      <div className="hud-preview-card__char">
        {photoUrl && <img className="hud-preview-card__char-img" src={photoUrl} alt="" style={photoStyle} />}
      </div>
      <div className="hud-preview-card__shadow" />
      <div className="hud-preview-card__number-wrap"><div className="hud-preview-card__number">{playerNumber}</div></div>
      <div className="hud-preview-card__name">{playerName}</div>
      <div className="hud-preview-card__stats">
        <div className="hud-preview-card__kd">
          <div className="hud-preview-card__kd-icon"><img src={icon('ui/crosshair_circle.svg')} alt="" /></div>
          <span className="hud-preview-card__kd-val">{kills}</span>
          <div className="hud-preview-card__kd-icon"><img src={icon('ui/kill.svg')} alt="" /></div>
          <span className="hud-preview-card__kd-val">{deaths}</span>
        </div>
        <div className="hud-preview-card__money"><span>{money}</span></div>
      </div>
      <div className="hud-preview-card__hp-group"><div className="hud-preview-card__hp">{Math.max(0, hp)}</div></div>
      <div className="hud-preview-card__armor"><svg viewBox="0 0 25 36" aria-hidden="true"><path fillRule="evenodd" clipRule="evenodd" d="M5.298 29.99c1.112 1.051 2.644 2.024 4.08 2.738.71.353 1.361.624 1.883.803.468.16.714.204.777.216.008.001.013.002.015.003.02-.002.085-.01.202-.036.156-.035.36-.094.611-.182.503-.176 1.122-.446 1.799-.798 1.364-.71 2.835-1.686 3.964-2.747 2.117-1.993 3.472-4.482 3.472-6.665V10.704c-.463-.043-1.008-.09-1.624-.135-2.126-.16-5.087-.319-8.426-.319-3.497 0-6.458.16-8.541.319-.572.043-1.078.087-1.51.127V23.272c0 2.36 1.279 4.813 3.298 6.718ZM0 8.899S4.938 8.25 12.051 8.25c6.801 0 12.05.649 12.05.649v14.423c0 2.941-1.762 5.921-4.102 8.122C17.413 33.875 13.47 35.75 12.051 35.75c-1.267 0-5.525-1.848-8.127-4.306C1.632 29.281 0 26.335 0 23.272V8.899Z" /></svg></div>
      <div className="hud-preview-card__weapon"><img src={icon('equipment/awp.svg')} alt="" /></div>
      <div className="hud-preview-card__equipment" aria-hidden="true">
        {equipment.map((asset, index) => (
          <div className="hud-preview-card__equip-icon active" key={asset} style={{ transform: 'translateX(' + (-index * 16) + 'px)' }}>
            <img src={icon('equipment/' + asset)} alt="" />
          </div>
        ))}
      </div>
    </div>
  )
}
