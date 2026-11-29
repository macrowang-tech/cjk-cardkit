/**
 * doc.js —— 图层的 SVG 渲染
 *
 * 一张卡 = 底色 + 若干图层。图层有三种：
 *   text   文字（会均衡折行、行首禁则）
 *   image  图片（data URI，可以是上传的，也可以是生成的）
 *   icon   线稿（参数化：线宽、圆角、抖动量、镜像）
 *
 * 坐标一律用 0~1 的相对值（x、y 是中心点），这样换画布尺寸不用重算。
 */

// ---------------------------------------------------------------- 文字排版

const NO_START = new Set([
  ...'，。、；：！？）」』》〉】〕…—·～',
  ...'的了是在和就也都很而但却还又与或被把从向对给吗呢吧着过么啊嘛'
])
const NO_END = new Set([...'（「『《〈【〔'])
const PUNCT = new Set([...'，。、；：！？…—·'])

export function charEm(ch) {
  const c = ch.codePointAt(0)
  if (c >= 0x3000 && c <= 0x9fff) return 1.0
  if (c >= 0xff00 && c <= 0xffef) return 1.0
  if (ch === ' ') return 0.28
  if (/[0-9]/.test(ch)) return 0.55
  if (/[A-Za-z]/.test(ch)) return 0.55
  return 0.5
}

export const widthOf = (s) => [...s].reduce((a, ch) => a + charEm(ch), 0)

export function wrap(text, maxEm) {
  const chars = [...String(text).replace(/\s+/g, ' ').trim()]
  if (!chars.length) return []
  const total = chars.reduce((a, ch) => a + charEm(ch), 0)
  const nLines = Math.max(1, Math.ceil(total / maxEm))
  const target = nLines === 1 ? maxEm : (total / nLines) * 1.06

  const lines = []
  let cur = ''
  let pending = false
  let i = 0
  while (i < chars.length) {
    const ch = chars[i]
    if (pending) {
      if (NO_START.has(ch)) { cur += ch; i += 1; continue }
      lines.push(cur); cur = ''; pending = false
      continue
    }
    if (cur && widthOf(cur + ch) > target) {
      let j = i
      while (j < chars.length && j < i + 3 && !PUNCT.has(chars[j])) j += 1
      if (j < chars.length && PUNCT.has(chars[j]) && j - i <= 2) {
        cur += chars.slice(i, j + 1).join('')
        i = j + 1
        lines.push(cur); cur = ''
        continue
      }
      if (NO_START.has(ch)) { cur += ch; i += 1; pending = true; continue }
      if (NO_END.has(cur[cur.length - 1])) {
        const moved = cur[cur.length - 1]
        cur = cur.slice(0, -1)
        lines.push(cur)
        cur = moved
        continue
      }
      lines.push(cur); cur = ''
      continue
    }
    cur += ch
    i += 1
  }
  if (cur) lines.push(cur)
  return lines
}

export function fit(text, { maxW = 1600, base = 104, maxLines = 3 } = {}) {
  let size = base
  let lines = []
  for (let i = 0; i < 12; i += 1) {
    lines = wrap(text, maxW / size)
    const tooWide = lines.some((l) => widthOf(l) * size > maxW + size * 0.5)
    if (lines.length <= maxLines && !tooWide) break
    size = Math.round(size * 0.92)
    if (size < 28) break
  }
  return { lines, size }
}

const esc = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const FONT = '"Microsoft YaHei","Noto Sans SC","PingFang SC","Source Han Sans SC",sans-serif'

// ---------------------------------------------------------------- 线稿

/** 确定性随机（同一个 seed 永远给同一张图） */
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a += 0x6d2b79f5
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 给折线加抖动 —— 这就是「手绘感」的来源 */
function jitterPoly(pts, amt, r) {
  if (!amt) return pts
  return pts.map(([x, y]) => [x + (r() - 0.5) * 2 * amt, y + (r() - 0.5) * 2 * amt])
}

