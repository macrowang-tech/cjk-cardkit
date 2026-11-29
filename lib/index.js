/**
 * cjk-cardkit —— 中文文字卡排版
 *
 * 为什么做这个：做中文文字卡几乎每个项目都要自己手刻排版，而且一定会踩四个坑 ——
 *   ① 折行把「的」「了」这种字放到行首
 *   ② 折行把「，」「。」放到行首
 *   ③ 最后一行只剩一个字（孤字）
 *   ④ 在 1920 上好看，缩到 320 的缩图里糊成一片
 *
 * 这个插件只做这四件事，别的都不做。
 * 零运行时依赖：排版用近似的字宽算（中文 1em、拉丁 0.55em），输出 SVG；
 * 需要位图时调用本机 Chrome 截一张。
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { buildSVG } from './doc.js'

export const name = 'cjk-cardkit'
export const inject = ['tools', 'webServer']

// ---------------------------------------------------------------- 排版核心

// 行首禁排：这些字不能出现在一行的开头
const NO_START = new Set([
  ...'，。、；：！？）」』》〉】〕…—·～',
  ...'的了是在和就也都很而但却还又与或被把从向对给吗呢吧着过么啊嘛'
])

// 行尾禁排：这些字不能留在一行的末尾
const NO_END = new Set([...'（「『《〈【〔'])

/** 近似字宽（em）。中文全角固定 1em，拉丁按比例估。 */
function charEm(ch) {
  const c = ch.codePointAt(0)
  if (c >= 0x3000 && c <= 0x9fff) return 1.0        // CJK + 全角标点
  if (c >= 0xff00 && c <= 0xffef) return 1.0        // 全角形式
  if (ch === ' ') return 0.28
  if (/[0-9]/.test(ch)) return 0.55
  if (/[A-Za-z]/.test(ch)) return 0.55
  return 0.5
}

const widthOf = (s) => [...s].reduce((a, ch) => a + charEm(ch), 0)

/**
 * 均衡折行。
 *
 * 为什么不能简单按宽度切：那样最后一行会只剩一两个字，
 * 看上去像排版坏了。所以先算「需要几行」，再让每行目标宽度等于总宽 / 行数。
 */
export function wrap(text, maxEm) {
  const chars = [...String(text).replace(/\s+/g, ' ').trim()]
  if (!chars.length) return []

  const PUNCT = new Set([...'，。、；：！？…—·'])
  const total = chars.reduce((a, ch) => a + charEm(ch), 0)
  const nLines = Math.max(1, Math.ceil(total / maxEm))
  const target = nLines === 1 ? maxEm : (total / nLines) * 1.06

  const lines = []
  let cur = ''
  let pending = false          // 本行已满，等下一个「可以断」的字再断
  let i = 0

  while (i < chars.length) {
    const ch = chars[i]

    // 已经满了：只有遇到非禁排字才真的断行
    if (pending) {
      if (NO_START.has(ch)) {
        cur += ch
        i += 1
        continue
      }
      lines.push(cur)
      cur = ''
      pending = false
      continue
    }

    if (cur && widthOf(cur + ch) > target) {
      // ① 断点前瞻：如果一两个字之内就有标点，把这一小段连同标点一起留在本行，
      //    避免「美梦」被拆成「美 / 梦，」这种断法。
      let j = i
      while (j < chars.length && j < i + 3 && !PUNCT.has(chars[j])) j += 1
      if (j < chars.length && PUNCT.has(chars[j]) && j - i <= 2) {
        cur += chars.slice(i, j + 1).join('')
        i = j + 1
        lines.push(cur)
        cur = ''
        continue
      }

      // ② 行首禁排：这个字不能开头 → 留在本行，等下个能断的字
      if (NO_START.has(ch)) {
        cur += ch
        i += 1
        pending = true
        continue
      }

      // ③ 行尾禁排：本行以「（」结尾 → 推到下一行
      if (NO_END.has(cur[cur.length - 1])) {
        const moved = cur[cur.length - 1]
        cur = cur.slice(0, -1)
        lines.push(cur)
        cur = moved
        pending = false
        continue
      }

      lines.push(cur)
      cur = ''
      continue
    }

    cur += ch
    i += 1
  }
  if (cur) lines.push(cur)
  return lines
}

/** 选字号：先按基准字号排版，行数超了就缩，直到放得下。 */
export function fit(text, { width = 1920, margin = 170, base = 104, maxLines = 3 } = {}) {
  const maxW = width - margin * 2
  let size = base
  let lines = []
  for (let i = 0; i < 12; i += 1) {
    lines = wrap(text, maxW / size)
    const tooWide = lines.some((l) => widthOf(l) * size > maxW + size * 0.5)
    if (lines.length <= maxLines && !tooWide) break
    size = Math.round(size * 0.92)
    if (size < 28) break
  }
  return { lines, size, maxW }
}

