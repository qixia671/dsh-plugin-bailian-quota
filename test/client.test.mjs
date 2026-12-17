// client.js 测试：不依赖浏览器，用最小桩件验证
//   1) 通过 window.__ModuleLoader__.load 注册，id 正确；
//   2) 工厂函数可执行，返回 { name, inject, apply }；
//   3) apply 会注入样式、注册词典、把面板挂到 settings.section 槽位；
//   4) 首屏渲染加载态，NOT_CONFIGURED 时渲染「登录阿里云」卡片；
//   5) 点「登录并查询余额」会 POST /bailian-quota/credentials 并展示服务端错误。
import assert from 'node:assert/strict'

let loaded = null
globalThis.window = { __ModuleLoader__: { load: (definition) => { loaded = definition } } }

const stateSlots = []
const effectKeys = {}
let hookIndex = 0
let scheduled = false
let tree = null
let renderComponent = null

const ReactStub = {
  // 函数组件（LoginCard / TextField / AccountCards…）直接展开成元素树，方便断言；
  // 只有 QuotaSection 这类带 hook 的组件才通过 registered.component() 调用。
  createElement: (type, props, ...children) => {
    if (typeof type === `function`) return type(Object.assign({}, props ?? {}, { children }))
    return { type, props: props ?? {}, children }
  },
  Fragment: Symbol('Fragment'),
  useState: (initial) => {
    const slot = hookIndex++
    if (!(slot in stateSlots)) stateSlots[slot] = typeof initial === `function` ? initial() : initial
    const set = (next) => {
      stateSlots[slot] = typeof next === `function` ? next(stateSlots[slot]) : next
      schedule()
    }
    return [stateSlots[slot], set]
  },
  useEffect: (run, deps) => {
    const slot = hookIndex++
    const key = JSON.stringify(deps ?? null)
    if (effectKeys[slot] === key) return
    effectKeys[slot] = key
    run()
  },
}

function render() {
  hookIndex = 0
  tree = renderComponent()
  return tree
}

/** 重新挂载组件：清空 hook 状态与 effect 记忆，模拟页面重新加载。 */
function mount() {
  stateSlots.length = 0
  for (const key of Object.keys(effectKeys)) delete effectKeys[key]
  render()
}

function schedule() {
  if (scheduled) return
  scheduled = true
  Promise.resolve().then(() => {
    scheduled = false
    if (renderComponent) render()
  })
}

const flush = async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve() }

await import('../client.js')

assert.ok(loaded, '应调用 window.__ModuleLoader__.load')
assert.equal(loaded.id, 'dsh-plugin-bailian-quota')

const plugin = loaded.factory((id) => {
  assert.equal(id, 'react', `不应 require 未知模块：${id}`)
  return ReactStub
})

assert.equal(plugin.name, 'dsh-plugin-bailian-quota')
assert.deepEqual([...plugin.inject], ['slots', 'locale'])

let registered = null
const ctx = {
  effect: (run) => { run() },
  locale: {
    register: (id, dictionaries) => { assert.equal(id, 'dsh-plugin-bailian-quota'); assert.ok(dictionaries.zh.nav) },
    bind: () => (key) => `label:${key}`,
  },
  slots: {
    inject: (name, run) => { assert.equal(name, 'settings.section'); run() },
    register: (definition, component) => { registered = { definition, component }; return { dispose() {} } },
  },
}

plugin.apply(ctx)
assert.ok(registered, '应注册 settings.section 槽位')
assert.equal(registered.definition.name, 'settings.section')
assert.equal(registered.definition.id, 'bailian-quota')
assert.equal(registered.definition.label(), 'label:nav')

/* 首屏：加载态 */
renderComponent = () => registered.component()
render()
const firstPaint = JSON.stringify(tree)
assert.ok(firstPaint.includes('阿里云百炼额度'), '应渲染标题')
assert.ok(firstPaint.includes('正在读取阿里云账单数据'), '应渲染加载态')

/* 服务端返回 NOT_CONFIGURED：出现登录卡片 */
const fetchCalls = []
globalThis.fetch = async (url, init) => {
  fetchCalls.push({ url: String(url), method: (init && init.method) || `GET` })
  const body = init && init.method === `POST`
    ? { ok: false, errors: [{ part: `credentials`, code: `INVALID_INPUT`, message: `请填写 AccessKey ID。` }] }
    : {
      ok: false,
      cached: false,
      fetchedAt: `2026-12-17T08:00:00Z`,
      endpoint: `business.aliyuncs.com`,
      credentialSource: null,
      canStoreCredentials: true,
      account: null,
      coupons: null,
      warnings: [],
      errors: [{
        part: `credentials`,
        code: `NOT_CONFIGURED`,
        message: `尚未登录阿里云：缺少具有费用与成本只读权限的 AccessKey。`,
        hint: `1) 在本面板的「登录阿里云」卡片里填入 AccessKey ID / Secret；`,
      }],
    }
  const status = init && init.method === `POST` ? 400 : 200
  // 客户端现在按「先读 text 再解析 JSON」处理响应（要能显示非 JSON 的 405），
  // 所以桩必须返回带 text() 的真 Response，不能只给一个 json() 方法。
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': `application/json` },
  })
}

mount() // 用新的 fetch 桩重新挂载，模拟页面加载时服务端返回 NOT_CONFIGURED
await flush()
await flush()

const loginPaint = JSON.stringify(tree)
assert.ok(loginPaint.includes('登录阿里云'), '未配置凭证时应渲染登录卡片')
assert.ok(loginPaint.includes('AccessKey ID'), '登录卡片应包含 AccessKey ID 输入框')
assert.ok(loginPaint.includes('AccessKey Secret'))
assert.ok(loginPaint.includes('登录并查询余额'))
assert.ok(fetchCalls.some((call) => call.url.includes('/bailian-quota/status.json')), '应读取状态路由')

/* 点击登录：POST 到凭证路由，并把服务端错误显示出来 */
function collect(node, out = []) {
  if (!node || typeof node !== `object`) return out
  out.push(node)
  for (const child of node.children ?? []) collect(child, out)
  return out
}
const submitButton = collect(tree).find((node) => node.type === `button`
  && (node.children ?? []).some((child) => typeof child === `string` && child.includes(`登录并查询余额`)))
assert.ok(submitButton, '应能找到登录按钮')
submitButton.props.onClick()
await flush()
await flush()

assert.ok(fetchCalls.some((call) => call.url.includes('/bailian-quota/credentials') && call.method === `POST`), '登录应 POST 到凭证路由')
assert.ok(JSON.stringify(tree).includes('INVALID_INPUT'), '应展示服务端返回的错误')

console.log('ok — 客户端插件注册、槽位挂载、首屏渲染与面板登录全部通过')