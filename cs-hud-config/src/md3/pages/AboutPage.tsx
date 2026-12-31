import { UpdateButton } from '../updates/Updates'
import { getLanguage, tr } from '../../i18n'
import { type MouseEvent } from 'react'
import { MdIcon } from '../primitives'
import { Saucer } from '../WaveMark'
import { toast } from '../waveDesk'
import './about.css'

const github = 'https://github.com/Currenchan1115/Mew-HUD'
const bilibili = 'https://space.bilibili.com/351008262'
const sponsor = 'https://pan.quark.cn/s/010aade0407e'
const version = __MEW_VERSION__

function WavePoster() {
  return <div className="about-poster">
    <svg className="about-tide" viewBox="0 0 1000 440" preserveAspectRatio="none" aria-hidden="true">
      <path fill="var(--foam)" d="M0 326C177 283 280 427 435 325S647 -34 1000 20V440H0Z"/>
      <path fill="var(--crest)" d="M0 305C210 260 263 471 503 326C703 205 826 25 1000 104V440H0Z"/>
      <path fill="var(--sea)" d="M0 356C182 271 361 505 630 329C784 228 883 326 1000 172V440H0Z"/>
      <path fill="var(--deep)" d="M0 425C174 321 334 478 526 411C705 349 894 408 1000 273V440H0Z"/>
      <g fill="none" stroke="var(--ice)" strokeLinecap="round">
        <path d="M285 389C366 407 449 384 515 330" strokeWidth="5"/>
        <path d="M405 405Q460 397 499 365" strokeWidth="3"/>
      </g>
      <g fill="var(--ice)"><circle cx="261" cy="382" r="4"/><circle cx="388" cy="408" r="3"/></g>
    </svg>
    <div className="about-sign">
      <strong>Mew HUD</strong>
      <svg role="img" aria-label="wave" viewBox="0 0 303 89">
        <g fill="none" stroke="currentColor" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" transform="translate(8 7) skewX(-12)">
          <path d="M14 28C8 85 27 82 50 29C45 91 77 72 88 31C91 14 78 20 83 34C86 43 98 42 111 36"/>
          <path d="M144 34C129 12 93 45 104 64C113 79 135 53 145 28C132 66 143 85 171 41"/>
          <path d="M173 27C166 101 193 63 213 27C207 45 228 43 240 33"/>
          <path d="M235 51C271 52 273 19 252 27C214 43 229 94 289 48"/>
        </g>
      </svg>
    </div>
    <button className="about-version" type="button" aria-label={tr("复制 Mew HUD 版本号")} data-tip={tr("复制版本信息")}
      onClick={async()=>{
        try { await navigator.clipboard.writeText('Mew HUD '+version+' wave'); toast(tr('已复制版本信息')) }
        catch { toast(tr('复制失败')) }
      }}>v{version}<MdIcon>content_copy</MdIcon></button>
    <svg className="about-ufo" viewBox="0 0 1024 1024" aria-hidden="true"><Saucer/></svg>
  </div>
}

async function openLink(event: MouseEvent<HTMLAnchorElement>) {
  if (!window.umaAPI?.openExternal) return
  event.preventDefault()
  const url = event.currentTarget.href
  try {
    const result = await window.umaAPI.openExternal(url)
    if (result.success) return
  } catch {}
  try { await navigator.clipboard.writeText(url); toast(tr('无法打开浏览器，已复制链接')) }
  catch { toast(tr('无法打开链接')) }
}

function SiteIcon({bili=false}:{bili?:boolean}) {
  return bili ? <svg viewBox="0 0 32 32" aria-hidden="true">
    <g fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
      <rect x="2.5" y="8.5" width="27" height="20.5" rx="6"/>
      <path d="M9 3L14 8M23 3L18 8M10 16V19M22 16V19"/>
    </g>
  </svg> : <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 .5a12 12 0 0 0-3.79 23.39c.6.11.82-.26.82-.58V21c-3.34.72-4.04-1.42-4.04-1.42-.54-1.39-1.33-1.76-1.33-1.76-1.09-.75.08-.73.08-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.84 2.81 1.31 3.5 1 .11-.78.42-1.31.76-1.61-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.12-.31-.54-1.53.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.65.24 2.87.12 3.18a4.63 4.63 0 0 1 1.24 3.22c0 4.61-2.81 5.62-5.48 5.92.43.37.81 1.1.81 2.22v3.28c0 .32.22.7.83.58A12 12 0 0 0 12 .5Z"/>
  </svg>
}

export default function AboutPage() {
  const linkProps = {target:'_blank',rel:'noreferrer',onClick:openLink}
  return <section className="pd-sheet about" id="about" aria-labelledby="about-title">
    <header>
      <h2 id="about-title">{tr("关于")}</h2>
      <UpdateButton/>
      <a className="about-link about-history" href={github+'/releases'} {...linkProps}>
        {tr("版本记录")}<MdIcon>arrow_outward</MdIcon>
      </a>
    </header>
    <WavePoster/>
    <div className="about-sites">
      <a className="about-link" href={bilibili} {...linkProps}>
        <SiteIcon bili/><span><small>{tr("作者 · 哔哩哔哩")}</small><strong>S4tsukiCurren</strong></span><MdIcon>arrow_outward</MdIcon>
      </a>
      <a className="about-link" href={github} {...linkProps}>
        <SiteIcon/><span><small>GitHub</small><strong>Mew-HUD</strong></span><MdIcon>arrow_outward</MdIcon>
      </a>
    </div>
    <a className="about-link about-sponsor" href={sponsor} {...linkProps}>
      <MdIcon filled>favorite</MdIcon>
      <strong>{tr("赞助")}</strong>
      <span className="about-quark">{tr("夸克网盘")}<MdIcon>arrow_outward</MdIcon></span>
      <span className="about-note">{tr("你的一次转存能为项目产生收益")}{['en','fr','ru'].includes(getLanguage())?' ':''}<wbr/>{tr("（用手机端转存会更好！感谢大家的支持）")}</span>
    </a>
    <p>© S4tsukiCurren · GPL-3.0-only</p>
  </section>
}