const esc = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')

const FONT = '"Microsoft YaHei","Noto Sans SC","PingFang SC","Source Han Sans SC",sans-serif'

/** 生成 SVG 字符串 */
export function toSVG({
  text,
  sub = '',
  bg = '#f0e9dd',
  fg = '#1e1e2a',
  accent = '#c0392b',
  width = 1920,
  height = 1080,
  margin = 170,
  base = 104,
  maxLines = 3,
  rule = true,
} = {}) {
  const { lines, size } = fit(text, { width, margin, base, maxLines })
  const lh = Math.round(size * 1.58)
  const blockH = lh * lines.length
  const top = height / 2 - blockH / 2 - 24

  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="${width}" height="${height}" fill="${esc(bg)}"/>`,
    `<g font-family='${FONT}' font-weight="700" text-anchor="middle" fill="${esc(fg)}">`,
  ]
  lines.forEach((ln, i) => {
    // SVG 的 y 是基线，按 0.86 估算上升高度
    const y = Math.round(top + lh * i + size * 0.86)
    parts.push(`<text x="${width / 2}" y="${y}" font-size="${size}">${esc(ln)}</text>`)
  })
  parts.push('</g>')

  const widest = Math.max(...lines.map((l) => widthOf(l))) * size
  if (rule) {
    const rw = Math.max(96, Math.min(300, widest * 0.42))
    const ry = Math.round(top + blockH + 18)
    parts.push(`<rect x="${Math.round((width - rw) / 2)}" y="${ry}" width="${Math.round(rw)}" height="8" fill="${esc(accent)}"/>`)
  }
  if (sub) {
    const sy = Math.round(top + blockH + (rule ? 74 : 30))
    parts.push(`<text x="${width / 2}" y="${sy}" text-anchor="middle" font-family='${FONT}' font-weight="700" font-size="${Math.round(size * 0.40)}" fill="${esc(fg)}" opacity="0.72">${esc(sub)}</text>`)
  }
  parts.push('</svg>')
  return { svg: parts.join('\n'), lines, size, widest }
}

// ---------------------------------------------------------------- 位图

function findBrowser() {
  const cands = [
    process.env.CJK_CARD_CHROME,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean)
  return cands.find((p) => existsSync(p)) || null
}

function run(cmd, args) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { windowsHide: true })
    let err = ''
    p.stderr.on('data', (d) => { err += d.toString() })
    p.on('error', (e) => resolve({ code: -1, err: String(e) }))
    p.on('close', (code) => resolve({ code, err }))
  })
}

/** 用本机 Chrome 把 SVG 截成 PNG */
export async function rasterize(svg, out, width, height) {
  out = path.resolve(out)          // Chrome 用自己的 cwd 解析相对路径 → 必须给绝对路径
  const browser = findBrowser()
  if (!browser) return { ok: false, error: '找不到 Chrome / Edge（可以设 CJK_CARD_CHROME 指向它）' }

  const dir = path.dirname(out)
  mkdirSync(dir, { recursive: true })
  const html = path.join(tmpdir(), `cjk-card-${Date.now()}.html`)
  writeFileSync(html, `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;overflow:hidden">${svg}</body></html>`, 'utf8')

  const r = await run(browser, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    '--force-device-scale-factor=1',
    `--window-size=${width},${height}`,
    `--screenshot=${out}`,
    `file:///${html.replace(/\\/g, '/')}`,
  ])
  try { unlinkSync(html) } catch { /* 删不掉就算了 */ }

  if (!existsSync(out)) return { ok: false, error: `截图失败（code ${r.code}）：${r.err.slice(0, 200)}` }
  return { ok: true, browser }
}

// ---------------------------------------------------------------- 插件入口

const API = '/dsh-cjk'

const jsonOf = (res, code, obj) => {
  const body = JSON.stringify(obj)
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

function readBody(req) {
  return new Promise((resolve) => {
    let size = 0
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size > 256 * 1024) { resolve(null); req.destroy(); return }
      chunks.push(c)
    })
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')) }
      catch { resolve(null) }
    })
    req.on('error', () => resolve(null))
  })
}

