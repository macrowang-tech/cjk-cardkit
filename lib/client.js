// cjk-cardkit —— 网页半边（图层面板）
//
// 一张卡 = 底色 + 图层。图层三种：文字 / 图片 / 线稿。
// 预览走宿主 /dsh-cjk/svg（跟导出一模一样），所以「看到的」就是「导出的」。

window.__ModuleLoader__.load({
  id: 'cjk-cardkit',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports

    const React = require('react')
    const inject = ['slots']
    const h = React.createElement

    const B = '/dsh-cjk'
    const KEY = 'cjk-cardkit'

    const ICON_KINDS = [
      ['butterfly', '蝴蝶'], ['moon', '月'], ['window', '窗'], ['page', '纸页'],
      ['torn', '撕纸'], ['mirror', '镜像之梦'], ['tank', '鱼缸'],
      ['dandelion', '蒲公英'], ['sunflower', '向日葵'], ['tree', '树'],
    ]

    let seq = 0
    const nid = (p) => `${p}${++seq}`

    const initDoc = () => ({
      width: 1920, height: 1080, bg: '#f0e9dd',
      layers: [
        { id: nid('t'), type: 'text', text: '不相反。你怕它变成别人的，我怕它一个人待着。',
          x: 0.5, y: 0.42, size: 100, color: '#1e1e2a', maxLines: 2, rule: true,
          ruleColor: '#c0392b', sub: '问题鱼缸 · 第 2 号', maxW: 0.82 },
      ],
    })

    const S = {
      wrap: { height: '100%', overflowY: 'auto', padding: '12px 12px 30px', fontSize: 12, lineHeight: 1.6 },
      label: { fontSize: 11, opacity: 0.72, marginBottom: 4 },
      ta: { width: '100%', boxSizing: 'border-box', resize: 'vertical', minHeight: 56, padding: '7px 9px',
            borderRadius: 8, border: '1px solid rgba(0,0,0,.14)', background: 'rgba(255,255,255,.72)',
            font: 'inherit', fontSize: 12, lineHeight: 1.55, color: '#1e1e2a', outline: 'none' },
      inp: { width: '100%', boxSizing: 'border-box', padding: '6px 9px', borderRadius: 8,
             border: '1px solid rgba(0,0,0,.14)', background: 'rgba(255,255,255,.72)',
             font: 'inherit', fontSize: 12, color: '#1e1e2a', outline: 'none' },
      num: { width: 54, boxSizing: 'border-box', padding: '4px 6px', borderRadius: 7, textAlign: 'center',
             border: '1px solid rgba(0,0,0,.14)', background: 'rgba(255,255,255,.72)',
             font: 'inherit', fontSize: 12, color: '#1e1e2a', outline: 'none' },
      row: { display: 'flex', gap: 6, alignItems: 'center' },
      swatch: { width: 28, height: 24, padding: 0, borderRadius: 6, cursor: 'pointer',
                border: '1px solid rgba(0,0,0,.18)', background: 'none' },
      btn: { flex: 1, padding: '7px 8px', borderRadius: 8, cursor: 'pointer',
             border: '1px solid rgba(0,0,0,.16)', background: 'rgba(255,255,255,.8)',
             font: 'inherit', fontSize: 12, color: '#1e1e2a' },
      btnMain: { flex: 1, padding: '7px 8px', borderRadius: 8, cursor: 'pointer',
                 border: '1px solid rgba(192,57,43,.4)', background: 'rgba(192,57,43,.1)',
                 font: 'inherit', fontSize: 12, color: '#a5311f', fontWeight: 600 },
      card: { display: 'flex', alignItems: 'center', gap: 6, padding: '6px 8px', marginBottom: 4,
              borderRadius: 8, border: '1px solid rgba(0,0,0,.1)', background: 'rgba(255,255,255,.5)',
              cursor: 'pointer' },
      cardOn: { display: 'flex', alignItems: 'center', gap: 6, padding: '6px 8px', marginBottom: 4,
                borderRadius: 8, border: '1px solid rgba(192,57,43,.45)', background: 'rgba(192,57,43,.07)',
                cursor: 'pointer' },
    }

    const KIND_LABEL = { text: '文字', image: '图片', icon: '线稿' }


    // ---------------------------------------------------------------- 绘画画布
    // 电绘板的压感浏览器直接给（pointerType === 'pen' 时有真值），
    // 滑鼠恒为 0.5 —— 所以不是笔就按固定粗细画。
    function Drawing({ onDone, onCancel }) {
      const ref = React.useRef(null)
      const wrap = React.useRef(null)
      const strokes = React.useRef([])
      const cur = React.useRef(null)
      const [color, setColor] = React.useState('#1e1e2a')
      const [width, setWidth] = React.useState(6)
      const [eraser, setEraser] = React.useState(false)
      const [, bump] = React.useReducer((x) => x + 1, 0)

      const ctxOf = () => {
        const c = ref.current
        return c ? c.getContext('2d') : null
      }

      const redraw = () => {
        const c = ref.current
        const g = ctxOf()
        if (!c || !g) return
        g.clearRect(0, 0, c.width, c.height)
        for (const st of strokes.current) {
          paint(g, st)
        }
      }

      const paint = (g, st, onlyLast) => {
        if (!st.pts.length) return
        g.save()
        g.lineCap = 'round'
        g.lineJoin = 'round'
        g.globalCompositeOperation = st.erase ? 'destination-out' : 'source-over'
        g.strokeStyle = st.color
        const pts = st.pts
        const from = onlyLast ? Math.max(1, pts.length - 1) : 1
        for (let i = from; i < pts.length; i += 1) {
          const a = pts[i - 1]
          const b = pts[i]
          g.beginPath()
          g.lineWidth = Math.max(0.6, st.width * (b.p || 1))
          g.moveTo(a.x, a.y)
          g.lineTo(b.x, b.y)
          g.stroke()
        }
        if (pts.length === 1) {
          const a = pts[0]
          g.beginPath()
          g.fillStyle = st.color
          g.arc(a.x, a.y, Math.max(0.4, (st.width * (a.p || 1)) / 2), 0, Math.PI * 2)
          g.fill()
        }
        g.restore()
      }

      React.useEffect(() => {
        const c = ref.current
        if (!c) return
        const dpr = window.devicePixelRatio || 1
        const box = c.getBoundingClientRect()
        c.width = Math.round(box.width * dpr)
        c.height = Math.round(box.height * dpr)
        const g = c.getContext('2d')
        g.scale(dpr, dpr)
        strokes.current = []
        bump()
      }, [])

      const pos = (e) => {
        const c = ref.current
        const box = c.getBoundingClientRect()
        const dpr = window.devicePixelRatio || 1
        return {
          x: (e.clientX - box.left) * (c.width / box.width) / dpr,
          y: (e.clientY - box.top) * (c.height / box.height) / dpr,
        }
      }
      const press = (e) => (e.pointerType === 'pen' ? Math.max(0.12, e.pressure || 0.5) : 1)

      const down = (e) => {
        e.preventDefault()
        const p = pos(e)
        cur.current = { color, width, erase: eraser, pts: [{ ...p, p: press(e) }] }
        strokes.current.push(cur.current)
        paint(ctxOf(), cur.current)
        ref.current.setPointerCapture?.(e.pointerId)
      }
      const move = (e) => {
        if (!cur.current) return
        e.preventDefault()
        const p = pos(e)
        cur.current.pts.push({ ...p, p: press(e) })
        paint(ctxOf(), cur.current, true)
      }
      const up = () => { cur.current = null }

      const undo = () => { strokes.current.pop(); redraw() }
      const clear = () => { strokes.current = []; redraw() }

      const finish = () => {
        const c = ref.current
        if (!c) return
        onDone(c.toDataURL('image/png'))
      }

      return h('div', { ref: wrap, style: { position: 'absolute', inset: 0, padding: 10,
        background: '#fbf8f2', zIndex: 20, display: 'flex', flexDirection: 'column', gap: 8 } },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 11 } },
          h('span', { style: { opacity: 0.72 } }, '小画布'),
          h('span', { style: { marginLeft: 'auto', opacity: 0.45, fontSize: 10.5 } }, '笔支持压感'),
          h('span', { style: { cursor: 'pointer', opacity: 0.6, padding: '0 4px' }, onClick: onCancel }, '×'),
        ),
        h('div', {
          style: { position: 'relative', flex: '1 1 auto', minHeight: 0,
            borderRadius: 8, border: '1px solid rgba(0,0,0,.14)',
            background: 'repeating-conic-gradient(#eee 0% 25%, #fff 0% 50%) 50% / 14px 14px',
            overflow: 'hidden' },
        },
          h('canvas', {
            ref,
            style: { position: 'absolute', inset: 0, width: '100%', height: '100%', touchAction: 'none', cursor: 'crosshair' },
            onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up, onPointerLeave: up,
          }),
        ),
        h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', fontSize: 11 } },
          h('input', { type: 'color', value: color, style: { width: 30, height: 24, padding: 0, border: '1px solid rgba(0,0,0,.18)', borderRadius: 6, background: 'none', cursor: 'pointer' },
            onChange: (e) => setColor(e.target.value) }),
          h('input', { type: 'range', min: 1, max: 30, value: width, style: { flex: 1 },
            onChange: (e) => setWidth(Number(e.target.value)) }),
          h('span', { style: { width: 22, textAlign: 'right', opacity: 0.6 } }, String(width)),
          h('button', {
            style: { padding: '3px 8px', borderRadius: 6, cursor: 'pointer', font: 'inherit', fontSize: 11,
              border: '1px solid rgba(0,0,0,.16)', background: eraser ? 'rgba(192,57,43,.12)' : 'rgba(255,255,255,.8)' },
            onClick: () => setEraser(!eraser),
          }, '橡皮'),
        ),
        h('div', { style: { display: 'flex', gap: 6 } },
          h('button', { style: S2.btn, onClick: undo }, '撤销'),
          h('button', { style: S2.btn, onClick: clear }, '清空'),
          h('button', { style: S2.btn, onClick: () => {
            const c = ref.current
            if (!c) return
            const a = document.createElement('a')
            a.href = c.toDataURL('image/png')
            a.download = 'draw-' + Date.now() + '.png'
            a.click()
          } }, '存 PNG'),
          h('button', { style: S2.btnMain, onClick: finish }, '放上卡片'),
        ),
      )
    }

    const S2 = {
      btn: { flex: 1, padding: '6px 8px', borderRadius: 8, cursor: 'pointer',
        border: '1px solid rgba(0,0,0,.16)', background: 'rgba(255,255,255,.8)', font: 'inherit', fontSize: 11 },
      btnMain: { flex: 1, padding: '6px 8px', borderRadius: 8, cursor: 'pointer', fontWeight: 600,
        border: '1px solid rgba(192,57,43,.4)', background: 'rgba(192,57,43,.1)', color: '#a5311f', font: 'inherit', fontSize: 11 },
    }

    function Panel() {
      const [doc, setDoc] = React.useState(() => {
        try {
          const raw = localStorage.getItem('cjk-cardkit:doc')
          if (raw) {
            const d = JSON.parse(raw)
            if (d && Array.isArray(d.layers) && d.layers.length) {
              // 把 seq 推到已有 id 之后，避免新图层撞号
              for (const l of d.layers) {
                const m = /(\d+)$/.exec(String(l.id || ''))
                if (m) seq = Math.max(seq, Number(m[1]))
              }
              return d
            }
          }
        } catch { /* 坏了就当没有 */ }
        return initDoc()
      })
      const [sel, setSel] = React.useState(doc.layers[0].id)
      const [svg, setSvg] = React.useState('')
      const [bounds, setBounds] = React.useState({})
      const [err, setErr] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [drawMode, setDrawMode] = React.useState(false)
      const [note, setNote] = React.useState('')
      const timer = React.useRef(0)
      const boxRef = React.useRef(null)
      const drag = React.useRef(null)

      // 预览（节流 120ms）
      React.useEffect(() => {
        const t = (timer.current = setTimeout(async () => {
          try {
            const r = await fetch(B + '/svg', {
              method: 'POST', headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ doc }),
            }).then((x) => x.json())
            if (r && r.ok) { setSvg(r.svg); setBounds(r.bounds || {}); setErr('') } else setErr((r && r.error) || '预览失败')
          } catch (e) { setErr(String((e && e.message) || e)) }
        }, 120))
        return () => clearTimeout(t)
      }, [doc])

      // 自动存到 localStorage —— 刷新页面不会把排好的卡弄丢
      React.useEffect(() => {
        try { localStorage.setItem('cjk-cardkit:doc', JSON.stringify(doc)) }
        catch { /* 图片太大写不进去就算了，内存里还在 */ }
      }, [doc])

      const cur = doc.layers.find((l) => l.id === sel) || null

      const patchDoc = (p) => setDoc((d) => ({ ...d, ...p }))
      const patchLayer = (id, p) => setDoc((d) => ({
        ...d, layers: d.layers.map((l) => (l.id === id ? { ...l, ...p } : l)),
      }))
      const removeLayer = (id) => setDoc((d) => ({ ...d, layers: d.layers.filter((l) => l.id !== id) }))
      const moveLayer = (id, dir) => setDoc((d) => {
        const i = d.layers.findIndex((l) => l.id === id)
        const j = i + dir
        if (i < 0 || j < 0 || j >= d.layers.length) return d
        const next = d.layers.slice()
        const [x] = next.splice(i, 1)
        next.splice(j, 0, x)
        return { ...d, layers: next }
      })

      const addText = () => {
        const l = { id: nid('t'), type: 'text', text: '新的一句话', x: 0.5, y: 0.5, size: 90,
          color: '#1e1e2a', maxLines: 2, rule: true, ruleColor: '#c0392b', sub: '', maxW: 0.82 }
        setDoc((d) => ({ ...d, layers: [...d.layers, l] }))
        setSel(l.id)
      }
      const addIcon = () => {
        const l = { id: nid('i'), type: 'icon', kind: 'butterfly', x: 0.82, y: 0.8,
          size: 0.13, stroke: '#1e1e2a', strokeWidth: 4, wobble: 0.25, flip: false }
        setDoc((d) => ({ ...d, layers: [...d.layers, l] }))
        setSel(l.id)
      }

      // 上传图片（视频取第一帧）
      const addMedia = async (file) => {
        if (!file) return
        try {
          const isVideo = /^video\//.test(file.type)
          const isImage = /^image\//.test(file.type)
          if (!isVideo && !isImage) { setErr('只收图片或视频'); return }
          const url = URL.createObjectURL(file)
          let dataUrl = ''
          let aspect = 1
          if (isImage) {
            const im = await new Promise((res, rej) => {
              const i = new Image()
              i.onload = () => res(i)
              i.onerror = rej
              i.src = url
            })
            aspect = im.height / im.width
            dataUrl = url
          } else {
            const v = await new Promise((res, rej) => {
              const vid = document.createElement('video')
              vid.muted = true
              vid.preload = 'auto'
              vid.onloadeddata = () => res(vid)
              vid.onerror = rej
              vid.src = url
            })
            v.currentTime = Math.min(0.1, (v.duration || 1) * 0.1)
            await new Promise((res) => { v.onseeked = () => res() })
            const cv = document.createElement('canvas')
            cv.width = v.videoWidth || 1280
            cv.height = v.videoHeight || 720
            cv.getContext('2d').drawImage(v, 0, 0)
            aspect = cv.height / cv.width
            dataUrl = cv.toDataURL('image/png')
          }
          const l = { id: nid('m'), type: 'image', src: dataUrl, x: 0.5, y: 0.5,
            w: 0.4, aspect, opacity: 1, rotate: 0 }
          setDoc((d) => ({ ...d, layers: [...d.layers, l] }))
          setSel(l.id)
          setErr('')
        } catch (e) { setErr('读取失败：' + String((e && e.message) || e)) }
      }

      // 在预览上拖动选中图层
      // 点画面 → 选中那一层；拖动只动它
      const onDown = (e) => {
        const box = boxRef.current && boxRef.current.getBoundingClientRect()
        if (!box) return
        const nx = (e.clientX - box.left) / box.width
        const ny = (e.clientY - box.top) / box.height

        // 从上往下找第一个命中（后加的在上）
        let hit = null
        for (let i = doc.layers.length - 1; i >= 0; i -= 1) {
          const l = doc.layers[i]
          if (l.hidden) continue
          const b = bounds[l.id]
          if (b && nx >= b.x0 && nx <= b.x1 && ny >= b.y0 && ny <= b.y1) { hit = l; break }
        }
        const target = hit || (cur && !cur.hidden ? cur : null)
        if (!target) return
        if (hit && hit.id !== sel) setSel(hit.id)

        drag.current = {
          id: target.id, x0: e.clientX, y0: e.clientY,
          lx: target.x ?? 0.5, ly: target.y ?? 0.5,
          w: box.width, h: box.height,
        }
        e.currentTarget.setPointerCapture?.(e.pointerId)
      }
      const onMove = (e) => {
        const d = drag.current
        if (!d) return
        const nx = Math.min(1, Math.max(0, d.lx + (e.clientX - d.x0) / d.w))
        const ny = Math.min(1, Math.max(0, d.ly + (e.clientY - d.y0) / d.h))
        patchLayer(d.id, { x: +nx.toFixed(3), y: +ny.toFixed(3) })
      }
      const onUp = () => { drag.current = null }

      const maxText = doc.layers.filter((l) => l.type === 'text').reduce((a, l) => Math.max(a, l.size || 0), 0)
      const thumb = maxText ? Math.round((maxText * 320) / (doc.width || 1920)) : 0

      const saveToDisk = async () => {
        try {
          const r = await fetch(B + '/save', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ doc, name: 'latest' }),
          }).then((x) => x.json())
          if (r && r.ok) setNote('已存到 ' + r.path)
          else setNote('存档失败：' + ((r && r.error) || '?'))
        } catch (e) { setNote('存档失败：' + String((e && e.message) || e)) }
      }

      const loadFromDisk = async () => {
        try {
          const r = await fetch(B + '/load', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name: 'latest' }),
          }).then((x) => x.json())
          if (r && r.ok && r.doc) {
            setDoc(r.doc)
            setSel((r.doc.layers[0] && r.doc.layers[0].id) || '')
            setNote('已读回（' + String(r.savedAt || '').slice(0, 16).replace('T', ' ') + '）')
          } else setNote('还没有存过')
        } catch (e) { setNote('读档失败：' + String((e && e.message) || e)) }
      }

      const exportPng = async () => {
        setBusy(true)
        try {
          const res = await fetch(B + '/png', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ doc }),
          })
          if (!res.ok) { setErr('导出失败：' + res.status); return }
          const blob = await res.blob()
          const url = URL.createObjectURL(blob)
          const a = document.createElement('a')
          a.href = url
          a.download = 'card-' + Date.now() + '.png'
          a.click()
          setTimeout(() => URL.revokeObjectURL(url), 4000)
        } catch (e) { setErr(String((e && e.message) || e)) } finally { setBusy(false) }
      }

      // ---------------------------------------------------------------- 属性面板
      function Props() {
        if (!cur) return h('div', { style: { opacity: 0.72, fontSize: 11 } }, '选一个图层')
        const num = (k, label, min, max, step) => h('div', { style: { display: 'flex', alignItems: 'center', gap: 5 } },
          h('span', { style: { fontSize: 10.5, opacity: 0.72, minWidth: 34 } }, label),
          h('input', {
            type: 'range', min, max, step: step || 1, value: cur[k],
            style: { flex: 1 }, onChange: (e) => patchLayer(cur.id, { [k]: Number(e.target.value) }),
          }),
          h('span', { style: { fontSize: 10.5, opacity: 0.72, minWidth: 30, textAlign: 'right' } }, String(cur[k])),
        )

        if (cur.type === 'text') {
          return h('div', null,
            h('div', { style: S.label }, '台词'),
            h('textarea', { style: S.ta, rows: 3, value: cur.text, onChange: (e) => patchLayer(cur.id, { text: e.target.value }) }),
            h('div', { style: { ...S.label, marginTop: 8 } }, '小注'),
            h('input', { style: S.inp, value: cur.sub || '', onChange: (e) => patchLayer(cur.id, { sub: e.target.value }) }),
            h('div', { style: { height: 8 } }),
            num('size', '字号', 40, 180),
            num('maxLines', '行数', 1, 5),
            num('maxW', '宽度', 0.4, 1, 0.02),
            h('div', { style: { ...S.row, marginTop: 6 } },
              h('span', { style: { fontSize: 10.5, opacity: 0.5 } }, '字色'),
              h('input', { type: 'color', style: S.swatch, value: cur.color, onChange: (e) => patchLayer(cur.id, { color: e.target.value }) }),
              h('span', { style: { fontSize: 10.5, opacity: 0.5, marginLeft: 8 } }, '底线'),
              h('input', { type: 'color', style: S.swatch, value: cur.ruleColor || '#c0392b', onChange: (e) => patchLayer(cur.id, { ruleColor: e.target.value }) }),
              h('label', { style: { fontSize: 10.5, opacity: 0.72, marginLeft: 'auto' } },
                h('input', { type: 'checkbox', checked: cur.rule !== false, onChange: (e) => patchLayer(cur.id, { rule: e.target.checked }) }), ' 底线'),
            ),
          )
        }

        if (cur.type === 'image') {
          return h('div', null,
            num('w', '宽度', 0.05, 1.5, 0.01),
            num('opacity', '透明', 0.1, 1, 0.05),
            num('rotate', '角度', -180, 180, 1),
            h('div', { style: { fontSize: 10.5, opacity: 0.58, marginTop: 6 } },
              '图片本身不带文件名；换图请重新上传。'),
          )
        }

        if (cur.type === 'icon') {
          return h('div', null,
            h('select', {
              style: { ...S.inp, marginBottom: 8 },
              value: cur.kind,
              onChange: (e) => patchLayer(cur.id, { kind: e.target.value }),
            }, ICON_KINDS.map(([k, label]) => h('option', { key: k, value: k }, label))),
            num('size', '大小', 0.03, 0.5, 0.005),
            num('strokeWidth', '线宽', 1, 12),
            num('wobble', '手绘感', 0, 1, 0.05),
            h('div', { style: { ...S.row, marginTop: 6 } },
              h('span', { style: { fontSize: 10.5, opacity: 0.5 } }, '颜色'),
              h('input', { type: 'color', style: S.swatch, value: cur.stroke, onChange: (e) => patchLayer(cur.id, { stroke: e.target.value }) }),
              h('label', { style: { fontSize: 10.5, opacity: 0.72, marginLeft: 'auto' } },
                h('input', { type: 'checkbox', checked: !!cur.flip, onChange: (e) => patchLayer(cur.id, { flip: e.target.checked }) }), ' 镜像'),
            ),
          )
        }
        return null
      }

      return h('div', { style: S.wrap },

        // SVG 自带 width=1920 height=1080，不套 CSS 会按原尺寸画进小框——
        // 结果就是只看到左上角（字在正中，正好在框外）。所以这里必须把它压到框内。
        h('style', null, '.cjk-prevbox > svg{width:100%!important;height:100%!important;display:block}'),
        h('div', {
          ref: boxRef, className: 'cjk-prevbox',
          style: { position: 'relative', width: '100%', aspectRatio: '16 / 9', borderRadius: 8,
            overflow: 'hidden', border: '1px solid rgba(0,0,0,.1)', background: '#ddd',
            touchAction: 'none',
            // 拖动时浏览器会把扫过的文字反白选中 —— 那是原生选字，不是我们的选中框
            userSelect: 'none', WebkitUserSelect: 'none', cursor: 'move' },
          onPointerDown: onDown, onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: onUp,
          onDragStart: (e) => e.preventDefault(),
          dangerouslySetInnerHTML: { __html: svg },
        }),

        h('div', { style: { ...S.row, marginTop: 6, fontSize: 11, opacity: 0.72 } },
          h('span', null, `${doc.layers.length} 图层`),
          thumb ? h('span', {
            style: { marginLeft: 'auto', color: thumb >= 11 ? 'inherit' : '#a5311f' },
          }, `缩到 320px：${thumb}px ${thumb >= 11 ? '✓' : '⚠ 偏小'}`) : null,
        ),
        h('div', { style: { fontSize: 10, opacity: 0.58, marginTop: 2 } }, '在预览上拖动可以移动选中的图层'),
        err ? h('div', { style: { color: '#a5311f', fontSize: 11, marginTop: 4 } }, err) : null,

        h('div', { style: { ...S.row, marginTop: 12 } },
          h('button', { style: S.btn, onClick: addText }, '+ 文字'),
          h('button', { style: S.btn, onClick: addIcon }, '+ 线稿'),
          h('label', { style: { ...S.btn, textAlign: 'center', boxSizing: 'border-box' } },
            '+ 图片/视频',
            h('input', {
              type: 'file', accept: 'image/*,video/*', style: { display: 'none' },
              onChange: (e) => { addMedia(e.target.files && e.target.files[0]); e.target.value = '' },
            }),
          ),
        ),

        h('div', { style: { marginTop: 10 } },
          ...doc.layers.slice().reverse().map((l) => h('div', {
            key: l.id,
            style: l.id === sel ? S.cardOn : S.card,
            onClick: () => setSel(l.id),
          },
            h('span', { style: { fontSize: 10, opacity: 0.58, width: 34 } }, KIND_LABEL[l.type] || l.type),
            h('span', {
              style: { flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 11.5, color: '#1e1e2a' },
            }, l.type === 'text' ? (l.text || '（空）') : l.type === 'icon' ? (ICON_KINDS.find(([k]) => k === l.kind) || ['', l.kind])[1] : '图片'),
            h('span', {
              title: '上移', style: { cursor: 'pointer', opacity: 0.58, padding: '0 2px' },
              onClick: (e) => { e.stopPropagation(); moveLayer(l.id, 1) },
            }, '↑'),
            h('span', {
              title: '下移', style: { cursor: 'pointer', opacity: 0.58, padding: '0 2px' },
              onClick: (e) => { e.stopPropagation(); moveLayer(l.id, -1) },
            }, '↓'),
            h('span', {
              title: '隐藏', style: { cursor: 'pointer', opacity: 0.58, padding: '0 2px' },
              onClick: (e) => { e.stopPropagation(); patchLayer(l.id, { hidden: !l.hidden }) },
            }, l.hidden ? '○' : '●'),
            h('span', {
              title: '删除', style: { cursor: 'pointer', opacity: 0.58, padding: '0 2px' },
              onClick: (e) => { e.stopPropagation(); removeLayer(l.id) },
            }, '×'),
          )),
        ),

        h('div', { style: { marginTop: 12, paddingTop: 10, borderTop: '1px solid rgba(0,0,0,.08)' } },
          h('div', { style: { ...S.row, marginBottom: 8 } },
            h('span', { style: { fontSize: 10.5, opacity: 0.5 } }, '底色'),
            h('input', { type: 'color', style: S.swatch, value: doc.bg, onChange: (e) => patchDoc({ bg: e.target.value }) }),
          ),
          h('div', { style: { fontSize: 11, opacity: 0.72, marginBottom: 6 } }, '选中图层'),
          h(Props),
        ),

        h('div', { style: { ...S.row, marginTop: 8 } },
          h('button', { style: S.btn, onClick: () => setDrawMode(true) }, '+ 画一张'),
          h('button', { style: S.btn, onClick: saveToDisk }, '存档'),
          h('button', { style: S.btn, onClick: loadFromDisk }, '读档'),
        ),

        note ? h('div', { style: { fontSize: 10.5, opacity: 0.72, marginTop: 4, wordBreak: 'break-all' } }, note) : null,

        drawMode ? h(Drawing, {
          onCancel: () => setDrawMode(false),
          onDone: (src) => {
            const l = { id: nid('d'), type: 'image', src, x: 0.5, y: 0.5, w: 0.3, aspect: 1, opacity: 1, rotate: 0 }
            setDoc((d) => ({ ...d, layers: [...d.layers, l] }))
            setSel(l.id)
            setDrawMode(false)
          },
        }) : null,

        h('div', { style: { ...S.row, marginTop: 14 } },
          h('button', { style: S.btnMain, onClick: exportPng, disabled: busy }, busy ? '导出中…' : '导出 PNG'),
          h('button', { style: S.btn, onClick: async () => {
            try { await navigator.clipboard.writeText(svg) } catch { setErr('复制失败') }
          } }, '复制 SVG'),
        ),
      )
    }

    function Title() { return h('span', { style: { fontSize: 12 } }, '字卡') }

    function apply(ctx) {
      ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => {
        let disposed = false
        let poll = 0
        let offTab = null
        let offBody = null
        let offTitle = null

        const cleanup = () => {
          disposed = true
          if (poll) { try { clearTimeout(poll) } catch { /* ignore */ } poll = 0 }
          for (const fn of [offBody, offTitle, offTab]) {
            if (typeof fn === 'function') { try { fn() } catch { /* ignore */ } }
          }
          offTab = offBody = offTitle = null
        }

        const attempt = () => {
          if (disposed) return
          const tabs = typeof ctx.get === 'function' ? ctx.get('sidebarRightTabs') : null
          if (!tabs || typeof tabs.register !== 'function') { poll = setTimeout(attempt, 250); return }
          try {
            offTab = tabs.register({
              id: KEY, kind: KEY, keepMounted: true,
              title: () => '字卡',
              guide: [{ id: 'card', order: 120, title: () => '字卡 · 图层编辑器', description: () => '文字 / 图片 / 线稿，拖一拖就排好了' }],
            })
            offBody = ctx.slots.register({ name: 'sidebar.right.pane.tab', key: KEY }, Panel)
            offTitle = ctx.slots.register({ name: 'sidebar.right.pane.tab.title', key: KEY }, Title)
          } catch { /* 注册被拒就安静放弃 */ }
        }

        attempt()
        return cleanup
      }), 'cjk-cardkit: sidebar tab')
    }

    exports.apply = apply
    exports.inject = inject
    return module.exports
  },
})