const pathOf = (pts, close) => 'M' + pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L') + (close ? 'Z' : '')

/**
 * 画一个线稿图层。
 * 单位框 0..1，中心 0.5；参数：kind / size(像素宽) / stroke / strokeWidth / wobble / flip
 */
export function iconSVG(layer) {
  const {
    kind = 'butterfly', x = 0.5, y = 0.5, size = 260,
    stroke = '#1e1e2a', strokeWidth = 4, wobble = 0.0, flip = false,
  } = layer
  // 一律画在 1000 单位框的正中；真正的落点由 buildSVG 的 translate 决定
  const cx = 500
  const cy = 500
  const s = size / 2
  const r = rng(Math.round((kind.length * 7919 + size * 31 + wobble * 1000) | 0) || 1)
  const amp = (wobble || 0) * s * 0.06

  const P = (ux, uy) => {
    const dx = (ux - 0.5) * 2 * s * (flip ? -1 : 1)
    const dy = (uy - 0.5) * 2 * s
    return [cx + dx, cy + dy]
  }
  const line = (pts, close = false) => {
    const j = jitterPoly(pts.map(([a, b]) => P(a, b)), amp, r)
    return `<path d="${pathOf(j, close)}" fill="none" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round"/>`
  }
  const circle = (ux, uy, rad, fill = false) => {
    const [px, py] = P(ux, uy)
    const rr = rad * 2 * s
    return `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${rr.toFixed(1)}" fill="${fill ? stroke : 'none'}" stroke="${stroke}" stroke-width="${strokeWidth}"/>`
  }

  const out = []

  if (kind === 'butterfly') {
    out.push(line([[0.50, 0.30], [0.50, 0.74]]))                 // 身体
    out.push(circle(0.50, 0.27, 0.022, true))                     // 头
    out.push(line([[0.50, 0.25], [0.36, 0.06]]))                  // 触角
    out.push(line([[0.50, 0.25], [0.64, 0.06]]))
    for (const sd of [-1, 1]) {
      out.push(line([[0.50, 0.40], [0.50 + sd * 0.30, 0.16], [0.50 + sd * 0.46, 0.32],
        [0.50 + sd * 0.36, 0.50], [0.50 + sd * 0.10, 0.50]], true))          // 上翅
      out.push(line([[0.50 + sd * 0.08, 0.54], [0.50 + sd * 0.34, 0.52],
        [0.50 + sd * 0.38, 0.70], [0.50 + sd * 0.18, 0.78],
        [0.50 + sd * 0.08, 0.66]], true))                                    // 下翅
      out.push(line([[0.50 + sd * 0.10, 0.46], [0.50 + sd * 0.34, 0.28]]))   // 翅纹
    }
  } else if (kind === 'moon') {
    out.push(line([[0.58, 0.12], [0.36, 0.20], [0.24, 0.42], [0.28, 0.66], [0.46, 0.84], [0.66, 0.80]]))
    out.push(line([[0.56, 0.22], [0.40, 0.32], [0.34, 0.52], [0.42, 0.72], [0.58, 0.78]]))
    for (const [sx, sy, sr] of [[0.76, 0.24, 0.030], [0.82, 0.46, 0.020], [0.70, 0.60, 0.016]]) {
      out.push(line([[sx - sr, sy], [sx + sr, sy]]))
      out.push(line([[sx, sy - sr], [sx, sy + sr]]))
    }
  } else if (kind === 'window') {
    out.push(line([[0.20, 0.14], [0.62, 0.14], [0.62, 0.86], [0.20, 0.86]], true))
    out.push(line([[0.41, 0.14], [0.41, 0.86]]))
    out.push(line([[0.20, 0.50], [0.62, 0.50]]))
    out.push(line([[0.62, 0.72], [0.90, 0.94]]))
    out.push(line([[0.62, 0.26], [0.84, 0.18]]))
  } else if (kind === 'page') {
    out.push(line([[0.26, 0.12], [0.64, 0.12], [0.76, 0.26], [0.76, 0.88], [0.26, 0.88]], true))
    out.push(line([[0.64, 0.12], [0.64, 0.26], [0.76, 0.26]]))
    out.push(line([[0.34, 0.46], [0.66, 0.46]]))
    out.push(line([[0.34, 0.58], [0.66, 0.58]]))
    out.push(line([[0.34, 0.70], [0.54, 0.70]]))
  } else if (kind === 'torn') {
    out.push(line([[0.16, 0.16], [0.44, 0.20], [0.46, 0.36], [0.42, 0.50], [0.46, 0.66],
      [0.44, 0.84], [0.16, 0.80]], true))
    out.push(line([[0.56, 0.22], [0.84, 0.16], [0.84, 0.80], [0.56, 0.86],
      [0.58, 0.68], [0.54, 0.52], [0.58, 0.36]], true))
  } else if (kind === 'mirror') {
    const paper = (x0, x1, y0, y1) => line([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], true)
    out.push(paper(0.16, 0.44, 0.14, 0.86))
    out.push(paper(0.56, 0.84, 0.20, 0.92))
    out.push(`<text x="${P(0.30, 0.50)[0]}" y="${P(0.30, 0.50)[1]}" text-anchor="middle" dominant-baseline="central" font-family='${FONT}' font-weight="700" font-size="${(s * 0.50).toFixed(0)}" fill="${stroke}">夢</text>`)
    out.push(`<text x="${P(0.70, 0.56)[0]}" y="${P(0.70, 0.56)[1]}" text-anchor="middle" dominant-baseline="central" font-family='${FONT}' font-weight="700" font-size="${(s * 0.50).toFixed(0)}" fill="${stroke}" transform="scale(-1,1)" transform-origin="${P(0.70, 0.56)[0]} ${P(0.70, 0.56)[1]}">夢</text>`)
    out.push(line([[0.50, 0.06], [0.50, 0.94]]))
  } else if (kind === 'paper-half') {
    // 一张对折的纸，摊开了一半。
    // 两片纸在中缝相接，左边立得比较直、右边摊得比较平 —— 那个不对称就是"开了但没全开"。
    // 2026-11-22 第一版画错了：右边那半像一片盖子上翻、纸上又加了两条横线，
    //   结果读成「钱包」。这一版去掉横线，只留两片纸和中间那道折痕。
    out.push(line([[0.44, 0.14], [0.20, 0.24], [0.20, 0.94], [0.44, 0.84]], true))   // 立着那半
    out.push(line([[0.44, 0.14], [0.80, 0.08], [0.80, 0.72], [0.44, 0.84]], true))   // 摊平那半
    out.push(line([[0.44, 0.14], [0.44, 0.84]]))                                     // 折痕
    out.push(line([[0.80, 0.08], [0.80, 0.72]]))                                     // 纸的右缘（薄，不画厚度）
    // 纸上的字：只画在**摊开的那半**，立着的那半留白。
    // 这不是装饰 —— 摊开的部分有字，没摊开的部分是空的。就是这一集的意思。
    for (const k of [0.30, 0.48, 0.66]) {
      out.push(line([[0.50, 0.13 + 0.69 * k], [0.74, 0.09 + 0.65 * k]]))
    }
  } else if (kind === 'pen-down') {
    // 一支搁下的笔（Day 6 的象征物）。
    // Day 4 撕开又接上的纸 · Day 5 对折摊开一半的纸 · 这一集纸是**空的**，笔搁着。
    // 笔尖朝左、横躺 —— 不是"正在写"，是"放下了"。
    // 第一版画胖了（笔身高 18%），读成电池或翻开的书；真实钢笔的笔身只有 5% 高。
    out.push(line([[0.20, 0.565], [0.82, 0.565]]))                                     // 纸的边缘（贴着笔，不是下划线）
    out.push(line([[0.32, 0.455], [0.86, 0.455], [0.86, 0.505], [0.32, 0.505]], true)) // 笔身（细长）
    out.push(line([[0.32, 0.455], [0.13, 0.480], [0.32, 0.505]], true))                // 笔尖（锥，收到一个点）
    out.push(line([[0.66, 0.455], [0.66, 0.505]]))                                     // 笔杆接缝
    out.push(line([[0.74, 0.455], [0.74, 0.432], [0.84, 0.432], [0.84, 0.455]]))       // 笔夹（贴笔身，不是浮着）
    out.push(circle(0.142, 0.480, 0.010))                                              // 笔尖的球
  } else if (kind === 'tank') {
    out.push(line([[0.16, 0.30], [0.84, 0.30], [0.84, 0.78], [0.16, 0.78]], true))
    out.push(line([[0.16, 0.44], [0.84, 0.44]]))
    out.push(`<ellipse cx="${P(0.44, 0.60)[0]}" cy="${P(0.44, 0.60)[1]}" rx="${(s * 0.20).toFixed(1)}" ry="${(s * 0.10).toFixed(1)}" fill="none" stroke="${stroke}" stroke-width="${strokeWidth}"/>`)
    out.push(circle(0.72, 0.36, 0.030))
    out.push(circle(0.80, 0.26, 0.020))
  } else if (kind === 'dandelion') {
    for (let k = 0; k < 24; k += 1) {
      const a = (Math.PI * 2 * k) / 24
      const x1 = 0.50 + Math.cos(a) * 0.06
      const y1 = 0.34 + Math.sin(a) * 0.06
      const x2 = 0.50 + Math.cos(a) * 0.22
      const y2 = 0.34 + Math.sin(a) * 0.22
      out.push(line([[x1, y1], [x2, y2]]))
    }
    out.push(circle(0.50, 0.34, 0.035, true))
    out.push(line([[0.50, 0.54], [0.48, 0.90]]))
  } else if (kind === 'sunflower') {
    for (let k = 0; k < 12; k += 1) {
      const a = (Math.PI * 2 * k) / 12
      out.push(circle(0.50 + Math.cos(a) * 0.26, 0.44 + Math.sin(a) * 0.26, 0.060))
    }
    out.push(circle(0.50, 0.44, 0.12))
    out.push(line([[0.50, 0.56], [0.52, 0.92]]))
  } else if (kind === 'tree') {
    out.push(line([[0.50, 0.92], [0.50, 0.34]]))
    for (const [ay, ex, ey] of [[0.40, -0.30, 0.16], [0.42, 0.30, 0.16],
      [0.30, -0.20, 0.06], [0.32, 0.20, 0.06]]) {
      out.push(line([[0.50, ay], [0.50 + ex, ey]]))
    }
  }

  return out.join('')
}

