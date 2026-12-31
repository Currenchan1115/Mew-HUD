import { ChoiceMenu, ColorWell } from '../DesktopControls'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { api } from '../../api/client'
import type { IntroDocument, IntroKeyframe, IntroLayer, IntroScene, Player, Team, TeamIntroProject } from '../../api/client'
import { Icon, IconButton, PageNotice } from '../components'

const SERVER = 'http://localhost:3000'
const WIDTH = 1920
const HEIGHT = 1080
type Layer = IntroLayer & { keyframes: Record<string, IntroKeyframe[]> }

const uid = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const playerName = (player: Player) => player.displayName || player.demoName || player.steamId || 'PLAYER'
const imageUrl = (file: string) => file ? `${SERVER}/team-intro-assets/${encodeURIComponent(file)}` : ''
const portraitUrl = (player?: Player) => player?.photo ? `${SERVER}/player-photos/${encodeURIComponent(player.photo)}` : ''

function layer(input: Partial<Layer> & Pick<Layer, 'type' | 'name'>): Layer {
  return { id: uid('layer'), visible: true, locked: false, x: 0, y: 0, width: 400, height: 200, rotation: 0, opacity: 1, fill: '#ffffff', keyframes: {}, ...input }
}

function makeDocument(team: Team | undefined, players: Player[], project?: TeamIntroProject): IntroDocument {
  const primary = team?.primaryColor || '#aeb8ff'
  const title = (team?.gameName || team?.name || 'TEAM').toUpperCase()
  const names = players.filter(item => item.teamId === team?.id).slice(0, 5).map(playerName).join(' / ')
  return { version: 1, width: WIDTH, height: HEIGHT, fps: 30, duration: 8, scenes: [{
    id: uid('scene'), name: 'Opening', start: 0, duration: 8, background: '#0b0d12', layers: [
      layer({ type: 'rect', name: 'Accent field', x: 0, y: 0, width: 720, height: HEIGHT, fill: primary }),
      layer({ type: 'text', name: 'Event label', x: 120, y: 120, width: 1000, height: 50, text: project?.eventLabel || 'MEW HUD / TEAM INTRO', fontSize: 28, fontWeight: 700, fill: '#ffffff' }),
      layer({ type: 'text', name: 'Team title', x: 120, y: 310, width: 1500, height: 190, text: title, fontSize: 148, fontWeight: 800, fill: '#ffffff', keyframes: { x: [{ time: 0, value: -500, easing: 'ease-out' }, { time: 1.2, value: 120, easing: 'ease-out' }] } }),
      layer({ type: 'text', name: 'Roster wall', x: 120, y: 650, width: 1600, height: 90, text: names || 'PLAYER / PLAYER / PLAYER', fontSize: 34, fontWeight: 700, opacity: .82, fill: '#dfe4ff' }),
    ],
  }] }
}

function normalDocument(team: Team | undefined, players: Player[], project?: TeamIntroProject): IntroDocument {
  const value = project?.document ? copy(project.document) : makeDocument(team, players, project)
  value.version = 1
  value.width = WIDTH
  value.height = HEIGHT
  value.fps = value.fps === 60 ? 60 : 30
  value.duration = Math.max(1, Number(value.duration) || 8)
  value.scenes = Array.isArray(value.scenes) && value.scenes.length ? value.scenes : makeDocument(team, players, project).scenes
  value.scenes.forEach(item => { item.layers = Array.isArray(item.layers) ? item.layers : [] })
  return value
}

function mutateLayer(document: IntroDocument, sceneId: string, layerId: string, patch: Partial<Layer>) {
  const next = copy(document)
  const target = next.scenes.find(scene => scene.id === sceneId)?.layers.find(item => item.id === layerId)
  if (target) Object.assign(target, patch)
  return next
}

function animated(layer: Layer, property: string, time: number, fallback: number | string) {
  const frames = (layer.keyframes?.[property] || []).slice().sort((a, b) => a.time - b.time)
  if (!frames.length || time <= frames[0].time) return frames[0]?.value ?? fallback
  if (time >= frames[frames.length - 1].time) return frames[frames.length - 1].value
  const rightIndex = frames.findIndex(frame => frame.time >= time)
  const left = frames[rightIndex - 1]
  const right = frames[rightIndex]
  const raw = (time - left.time) / Math.max(.001, right.time - left.time)
  const eased = right.easing === 'ease-in' ? raw * raw : right.easing === 'ease-out' ? 1 - (1 - raw) ** 2 : right.easing === 'ease-in-out' ? raw < .5 ? raw * raw * 2 : 1 - ((-2 * raw + 2) ** 2) / 2 : raw
  if (typeof left.value === 'number' && typeof right.value === 'number') return left.value + (right.value - left.value) * eased
  return eased < .5 ? left.value : right.value
}