function createHandler() {
  return async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost')
    const route = url.pathname.replace(new RegExp(`^${API}`), '') || '/'
    if (req.method !== 'POST') { jsonOf(res, 405, { ok: false, error: '只收 POST' }); return }
    const a = await readBody(req)
    if (!a || typeof a !== 'object') { jsonOf(res, 400, { ok: false, error: '读不到 JSON' }); return }

    const width = Number(a.width) || 1920
    const height = Number(a.height) || 1080

    // 两种输入：{doc:{layers:[…]}}（图层面板用）或老的扁平参数（工具用）
    let svg = ''
    let layout = null
    let bounds = null
    if (a.doc && Array.isArray(a.doc.layers)) {
      const built = buildSVG({ ...a.doc, width: a.doc.width || width, height: a.doc.height || height })
      svg = built.svg
      bounds = built.bounds || null
      layout = { lines: [], size: 0, lineCount: a.doc.layers.length, layerCount: a.doc.layers.length }
    } else if (route === '/svg' || route === '/png') {
      const text = String(a.text || '').trim()
      if (!text) { jsonOf(res, 400, { ok: false, error: 'text 或 doc 要给一个' }); return }
      const r = toSVG({
        text,
        sub: a.sub || '',
        bg: a.bg || '#f0e9dd',
        fg: a.fg || '#1e1e2a',
        accent: a.accent || '#c0392b',
        width, height,
        base: Number(a.base) || 104,
        maxLines: Number(a.maxLines) || 3,
      })
      svg = r.svg
      layout = { lines: r.lines, size: r.size, lineCount: r.lines.length }
    }
    const useW = (a.doc && a.doc.width) || width
    const useH = (a.doc && a.doc.height) || height

    if (route === '/save') {
      const dir = path.join(homedir(), '.dsh', 'cjk-cards')
      mkdirSync(dir, { recursive: true })
      const raw = String(a.name || 'latest').replace(/[^\w\u4e00-\u9fa5-]+/g, '_').slice(0, 40) || 'latest'
      const file = path.join(dir, `${raw}.json`)
      writeFileSync(file, JSON.stringify({ savedAt: new Date().toISOString(), doc: a.doc }, null, 1), 'utf8')
      jsonOf(res, 200, { ok: true, path: file })
      return
    }

    if (route === '/load') {
      const dir = path.join(homedir(), '.dsh', 'cjk-cards')
      const want = a.name ? path.join(dir, `${a.name}.json`) : path.join(dir, 'latest.json')
      if (!existsSync(want)) { jsonOf(res, 404, { ok: false, error: '还没有存过' }); return }
      try {
        const j = JSON.parse(readFileSync(want, 'utf8'))
        jsonOf(res, 200, { ok: true, path: want, savedAt: j.savedAt, doc: j.doc })
      } catch (e) { jsonOf(res, 500, { ok: false, error: String(e.message || e) }) }
      return
    }

    if (route === '/svg') {
      jsonOf(res, 200, { ok: true, svg, layout, bounds })
      return
    }

    if (route === '/png') {
      const tmp = path.join(tmpdir(), `cjk-ui-${Date.now()}.png`)
      const rz = await rasterize(svg, tmp, useW, useH)
      if (!rz.ok) { jsonOf(res, 500, { ok: false, error: rz.error }); return }
      try {
        const buf = readFileSync(tmp)
        res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store', 'content-length': buf.length })
        res.end(buf)
      } catch (e) {
        jsonOf(res, 500, { ok: false, error: String(e.message || e) })
      } finally {
        try { unlinkSync(tmp) } catch { /* ignore */ }
      }
      return
    }

    jsonOf(res, 404, { ok: false, error: `没有这个路由：${route}` })
  }
}

