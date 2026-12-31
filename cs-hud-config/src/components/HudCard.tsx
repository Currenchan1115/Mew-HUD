/**
 * HudCard 鈥?exact replica of 10card-md3.html .card (138脳230 @ 0.79 scale)
 * Used as the canvas for photo positioning in PhotoEditor.
 */
interface HudCardProps {
  playerName: string
  photoUrl: string
  isT: boolean
  hp?: number
  kills?: number
  deaths?: number
  money?: number
  photoStyle?: React.CSSProperties  // inline override for photo position/size
}

const CT_COLORS = {
  '--side-bg': '#1D2139',
  '--side-primary': '#7C8DF5',
  '--side-dark': '#3C4EC0',
  '--side-light': '#C6CDF5',
  '--side-trail': '#B4C2FF',
  '--side-shadow-start': 'rgba(74,98,255,0)',
  '--side-shadow-end': 'rgba(60,78,192,1)',
} as React.CSSProperties

const T_COLORS = {
  '--side-bg': '#351213',
  '--side-primary': '#E36C81',
  '--side-dark': '#C03C61',
  '--side-light': '#F5C6CF',
  '--side-trail': '#F0A0B0',
  '--side-shadow-start': 'rgba(227,108,129,0)',
  '--side-shadow-end': 'rgba(192,60,97,1)',
} as React.CSSProperties

export default function HudCard({ playerName, photoUrl, isT, hp = 100, kills = 0, deaths = 0, money = 0, photoStyle }: HudCardProps) {
  const colors = isT ? T_COLORS : CT_COLORS
  const hpRatio = hp / 100
  const hpHeight = Math.round(hpRatio * 73)

  return (
    <div
      className="relative w-[138px] h-[230px] font-sans font-semibold select-none"
      style={{
        ...colors,
        borderRadius: '29px 29px 9px 9px',
        transform: 'scale(1)',  // full size for editing
        transformOrigin: 'bottom center',
      }}
    >
      {/* Plate */}
      <div className="absolute top-[99px] left-0 w-full h-[131px] rounded-[29px_9px_9px_9px] opacity-90 z-[1]"
        style={{ background: 'var(--side-bg)' }} />

      {/* HP bar */}
      <div className="absolute left-0 bottom-[57px] w-full z-[2] rounded-t-[29px_9px]"
        style={{ height: hpHeight + 'px', background: 'var(--side-primary)' }} />
      <div className="absolute left-0 bottom-[57px] w-full opacity-55 z-[1] rounded-t-[29px_9px]"
        style={{ height: hpHeight + 'px', background: 'var(--side-trail)' }} />

      {/* Stats bg */}
      <div className="absolute top-[172px] left-0 w-full h-[30px] z-[3] rounded-b-[9px]"
        style={{ background: 'var(--side-primary)' }} />

      {/* Character image */}
      <div className="absolute top-0 left-0 w-full h-[202px] overflow-hidden z-[4] rounded-t-[29px_29px_0_0]"
        style={{ WebkitMaskImage: 'linear-gradient(to bottom, black 0%, black 65%, transparent 100%)', maskImage: 'linear-gradient(to bottom, black 0%, black 65%, transparent 100%)' }}>
        <img
          src={photoUrl}
          alt=""
          className="absolute w-[170px] h-[230px] object-contain"
          style={{ left: '-45px', top: '11px', maxWidth: 'none', objectPosition: 'center center', ...photoStyle }}
        />
      </div>

      {/* Shadow overlay */}
      <div className="absolute top-[99px] left-0 w-full h-[103px] opacity-70 z-[5] pointer-events-none rounded-[29px_9px_9px_9px]"
        style={{ background: 'linear-gradient(180deg, var(--side-shadow-start) 0%, var(--side-shadow-end) 100%)' }} />

      {/* Name */}
      <div className="absolute top-[146px] right-[8px] text-[20px] leading-tight text-white text-right z-[7] max-w-[124px] overflow-hidden text-ellipsis whitespace-nowrap">
        {playerName}
      </div>

      {/* HP number */}
      <div className="absolute top-[158px] right-[4px] text-[32px] leading-none text-white text-right"
        style={{ textShadow: '0 2px 8px rgba(0,0,0,0.6)' }}>
        {hp}
      </div>

      {/* KD bar */}
      <div className="absolute top-[175px] left-[3px] w-[132px] h-[24px] flex items-center z-[8]">
        <div className="w-[80px] h-[24px] rounded-[14px_2px_2px_14px] flex items-center justify-center gap-[3px] px-[6px]"
          style={{ background: 'var(--side-dark)' }}>
          <span className="text-[14px] text-white leading-none w-[18px] text-center">{kills}</span>
          <span className="material-symbols-rounded text-[13px] text-white">swords</span>
          <span className="text-[14px] text-white leading-none w-[18px] text-center">{deaths}</span>
        </div>
        <div className="w-[49px] h-[24px] rounded-[2px_14px_14px_2px] flex items-center justify-center ml-[3px]"
          style={{ background: 'var(--side-dark)' }}>
          <span className="text-[14px] leading-none text-[#48E460]">{money}</span>
        </div>
      </div>
    </div>
  )
}