export default function Md3TeamIntroPage() {
  const [teams, setTeams] = useState<Team[]>([])
  const [players, setPlayers] = useState<Player[]>([])
  const [projects, setProjects] = useState<TeamIntroProject[]>([])
  const [teamId, setTeamId] = useState('')
  const [document, setDocument] = useState<IntroDocument | null>(null)
  const [sceneId, setSceneId] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null)
  const [exportOpen, setExportOpen] = useState(false)
  const raf = useRef<number | null>(null)
  const drag = useRef<{ id: string; x: number; y: number; clientX: number; clientY: number } | null>(null)

  useEffect(() => { Promise.all([api.getTeams(), api.getPlayers(), api.getTeamIntros()]).then(([a, b, c]) => { setTeams(a); setPlayers(b); setProjects(c); setTeamId(a[0]?.id || '') }).catch(() => setNotice({ text: 'Editor data could not be loaded', error: true })) }, [])
  useEffect(() => { if (!teamId) return; const project = projects.find(item => item.teamId === teamId); const next = normalDocument(teams.find(item => item.id === teamId), players, project); setDocument(next); setSceneId(next.scenes[0]?.id || ''); setSelectedId(next.scenes[0]?.layers[0]?.id || ''); setTime(0); setPlaying(false) }, [teamId, teams, players, projects])
  useEffect(() => () => { if (raf.current) cancelAnimationFrame(raf.current) }, [])
  useEffect(() => { if (!playing || !document) return; let previous = performance.now(); const tick = (now: number) => { const delta = (now - previous) / 1000; previous = now; setTime(value => { const next = value + delta; return next >= document.duration ? 0 : next }); raf.current = requestAnimationFrame(tick) }; raf.current = requestAnimationFrame(tick); return () => { if (raf.current) cancelAnimationFrame(raf.current) } }, [playing, document])
  useEffect(() => { if (!notice) return; const timer = window.setTimeout(() => setNotice(null), 2600); return () => window.clearTimeout(timer) }, [notice])

  const team = teams.find(item => item.id === teamId)
  const scene = document?.scenes.find(item => item.id === sceneId) || document?.scenes[0]
  const selected = scene?.layers.find(item => item.id === selectedId) as Layer | undefined
  const roster = useMemo(() => players.filter(item => item.teamId === teamId).slice(0, 5), [players, teamId])
  const change = (next: IntroDocument) => setDocument(next)
  const save = async (next = document) => { if (!next || !teamId) return; setSaving(true); try { const current = projects.find(item => item.teamId === teamId); const saved = await api.updateTeamIntro(teamId, { ...(current || { teamId, playerOrder: roster.map(item => item.id || ''), assets: {} }), document: next }); setProjects(value => [...value.filter(item => item.teamId !== teamId), saved]); setDocument(next); setNotice({ text: 'Project saved' }) } catch { setNotice({ text: 'Project save failed', error: true }) } finally { setSaving(false) } }
  const addLayer = (type: Layer['type']) => { if (!document || !scene) return; const next = copy(document); const item = type === 'text' ? layer({ type, name: 'New title', x: 420, y: 360, width: 900, height: 120, text: 'NEW TITLE', fontSize: 96, fontWeight: 800 }) : type === 'image' ? layer({ type, name: 'Portrait', x: 650, y: 120, width: 620, height: 860, image: portraitUrl(roster[0]), fit: 'contain' }) : layer({ type, name: 'Shape', x: 420, y: 300, width: 520, height: 280, fill: team?.primaryColor || '#aeb8ff' }); next.scenes.find(item => item.id === scene.id)?.layers.push(item); change(next); setSelectedId(item.id) }
  const addScene = () => { if (!document) return; const next = copy(document); const item: IntroScene = { id: uid('scene'), name: `Scene ${next.scenes.length + 1}`, start: next.duration, duration: 6, background: team?.primaryColor || '#0b0d12', layers: [] }; next.scenes.push(item); next.duration += item.duration; change(next); setSceneId(item.id); setSelectedId('') }
  const removeSelected = () => { if (!document || !scene || !selectedId) return; const next = copy(document); const target = next.scenes.find(item => item.id === scene.id); if (target) target.layers = target.layers.filter(item => item.id !== selectedId); change(next); setSelectedId(target?.layers[0]?.id || '') }
  const updateSelected = (patch: Partial<Layer>) => { if (document && scene && selected) change(mutateLayer(document, scene.id, selected.id, patch)) }
  const addKeyframe = () => { if (!document || !scene || !selected) return; const next = copy(document); const target = next.scenes.find(item => item.id === scene.id)?.layers.find(item => item.id === selected.id) as Layer | undefined; if (!target) return; target.keyframes ||= {}; (['x', 'y', 'opacity', 'rotation'] as const).forEach(property => { const value = target[property]; const frames = target.keyframes[property] || []; target.keyframes[property] = [...frames.filter(frame => Math.abs(frame.time - time) > .02), { time, value, easing: 'ease-in-out' as const }].sort((a, b) => a.time - b.time) }); change(next); setNotice({ text: `Keyframes added at ${time.toFixed(2)}s` }) }
  const pointerDown = (event: ReactPointerEvent<HTMLDivElement>, item: Layer) => { if (item.locked) return; drag.current = { id: item.id, x: item.x, y: item.y, clientX: event.clientX, clientY: event.clientY }; setSelectedId(item.id); event.currentTarget.setPointerCapture(event.pointerId) }
  const pointerMove = (event: ReactPointerEvent<HTMLDivElement>) => { if (!drag.current || !document || !scene) return; const box = event.currentTarget.getBoundingClientRect(); const scale = WIDTH / box.width; const current = drag.current; change(mutateLayer(document, scene.id, current.id, { x: current.x + (event.clientX - current.clientX) * scale, y: current.y + (event.clientY - current.clientY) * scale })) }
  if (!document || !scene) return <div className="m3-page-loading"><span className="m3-progress" />Preparing document</div>
  return <section className="m3-motion-editor"><header className="motion-editor-toolbar"><div className="motion-editor-brand"><span className="motion-editor-mark"><Icon>movie_filter</Icon></span><div><strong>Intro Studio</strong><small>1920 x 1080 / {document.fps} FPS</small></div></div><label className="motion-team-select"><span>Project</span><ChoiceMenu label="Project" value={teamId} onChange={setTeamId} options={teams.map(t=>({value:t.id!,label:t.gameName||t.name}))}/></label><div className="motion-toolbar-actions"><button className="motion-quiet-button" type="button" onClick={() => setPlaying(value => !value)}><Icon>{playing ? 'pause' : 'play_arrow'}</Icon>{playing ? 'Pause' : 'Preview'}</button><button className="motion-filled-button" type="button" disabled={saving} onClick={() => void save()}><Icon>save</Icon>{saving ? 'Saving' : 'Save'}</button><button className="motion-quiet-button" type="button" onClick={() => setExportOpen(value => !value)}><Icon>movie</Icon>Export</button></div></header><div className="motion-editor-body"><aside className="motion-sidebar motion-sidebar-left"><PanelHeading title="Scenes and layers" kicker="COMPOSITION" action={<button className="motion-icon-button" data-tip="Add scene" onClick={addScene}><Icon>add</Icon></button>} /><div className="motion-scenes">{document.scenes.map((item, index) => <button key={item.id} className={`motion-scene-row ${item.id === scene.id ? 'is-active' : ''}`} onClick={() => { setSceneId(item.id); setSelectedId(item.layers[0]?.id || '') }}><span className="motion-scene-index">{String(index + 1).padStart(2, '0')}</span><span><strong>{item.name}</strong><small>{item.duration.toFixed(1)} s / {item.layers.length} layers</small></span></button>)}</div><div className="motion-layer-heading"><span>Layers</span><div><button data-tip="Add text" onClick={() => addLayer('text')}><Icon>text_fields</Icon></button><button data-tip="Add shape" onClick={() => addLayer('rect')}><Icon>rectangle</Icon></button><button data-tip="Add image" onClick={() => addLayer('image')}><Icon>image</Icon></button></div></div><div className="motion-layers">{scene.layers.slice().reverse().map(item => <button key={item.id} className={`motion-layer-row ${item.id === selectedId ? 'is-active' : ''}`} onClick={() => setSelectedId(item.id)}><Icon>{item.type === 'text' ? 'text_fields' : item.type === 'image' ? 'image' : 'rectangle'}</Icon><span>{item.name}</span><small>{item.visible ? 'visible' : 'hidden'}</small></button>)}</div><div className="motion-asset-box"><div className="motion-layer-heading"><span>Roster assets</span><span className="motion-muted">click to add</span></div>{roster.map(item => { const project = projects.find(value => value.teamId === teamId); const files = project?.assets[item.id || ''] || []; const src = imageUrl(files[2]) || portraitUrl(item); return <button className="motion-asset-row" key={item.id} onClick={() => { if (!document || !scene) return; const next = copy(document); const added = layer({ type: 'image', name: playerName(item), x: 720, y: 130, width: 620, height: 860, image: src, fit: 'contain' }); next.scenes.find(value => value.id === scene.id)?.layers.push(added); change(next); setSelectedId(added.id) }}><img src={src} alt="" /><span>{playerName(item)}</span><Icon>add_circle</Icon></button> })}</div></aside><main className="motion-workspace"><div className="motion-canvas-bar"><span>{scene.name}</span><span className="motion-canvas-readout">{time.toFixed(2)} s / {document.duration.toFixed(2)} s</span><button className="motion-text-button" onClick={() => window.open(`${SERVER}/team-intro.html?team=${encodeURIComponent(teamId)}&autoplay=0`, '_blank')}><Icon>open_in_new</Icon>Open preview</button></div><div className="motion-canvas-wrap"><div className="motion-canvas" onPointerMove={pointerMove} onPointerUp={() => { drag.current = null }} onPointerLeave={() => { drag.current = null }}><div className="motion-canvas-background" style={{ background: scene.background }} />{scene.layers.map(item => <EditorLayer key={item.id} layer={item as Layer} time={time} selected={item.id === selectedId} onPointerDown={pointerDown} />)}<span className="motion-safe-area" /></div></div><Timeline document={document} scene={scene} time={time} setTime={setTime} selectedId={selectedId} /></main><aside className="motion-sidebar motion-sidebar-right"><PanelHeading title="Inspector" kicker="INSPECTOR" action={selected ? <button className="motion-icon-button danger" data-tip="Delete layer" onClick={removeSelected}><Icon>delete</Icon></button> : null} />{selected ? <Inspector item={selected} update={updateSelected} addKeyframe={addKeyframe} time={time} /> : <div className="motion-empty-inspector"><Icon>touch_app</Icon><p>Select a layer to edit</p><small>Use the canvas, layer list or roster assets.</small></div>}</aside></div><PageNotice notice={notice} />{exportOpen && <ExportPanel teamId={teamId} teamName={team?.gameName || team?.name || ''} close={() => setExportOpen(false)} />}</section>
}

