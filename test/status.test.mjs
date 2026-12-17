/**
 * 离线端到端测试：用假的 fetch 验证「插件注册 → 查询编排 → 归一化 → 渲染 → HTTP 路由」。
 * 运行：node test/status.test.mjs
 */
import assert from 'node:assert/strict'
import { apply } from '../index.js'

const captured = {}

function fakeCtx() {
  return {
    effect: (run) => {
      const dispose = run()
      return typeof dispose === 'function' ? dispose : () => {}
    },
    tools: { register: (definition) => { captured.tool = definition; return () => {} } },
    webServer: {
      register: (route) => {
        captured.routes = captured.routes ?? {}
        captured.routes[route.path] = route
        captured.route = route
        return () => {}
      },
    },
  }
}

/** 伪造 node 的 IncomingMessage：只给 method、url、headers 与可异步迭代的 body。 */
function fakeNodeRequest({ method = 'GET', url = '/bailian-quota/credentials', body = null } = {}) {
  const chunks = body === null ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8')]
  return {
    method,
    url,
    headers: body === null ? {} : { 'content-type': 'application/json' },
    async *[Symbol.asyncIterator]() {
      for (const chunk of chunks) yield chunk
    },
  }
}

/** 伪造 node 的 ServerResponse：收下 status / headers / body 供断言。 */
function fakeNodeResponse() {
  const captured = { status: 0, headers: {}, body: ``, ended: false }
  const res = {
    headersSent: false,
    writableEnded: false,
    writeHead(status, headers) {
      captured.status = status
      Object.assign(captured.headers, headers ?? {})
      res.headersSent = true
      return res
    },
    setHeader(name, value) {
      captured.headers[String(name).toLowerCase()] = value
    },
    end(body) {
      if (body !== undefined && body !== null) captured.body = String(body)
      captured.ended = true
      res.writableEnded = true
      return res
    },
  }
  return {
    res,
    captured,
    json() {
      return JSON.parse(captured.body)
    },
  }
}

/**
 * 按宿主的真实方式调用路由。
 *
 * 宿主（dsh-host-webserver）对 resource 型路由只放行 GET/HEAD，其它方法在进入
 * resource 之前就被回 405 —— 所以登录这种写路由必须是 handler 型。这里直接调
 * handler(req, res)，顺便断言它确实是 handler 型，防止以后又被改回 resource。
 */
async function invokeHandler(route, options) {
  assert.equal(typeof route.handler, `function`, `凭证路由必须是 handler 型（resource 型只收 GET/HEAD）`)
  const { res, captured, json } = fakeNodeResponse()
  await route.handler(fakeNodeRequest(options), res)
  return { status: captured.status, headers: captured.headers, body: captured.body, json }
}

/** 内存版 DSH 凭证库（ctx.credentials），行为对齐 dsh-credentials-local 的 refs 部分。 */
function fakeStore(initial = {}) {
  const values = new Map(Object.entries(initial))
  const writes = []
  return {
    values,
    writes,
    async resolve(ref) {
      return values.has(ref) ? { value: values.get(ref), source: `file` } : undefined
    },
    async set(ref, value) {
      writes.push([`set`, ref])
      values.set(ref, value)
    },
    async unset(ref) {
      writes.push([`unset`, ref])
      values.delete(ref)
    },
    async describe(ref) {
      return { configured: values.has(ref), writable: true }
    },
  }
}

const accountPayload = {
  Code: 'Success',
  RequestId: 'req-account',
  Data: {
    AvailableAmount: '1,234.56',
    AvailableCashAmount: '1200.00',
    CreditAmount: '34.56',
    MybankCreditAmount: '0.00',
    QuotaLimit: '0.00',
    Currency: 'CNY',
  },
}

const DAY = 86_400_000
const iso = (offsetDays) => new Date(Date.now() + offsetDays * DAY).toISOString().replace(/\.\d{3}Z$/, 'Z')

const couponPayload = {
  Code: 'Success',
  RequestId: 'req-coupons',
  Data: {
    CashCoupons: {
      CashCoupon: [
        {
          CashCouponId: 'coupon-late',
          CashCouponType: '百炼代金券',
          Status: '有效',
          NominalValue: '50.00',
          Balance: '50.00',
          ApplicableProducts: '百炼',
          EffectiveTime: iso(-40),
          ExpiryTime: iso(180),
          IsEffective: 'true',
        },
        {
          CashCouponId: 'coupon-soon',
          Status: '有效',
          NominalValue: '100.00',
          Balance: '30.00',
          ApplicableProducts: '百炼',
          EffectiveTime: iso(-70),
          ExpiryTime: iso(5),
          IsEffective: 'true',
        },
      ],
    },
  },
}