export function apply(ctx) {
  const log = (m) => { try { ctx.logger?.info?.(`[cjk-cardkit] ${m}`) } catch { /* 没有 logger 也不影响 */ } }

  try {
    ctx.webServer.register({ kind: 'prefix', path: API, handler: createHandler() })
  } catch (e) {
    log(`HTTP 路由没挂上：${String(e.message || e)}`)
  }

  ctx.tools.register({
    name: 'card_render',
    description: '把一句话排成一张中文文字卡（SVG，可顺手截成 PNG）。会处理均衡折行、行首禁则（的/了/标点不会跑到行首）、字号自适应。零依赖，PNG 靠本机 Chrome。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['text', 'out'],
      properties: {
        text: { type: 'string', description: '要排的字。一句话，200 字以内。' },
        out: { type: 'string', description: '输出路径（不含扩展名也行）。.svg 总会写；png 为 true 时旁边多一张同名 .png。' },
        sub: { type: 'string', description: '可选：下面一行小注。' },
        bg: { type: 'string', description: '背景色，#rrggbb。默认米白 #f0e9dd。' },
        fg: { type: 'string', description: '文字色。默认墨黑 #1e1e2a。' },
        accent: { type: 'string', description: '短横线的颜色。默认暗红 #c0392b。' },
        width: { type: 'number', description: '画布宽，默认 1920。' },
        height: { type: 'number', description: '画布高，默认 1080。' },
        base: { type: 'number', description: '基准字号，默认 104。行数放不下会自动缩。' },
        maxLines: { type: 'number', description: '最多几行，默认 3。' },
        png: { type: 'boolean', description: '是否顺便截一张 PNG（默认 true）。' },
        displayWidth: { type: 'number', description: '可选：你在意的最小显示宽度（如缩图 320），会顺便报一下那时字有多高。' },
      },
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_a, v) => {
        const o = v && typeof v === 'object' ? v : {}
        if (!o.ok) return [{ type: 'text', text: String(o.error || '排版失败') }]
        const l = o.layout || {}
        const lines = (l.lines || []).map((s, i) => `  ${i + 1}. ${s}`).join('\n')
        return [{
          type: 'text',
          text: `已生成 ${o.svg}${o.png ? ` 和 ${o.png}` : ''}\n字号 ${l.size}px · ${l.lineCount} 行\n${lines}${l.thumb ? `\n缩到 ${l.thumb.width}px 时字高约 ${l.thumb.px}px${l.thumb.px < 11 ? '（偏小，建议加大字号或缩短句子）' : ''}` : ''}`,
        }]
      },
    },
    async execute(args) {
      const a = args && typeof args === 'object' ? args : {}
      const text = String(a.text || '').trim()
      if (!text) return { ok: false, error: 'text 不能为空' }
      if (text.length > 200) return { ok: false, error: `太长了（${text.length} / 200）` }

      const width = Number(a.width) || 1920
      const height = Number(a.height) || 1080
      const r = toSVG({
        text,
        sub: a.sub || '',
        bg: a.bg || '#f0e9dd',
        fg: a.fg || '#1e1e2a',
        accent: a.accent || '#c0392b',
        width,
        height,
        base: Number(a.base) || 104,
        maxLines: Number(a.maxLines) || 3,
      })

      let base = String(a.out || '').trim()
      if (!base) return { ok: false, error: 'out 不能为空' }
      if (/\.svg$/i.test(base)) base = base.slice(0, -4)
      if (/\.png$/i.test(base)) base = base.slice(0, -4)
      const svgPath = `${base}.svg`
      const pngPath = `${base}.png`
      mkdirSync(path.dirname(svgPath), { recursive: true })
      writeFileSync(svgPath, r.svg, 'utf8')

      const layout = {
        lines: r.lines,
        lineCount: r.lines.length,
        size: r.size,
        widestPx: Math.round(r.widest),
      }
      if (a.displayWidth) {
        const dw = Number(a.displayWidth) || 320
        layout.thumb = { width: dw, px: Math.round(r.size * dw / width) }
      }

      const out = { ok: true, svg: svgPath, layout }
      if (a.png !== false) {
        const rz = await rasterize(r.svg, pngPath, width, height)
        if (rz.ok) out.png = pngPath
        else out.warning = rz.error
      }
      return out
    },
  })

  ctx.tools.register({
    name: 'card_check',
    description: '只做可读性检查，不生成文件：给定一句话和它最小会在多宽的屏幕上显示，报出字号、行数、那时的字高，以及会不会糊。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['text'],
      properties: {
        text: { type: 'string', description: '要检查的句子。' },
        width: { type: 'number', description: '画布宽，默认 1920。' },
        displayWidth: { type: 'number', description: '最小显示宽度，默认 320（B站手机缩图）。' },
        base: { type: 'number', description: '基准字号，默认 104。' },
        maxLines: { type: 'number', description: '最多几行，默认 3。' },
      },
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_a, v) => {
        const o = v && typeof v === 'object' ? v : {}
        if (!o.ok) return [{ type: 'text', text: String(o.error || '检查失败') }]
        const warn = o.thumbPx < 11 ? '⚠ 缩图下偏小' : '✓ 缩图下可读'
        return [{
          type: 'text',
          text: `${o.lineCount} 行 · 字号 ${o.size}px\n${o.lines.map((s, i) => `  ${i + 1}. ${s}`).join('\n')}\n缩到 ${o.displayWidth}px 时字高约 ${o.thumbPx}px —— ${warn}`,
        }]
      },
    },
    async execute(args) {
      const a = args && typeof args === 'object' ? args : {}
      const text = String(a.text || '').trim()
      if (!text) return { ok: false, error: 'text 不能为空' }
      const width = Number(a.width) || 1920
      const dw = Number(a.displayWidth) || 320
      const r = fit(text, { width, base: Number(a.base) || 104, maxLines: Number(a.maxLines) || 3 })
      return {
        ok: true,
        lines: r.lines,
        lineCount: r.lines.length,
        size: r.size,
        displayWidth: dw,
        thumbPx: Math.round(r.size * dw / width),
      }
    },
  })

  log('ready')
}