function PanelHeading({ title, kicker, action }: { title: string; kicker: string; action?: ReactNode }) { return <div className="motion-panel-heading"><div><span className="motion-kicker">{kicker}</span><h2>{title}</h2></div>{action}</div> }
function EditorLayer({ layer: item, time, selected, onPointerDown }: { layer: Layer; time: number; selected: boolean; onPointerDown: (event: ReactPointerEvent<HTMLDivElement>, item: Layer) => void }) { const x = Number(animated(item, 'x', time, item.x)); const y = Number(animated(item, 'y', time, item.y)); const opacity = Number(animated(item, 'opacity', time, item.opacity)); const rotation = Number(animated(item, 'rotation', time, item.rotation)); const style: CSSProperties = { left: `${x / WIDTH * 100}%`, top: `${y / HEIGHT * 100}%`, width: `${item.width / WIDTH * 100}%`, height: `${item.height / HEIGHT * 100}%`, opacity, transform: `rotate(${rotation}deg)`, background: item.type === 'rect' ? item.fill : undefined }; return <div className={`motion-editor-layer motion-editor-layer-${item.type} ${selected ? 'is-selected' : ''}`} style={style} onPointerDown={event => onPointerDown(event, item)}>{item.type === 'text' ? <span style={{ color: item.fill, fontSize: `${item.fontSize || 72}px`, fontFamily: item.fontFamily || 'Arial', fontWeight: item.fontWeight || 700 }}>{item.text || 'TEXT'}</span> : item.type === 'image' ? <img src={item.image} alt="" style={{ objectFit: item.fit || 'contain' }} /> : null}</div> }
function Inspector({ item, update, addKeyframe, time }: { item: Layer; update: (patch: Partial<Layer>) => void; addKeyframe: () => void; time: number }) { const field = (label: string, key: keyof Layer, step = 1) => <label className="motion-field"><span>{label}</span><input type="number" step={step} value={Number(item[key]) || 0} onChange={event => update({ [key]: Number(event.target.value) })} /></label>; return <div className="motion-inspector"><label className="motion-field"><span>Name</span><input value={item.name} onChange={event => update({ name: event.target.value })} /></label><div className="motion-field-grid">{field('X', 'x')}{field('Y', 'y')}{field('Width', 'width')}{field('Height', 'height')}{field('Rotation', 'rotation')}{field('Opacity', 'opacity', .05)}</div>{item.type === 'text' && <><label className="motion-field"><span>Text</span><textarea value={item.text || ''} onChange={event => update({ text: event.target.value })} /></label><div className="motion-field-grid">{field('Font size', 'fontSize')}{field('Weight', 'fontWeight')}</div></>}{item.type !== 'image' && <label className="motion-color-field"><span>Color</span><ColorWell compact label="Fill" value={item.fill} onChange={fill=>update({fill})}/><code>{item.fill}</code></label>}{item.type === 'image' && <label className="motion-field"><span>Image URL</span><input value={item.image || ''} onChange={event => update({ image: event.target.value })} /></label>}<div className="motion-inspector-divider" /><div className="motion-keyframe-card"><div><span className="motion-kicker">KEYFRAMES</span><strong>{time.toFixed(2)} s</strong></div><button className="motion-keyframe-button" onClick={addKeyframe}><Icon>add</Icon>Add transform keyframes</button><small>Position, rotation and opacity interpolate on the timeline.</small></div></div> }
function Timeline({ document, scene, time, setTime, selectedId }: { document: IntroDocument; scene: IntroScene; time: number; setTime: (value: number) => void; selectedId: string }) { const ratio = time / document.duration; return <section className="motion-timeline"><div className="motion-timeline-head"><div><span className="motion-kicker">TIMELINE</span><strong>Timeline</strong></div><div className="motion-timeline-controls"><span>{scene.name}</span><button data-tip="Start" onClick={() => setTime(0)}><Icon>first_page</Icon></button><button data-tip="End" onClick={() => setTime(document.duration)}><Icon>last_page</Icon></button></div></div><div className="motion-ruler">{Array.from({ length: 9 }, (_, index) => <span key={index} style={{ left: `${index * 12.5}%` }}>{(document.duration * index / 8).toFixed(1)}</span>)}</div><div className="motion-timeline-track"><div className="motion-playhead" style={{ left: `${ratio * 100}%` }} /><div className="motion-track-row"><span className="motion-track-label">{scene.name}</span><div className="motion-scene-bar" style={{ width: `${scene.duration / document.duration * 100}%` }} /></div>{scene.layers.map(item => <div className={`motion-track-row ${item.id === selectedId ? 'is-selected' : ''}`} key={item.id}><span className="motion-track-label">{item.name}</span><div className="motion-layer-bar" style={{ width: `${scene.duration / document.duration * 100}%` }}>{Object.values(item.keyframes || {}).flat().map((frame, index) => <i key={`${frame.time}-${index}`} style={{ left: `${frame.time / document.duration * 100}%` }} />)}</div></div>)}</div><input className="motion-time-scrubber" type="range" min="0" max={document.duration} step=".01" value={time} onChange={event => setTime(Number(event.target.value))} aria-label="Timeline playhead" /></section> }
function ExportPanel({ teamId, teamName, close }: { teamId: string; teamName: string; close: () => void }) { const [fps, setFps] = useState<30 | 60>(30); const [quality, setQuality] = useState<'compact' | 'balanced' | 'high'>('balanced'); return <div className="motion-export-panel"><PanelHeading title="Export" kicker="DELIVERY" action={<IconButton label="Close" onClick={close}><Icon>close</Icon></IconButton>} /><p>Exports a 1920 x 1080 MP4 from the saved document.</p><div className="motion-segmented"><button className={fps === 30 ? 'is-selected' : ''} onClick={() => setFps(30)}>30 FPS</button><button className={fps === 60 ? 'is-selected' : ''} onClick={() => setFps(60)}>60 FPS</button></div><ChoiceMenu label="Quality" value={quality} onChange={v=>setQuality(v as typeof quality)} options={[{value:'compact',label:'Compact'},{value:'balanced',label:'Balanced'},{value:'high',label:'High quality'}]}/><button className="motion-filled-button" onClick={() => void window.umaAPI?.exportTeamIntro({ teamId, teamName, fps, quality })}><Icon>download</Icon>Export MP4</button></div> }