const calls = []
async function statusStub(url) {
  const action = new URL(url).searchParams.get('Action')
  calls.push(action)
  const body = action === 'QueryAccountBalance' ? accountPayload : couponPayload
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
}
globalThis.fetch = statusStub

apply(fakeCtx(), { accessKeyId: 'test-id', accessKeySecret: 'test-secret', cacheSeconds: 0 })

/* 1. 工具已注册，且参数 / 输出 schema 合法 */
assert.equal(captured.tool.name, 'bailian_quota')
assert.equal(captured.tool.parameters.type, 'object')
assert.ok(captured.tool.parameters.properties.expiryWithinDays)
assert.equal(captured.tool.output.schema.type, 'object')
assert.ok(Array.isArray(captured.tool.output.schema.required))

/* 2. 一次完整查询：账户 + 代金券 */
const result = await captured.tool.execute({}, {})
assert.equal(result.ok, true)
assert.equal(result.status.account.available, 1234.56)
assert.equal(result.status.account.cash, 1200)
assert.equal(result.status.coupons.total, 2)
assert.equal(result.status.coupons.balanceSum, 80)
assert.deepEqual(result.status.coupons.items.map((item) => item.id), ['coupon-soon', 'coupon-late'], '必须按到期时间升序')
assert.ok(result.text.includes('可用额度合计：¥1234.56'))
assert.ok(result.text.includes('余额合计 ¥80.00'))
assert.ok(result.text.includes('coupon-soon'))
assert.deepEqual(calls, ['QueryAccountBalance', 'QueryCashCoupons'])

/* 3. 渲染块与文本一致 */
const blocks = captured.tool.output.render({}, result)
assert.equal(blocks.length, 1)
assert.equal(blocks[0].type, 'text')
assert.equal(blocks[0].text, result.text)

/* 4. N 天内到期过滤 */
const filtered = await captured.tool.execute({ expiryWithinDays: 30 })
assert.equal(filtered.status.coupons.total, 1)
assert.equal(filtered.status.coupons.items[0].id, 'coupon-soon')
assert.ok(filtered.text.includes('共 1 张'))

/* 5. 只查账户 */
const accountOnly = await captured.tool.execute({ includeCoupons: false })
assert.equal(accountOnly.status.coupons, null)
assert.ok(!accountOnly.text.includes('【代金券】'))

/* 6. HTTP 路由返回同样的数据 */
const statusRoute = captured.routes['/bailian-quota/status.json']
const response = await statusRoute.resource(new Request('http://localhost/bailian-quota/status.json'))
const payload = await response.json()
assert.equal(statusRoute.path, '/bailian-quota/status.json')
assert.equal(statusRoute.kind, 'exact')
assert.equal(payload.ok, true)
assert.equal(payload.account.available, 1234.56)
assert.equal(payload.coupons.total, 2)
assert.ok(typeof payload.text === 'string' && payload.text.includes('阿里云百炼额度'))

/* 7. 阿里云报权限错误时，错误信息带权限提示 */
globalThis.fetch = async () => new Response(JSON.stringify({
  Code: 'Forbidden.RAM',
  Message: 'User not authorized to operate on the specified resource.',
  RequestId: 'req-denied',
}), { status: 403 })

const denied = await captured.tool.execute({ refresh: true })
assert.equal(denied.ok, false)
assert.equal(denied.status.errors[0].code, 'Forbidden.RAM')
assert.ok(denied.text.includes('bss:DescribeAcccount'), '必须提示需要授予的费用与成本权限')
assert.ok(denied.text.includes('req-denied'))

/* 8. 没配置凭证时给出配置指引 */
apply(fakeCtx(), {})
const unconfigured = await captured.tool.execute({ refresh: true })
assert.equal(unconfigured.ok, false)
assert.equal(unconfigured.status.errors[0].code, 'NOT_CONFIGURED')
assert.ok(unconfigured.text.includes('~/.aliyun/config.json'))
assert.ok(unconfigured.text.includes('登录阿里云'), '提示里要指出面板登录这条路径')
assert.equal(unconfigured.status.canStoreCredentials, false, '没有凭证库时必须如实报告')

/* ---------------- 面板「登录阿里云」---------------- */

const authPayload = (code = 'Success') => new Response(JSON.stringify(code === 'Success'
  ? accountPayload
  : { Code: code, Message: 'Invalid AccessKey Id.', RequestId: 'req-bad-ak' }), {
  status: code === 'Success' ? 200 : 400,
  headers: { 'content-type': 'application/json' },
})

/* 9. 登录成功：校验后写入凭证库，并立刻返回新额度 */
const store = fakeStore()
const loginCtx = fakeCtx()
loginCtx.get = (name) => (name === 'credentials' ? store : undefined)
apply(loginCtx, {})
const credentialsRoute = captured.routes['/bailian-quota/credentials']
const loginStatusRoute = captured.routes['/bailian-quota/status.json']
assert.ok(credentialsRoute, '必须注册 /bailian-quota/credentials')