// ---------------------------------------------------------------- 整张卡

const legacyDoc = (o) => ({
  width: o.width || 1920,
  height: o.height || 1080,
  bg: o.bg || '#f0e9dd',
  layers: [
    {
      id: 't', type: 'text', text: o.text || '', sub: o.sub || '',
      x: 0.5, y: 0.5, color: o.fg || '#1e1e2a', size: o.base || 104,
      maxLines: o.maxLines || 3, rule: o.rule !== false, ruleColor: o.accent || '#c0392b',
      maxW: o.maxW || 0.82,
    },
  ],
})

export function buildSVG(doc) {
  const { width = 1920, height = 1080, bg = '#f0e9dd', layers = [] } = doc || {}
  const mapX = (v) => v * width
  const mapY = (v) => v * height

  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="${width}" height="${height}" fill="${esc(bg)}"/>`,
  ]
  // 每一层的边界框（0~1）—— 前端靠它做「点哪块选哪层」
  const bounds = {}
  const put = (id, x0, y0, x1, y1, padPx = 6) => {
    bounds[id] = {
      x0: Math.max(0, (Math.min(x0, x1) - padPx) / width),
      y0: Math.max(0, (Math.min(y0, y1) - padPx) / height),
      x1: Math.min(1, (Math.max(x0, x1) + padPx) / width),
      y1: Math.min(1, (Math.max(y0, y1) + padPx) / height),
    }
  }

  for (const L of layers) {
    if (!L || L.hidden) continue

    if (L.type === 'image' && L.src) {
      const w = (L.w || 0.3) * width
      const h = w * (L.aspect || 1)
      const cx = mapX(L.x ?? 0.5)
      const cy = mapY(L.y ?? 0.5)
      const rot = L.rotate || 0
      const op = L.opacity == null ? 1 : L.opacity
      put(L.id, cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2)
      parts.push(`<image href="${L.src}" x="${(cx - w / 2).toFixed(1)}" y="${(cy - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" opacity="${op}" preserveAspectRatio="xMidYMid meet"${rot ? ` transform="rotate(${rot} ${cx.toFixed(1)} ${cy.toFixed(1)})"` : ''}/>`)
      continue
    }

    if (L.type === 'icon') {
      const sub = iconSVG({
        ...L,
        x: L.x ?? 0.5, y: L.y ?? 0.5,
        size: (L.size ?? 0.14) * width,
      })
      const halfI = ((L.size ?? 0.14) * width) / 2
      put(L.id, mapX(L.x ?? 0.5) - halfI, mapY(L.y ?? 0.5) - halfI,
        mapX(L.x ?? 0.5) + halfI, mapY(L.y ?? 0.5) + halfI, 10)
      // iconSVG 内部用的是 1000 单位框，缩回真实画布
      parts.push(`<g transform="translate(${(mapX(L.x ?? 0.5) - 500).toFixed(1)},${(mapY(L.y ?? 0.5) - 500).toFixed(1)})">${sub}</g>`)
      continue
    }

    if (L.type === 'text') {
      const maxW = (L.maxW || 0.82) * width
      const { lines, size } = fit(L.text || '', { maxW, base: L.size || 104, maxLines: L.maxLines || 3 })
      const lh = Math.round(size * 1.58)
      const blockH = lh * lines.length
      const top = mapY(L.y ?? 0.5) - blockH / 2
      const cx = mapX(L.x ?? 0.5)
      const color = L.color || '#1e1e2a'
      const alpha = L.opacity == null ? 1 : L.opacity

      parts.push(`<g font-family='${FONT}' font-weight="700" text-anchor="middle" fill="${esc(color)}" opacity="${alpha}">`)
      lines.forEach((ln, i) => {
        parts.push(`<text x="${cx.toFixed(1)}" y="${(top + lh * i + size * 0.86).toFixed(1)}" font-size="${size}">${esc(ln)}</text>`)
      })
      parts.push('</g>')

      const widest = Math.max(...lines.map((l) => widthOf(l))) * size
      put(L.id, cx - widest / 2, top, cx + widest / 2, top + blockH + (L.rule ? 96 : 40))
      if (L.rule) {
        const rw = Math.max(96, Math.min(300, widest * 0.42))
        const ry = top + blockH + 18
        parts.push(`<rect x="${(cx - rw / 2).toFixed(1)}" y="${ry.toFixed(1)}" width="${rw.toFixed(1)}" height="8" fill="${esc(L.ruleColor || '#c0392b')}"/>`)
      }
      if (L.sub) {
        const sy = top + blockH + (L.rule ? 74 : 30)
        parts.push(`<text x="${cx.toFixed(1)}" y="${sy.toFixed(1)}" text-anchor="middle" font-family='${FONT}' font-weight="700" font-size="${Math.round(size * 0.40)}" fill="${esc(color)}" opacity="0.72">${esc(L.sub)}</text>`)
      }
    }
  }

  parts.push('</svg>')
  return { svg: parts.join('\n'), layers: layers.length, bounds }
}

export { legacyDoc }
