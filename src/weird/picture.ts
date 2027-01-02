import type {Frame} from './data'
import { dates, readingLine } from './headline'
import { levelLabel, pendingNote, title } from './data'

// Render synchronously on tap so Safari still allows native sharing.
export function picture(city:string, badge:string, frame:Frame) {
  const canvas = document.createElement('canvas')
  const width = canvas.width = 1080
  const ctx = canvas.getContext('2d')!
  const label = levelLabel(frame)
  const gold = frame.level===4 || frame.record ? '#ffd271' : '#8acbff'
  const lines:{text:string;font:string;color:string;y:number}[] = []
  let y = 64
  function add(text:string,size:number,weight:number,color:string) {
    if (!text) return
    const font = weight+' '+size+'px WeirdInter, system-ui, sans-serif'
    ctx.font = font
    let line = ''
    function push() {
      lines.push({text:line,font,color,y})
      y+=size*1.32
    }
    for (const word of text.split(/\s+/)) {
      if (line && ctx.measureText(line+' '+word).width>width-128) {push(); line=''}
      line += (line?' ':'')+word
    }
    push()
    y+=24
  }
  add(city,48,700,'white')
  add(frame.name+' · '+dates(frame),35,500,'#d2e2f7')
  add(label.toUpperCase(),34,700,gold)
  add(frame.headline,59,700,'white')
  add(readingLine(frame),41,600,gold)
  add(frame.sentence,34,400,'#e0e9f7')
  if (frame.record?.status==='provisional' && !/until NOAA confirms/i.test(frame.sentence)) add(pendingNote,29,600,gold)
  add(title+'  /  '+badge,28,500,'#b5c8e1')
  canvas.height = Math.ceil(y+42)
  const bg = ctx.createLinearGradient(0,0,width,canvas.height)
  bg.addColorStop(0,'#1a3757')
  bg.addColorStop(1,'#091225')
  ctx.fillStyle=bg
  ctx.fillRect(0,0,width,canvas.height)
  ctx.fillStyle=gold
  ctx.fillRect(0,0,width,12)
  ctx.textBaseline='top'
  for (const line of lines) {
    ctx.fillStyle=line.color
    ctx.font=line.font
    ctx.fillText(line.text,64,line.y,width-128)
  }
  const bytes = Uint8Array.from(atob(canvas.toDataURL().split(',')[1]),c=>c.charCodeAt(0))
  return new File([bytes],'weather-'+frame.key+'-'+frame.end+'.png',{type:'image/png'})
}