globalThis.fetch = async (url) => {
  const action = new URL(url).searchParams.get('Action')
  return action === 'QueryAccountBalance' ? authPayload('Success') : authPayload('Success')
}
const loginResponse = await invokeHandler(credentialsRoute, {
  method: 'POST',
  body: { accessKeyId: 'panel-id', accessKeySecret: 'panel-secret' },
})
const loginPayload = loginResponse.json()
assert.equal(loginResponse.status, 200)
assert.equal(loginPayload.ok, true)
assert.equal(loginPayload.signedIn, true)
assert.equal(store.values.get('ALIBABA_CLOUD_ACCESS_KEY_ID'), 'panel-id')
assert.equal(store.values.get('ALIBABA_CLOUD_ACCESS_KEY_SECRET'), 'panel-secret')
assert.equal(loginPayload.status.ok, true)
assert.ok(String(loginPayload.status.credentialSource).includes('DSH 凭证库'), '凭证来源必须指向凭证库')
assert.equal(loginPayload.status.account.available, 1234.56)

/* 10. 登录后，状态路由（无插件配置）也能直接取到数据 */
const afterLogin = await (await loginStatusRoute.resource(
  new Request('http://localhost/bailian-quota/status.json?refresh=1'),
)).json()
assert.equal(afterLogin.ok, true)
assert.ok(String(afterLogin.credentialSource).includes('DSH 凭证库'))

/* 11. AK 无效时返回 400，且不得把错误密钥写进凭证库 */
const badStore = fakeStore()
const badCtx = fakeCtx()
badCtx.get = (name) => (name === 'credentials' ? badStore : undefined)
apply(badCtx, {})
const badRoute = captured.routes['/bailian-quota/credentials']
globalThis.fetch = async () => authPayload('InvalidAccessKeyId.NotFound')
const badResponse = await invokeHandler(badRoute, {
  method: 'POST',
  body: { accessKeyId: 'nope', accessKeySecret: 'nope-secret' },
})
const badPayload = badResponse.json()
assert.equal(badResponse.status, 400)
assert.equal(badPayload.ok, false)
assert.equal(badPayload.errors[0].code, 'InvalidAccessKeyId.NotFound')
assert.equal(badStore.values.size, 0, '校验失败时不能落盘任何密钥')

/* 12. 空字段被本地拦下，不打网络 */
let networkCalls = 0
globalThis.fetch = async () => { networkCalls += 1; return authPayload('Success') }
const emptyResponse = await invokeHandler(badRoute, {
  method: 'POST',
  body: { accessKeyId: '  ', accessKeySecret: '' },
})
const emptyPayload = emptyResponse.json()
assert.equal(emptyResponse.status, 400)
assert.equal(emptyPayload.errors[0].code, 'INVALID_INPUT')
assert.equal(networkCalls, 0)

/* 12b. 非 JSON 请求体同样 400，且不落盘 */
const brokenResponse = await invokeHandler(badRoute, { method: 'POST', body: '{ not json' })
assert.equal(brokenResponse.status, 400)
assert.equal(brokenResponse.json().errors[0].code, 'INVALID_JSON')

/* 12c. 其它方法必须 405 且带 Allow（resource 型曾经在这里回宿主空 405，导致面板存不进去） */
const putResponse = await invokeHandler(credentialsRoute, { method: 'PUT' })
assert.equal(putResponse.status, 405)
assert.equal(putResponse.json().errors[0].code, 'METHOD_NOT_ALLOWED')
assert.match(String(putResponse.headers.allow), /POST/)

/* 13. 退出登录：删除三条引用，回到 NOT_CONFIGURED */
const signOutResponse = await invokeHandler(credentialsRoute, { method: 'DELETE' })
const signOutPayload = signOutResponse.json()
assert.equal(signOutPayload.ok, true)
assert.equal(signOutPayload.signedOut, true)
assert.equal(store.values.size, 0)
assert.equal(signOutPayload.status.errors[0].code, 'NOT_CONFIGURED')

/* 14. profile 没有凭证库时明确拒绝，而不是假装保存成功 */
apply(fakeCtx(), {})
const noStoreRoute = captured.routes['/bailian-quota/credentials']
const noStoreResponse = await invokeHandler(noStoreRoute, {
  method: 'POST',
  body: { accessKeyId: 'a', accessKeySecret: 'b' },
})
const noStorePayload = noStoreResponse.json()
assert.equal(noStoreResponse.status, 501)
assert.equal(noStorePayload.errors[0].code, 'CREDENTIAL_STORE_UNAVAILABLE')

console.log('ok — 查询编排、归一化、文本渲染、HTTP 路由与面板登录全部通过')