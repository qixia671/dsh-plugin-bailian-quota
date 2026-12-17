/**
 * dsh-plugin-bailian-quota —— 阿里云百炼平台额度 / 代金券查询（宿主侧）。
 *
 * 数据来自阿里云「费用与成本」OpenAPI（BSS，endpoint business.aliyuncs.com）：
 *   - QueryAccountBalance  可用额度（现金余额 + 信用额度），RAM 权限 bss:DescribeAcccount
 *   - QueryCashCoupons     代金券清单，RAM 权限 bss:DescribeCoupons
 *
 * 对外提供三样东西：
 *   1. 一个工具 bailian_quota，让 agent 能直接读取额度；
 *   2. 只读 HTTP 路由 /bailian-quota/status.json，供 Web 客户端面板取数；
 *   3. 可写 HTTP 路由 /bailian-quota/credentials，面板「登录阿里云」把 AccessKey 存进
 *      DSH 凭证库（ctx.credentials）并立刻校验，DELETE 即退出登录。
 */
import { createHmac, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const name = 'bailian-quota'

/** 依赖的宿主服务：工具注册表与命名 HTTP 路由。 */
export const inject = ['tools', 'webServer']

const BSS_VERSION = '2017-12-14'
const DEFAULT_ENDPOINT = 'business.aliyuncs.com'
const CACHE_MAX_ENTRIES = 16
const MAX_RENDERED_COUPONS = 20

/**
 * 可选配置项（在 cordis.patch.yml 的 config 下提供，全部可省略）：
 *   accessKeyId / accessKeySecret / securityToken
 *   endpoint（默认 business.aliyuncs.com）、aliyunProfile、cacheSeconds（默认 60）
 * 这里不声明 schemastery Config：缺省值在读取处就地兜底，插件因此不依赖任何外部包。
 */

/* ------------------------------------------------------------------ *
 * 签名与请求
 * ------------------------------------------------------------------ */

/** RFC 3986 百分号编码（阿里云 RPC 签名要求：保留 -_.~ 之外全部转义）。 */
export function percentEncode(value) {
  return encodeURIComponent(String(value)).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  )
}

/** 按参数名 ASCII 排序拼出规范化查询串。 */
export function canonicalQuery(params) {
  return Object.keys(params)
    .sort()
    .map((key) => `${percentEncode(key)}=${percentEncode(params[key])}`)
    .join('&')
}

/**
 * 计算阿里云 RPC 风格签名（HMAC-SHA1）。
 * @param {object} input - { secret, params, method }
 * @returns {string} Base64 签名
 */
export function signRequest({ secret, params, method = 'GET' }) {
  const stringToSign = `${method}&${percentEncode('/')}&${percentEncode(canonicalQuery(params))}`
  return createHmac('sha1', `${secret}&`).update(stringToSign, 'utf8').digest('base64')
}

/** 构造一次带签名的 GET 请求 URL。 */
export function buildSignedUrl({ action, version = BSS_VERSION, businessParams = {}, credentials, endpoint, nonce, timestamp }) {
  const params = {
    AccessKeyId: credentials.accessKeyId,
    Action: action,
    Format: 'JSON',
    SignatureMethod: 'HMAC-SHA1',
    SignatureNonce: nonce ?? randomUUID(),
    SignatureVersion: '1.0',
    Timestamp: timestamp ?? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    Version: version,
    ...businessParams,
  }
  if (credentials.securityToken) params.SecurityToken = credentials.securityToken
  const signature = signRequest({ secret: credentials.accessKeySecret, params })
  return `https://${endpoint}/?${canonicalQuery(params)}&Signature=${percentEncode(signature)}`
}

/** 调用一次 BSS OpenAPI，返回解析后的 JSON。 */
async function callBss({ action, businessParams, credentials, endpoint, signal }) {
  const url = buildSignedUrl({ action, businessParams, credentials, endpoint })
  let response
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal,
    })
  } catch (error) {
    throw makeApiError({
      action,
      code: 'NETWORK_ERROR',
      message: `无法连接阿里云 OpenAPI（${endpoint}）：${error instanceof Error ? error.message : String(error)}`,
      hint: '请检查网络代理、endpoint 配置，或本机是否能直连 business.aliyuncs.com。',
    })
  }
  const text = await response.text()
  let payload
  try {
    payload = JSON.parse(text)
  } catch {
    throw makeApiError({
      action,
      code: 'NON_JSON_RESPONSE',
      message: `阿里云返回了非 JSON 响应（HTTP ${response.status}）：${text.slice(0, 300)}`,
    })
  }
  const code = payload?.Code ?? payload?.code
  const success = payload?.Success === true || code === 'Success' || code === '200' || (code === undefined && payload?.Data !== undefined)
  if (!response.ok || !success) {
    throw makeApiError({
      action,
      code: String(code ?? `HTTP_${response.status}`),
      message: String(payload?.Message ?? payload?.message ?? `请求失败（HTTP ${response.status}）`),
      requestId: payload?.RequestId,
      hint: permissionHint(String(code ?? ''), String(payload?.Message ?? '')),
    })
  }
  return payload
}

function makeApiError({ action, code, message, hint, requestId }) {
  const error = new Error(message)
  error.name = 'BailianQuotaError'
  error.action = action
  error.code = code
  if (hint) error.hint = hint
  if (requestId) error.requestId = requestId
  return error
}

function permissionHint(code, message) {
  const haystack = `${code} ${message}`.toLowerCase()
  if (haystack.includes('nopermission') || haystack.includes('forbidden') || haystack.includes('not authorized')) {
    return '该 AccessKey 没有费用与成本 OpenAPI 权限：请给对应 RAM 用户授予 bss:DescribeAcccount（账户余额）与 bss:DescribeCoupons（代金券）权限，或换一个已授权的 AccessKey。'
  }
  if (haystack.includes('signature')) {
    return '签名校验失败：请确认 accessKeyId / accessKeySecret 是否成对、是否含多余空格。'
  }
  if (haystack.includes('invalidaccesskeyid') || haystack.includes('accesskeyid')) {
    return 'AccessKeyId 不被识别：请确认 AK 属于阿里云主账号或已授权的 RAM 用户，且未被禁用。'
  }
  if (haystack.includes('securitytoken') || haystack.includes('sts')) {
    return '当前凭证是 STS 临时凭证：请同时配置 securityToken，或在 ~/.aliyun/config.json 中使用不含 sts_token 的长期 AK。'
  }
  return undefined
}

/* ------------------------------------------------------------------ *
 * 凭证解析
 * ------------------------------------------------------------------ */

function readEnv() {
  const env = process.env
  const id = env.ALIBABA_CLOUD_ACCESS_KEY_ID || env.ALIYUN_ACCESS_KEY_ID || env.ALIYUN_AK_ID
  const secret = env.ALIBABA_CLOUD_ACCESS_KEY_SECRET || env.ALIYUN_ACCESS_KEY_SECRET || env.ALIYUN_AK_SECRET
  const token = env.ALIBABA_CLOUD_SECURITY_TOKEN || env.ALIYUN_SECURITY_TOKEN || env.ALIYUN_STS_TOKEN
  if (!id || !secret) return null
  return { accessKeyId: id.trim(), accessKeySecret: secret.trim(), securityToken: token?.trim() || '', source: '环境变量 ALIBABA_CLOUD_ACCESS_KEY_ID' }
}

async function readAliyunCli(profileName) {
  const file = join(homedir(), '.aliyun', 'config.json')
  let raw
  try {
    raw = await readFile(file, 'utf8')
  } catch {
    return null
  }
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  const profiles = Array.isArray(parsed?.profiles) ? parsed.profiles : []
  const wanted = profileName?.trim()
  const candidates = wanted ? profiles.filter((p) => p?.name === wanted) : profiles
  for (const profile of candidates) {
    if (!profile?.access_key_id || !profile?.access_key_secret) continue
    return {
      accessKeyId: String(profile.access_key_id).trim(),
      accessKeySecret: String(profile.access_key_secret).trim(),
      securityToken: profile.sts_token ? String(profile.sts_token).trim() : '',
      source: `~/.aliyun/config.json（profile: ${profile.name ?? 'unnamed'}）`,
    }
  }
  return null
}

/**
 * 「登录」时写入 DSH 凭证库（ctx.credentials）的三条引用名。
 * 用阿里云官方环境变量名当引用名：凭证库里存的就是 ALIBABA_CLOUD_ACCESS_KEY_ID 这一层，
 * 面板、CLI、其它插件看到的是同一个名字，用户也容易在别处覆盖。
 */
const CREDENTIAL_REFS = {
  id: 'ALIBABA_CLOUD_ACCESS_KEY_ID',
  secret: 'ALIBABA_CLOUD_ACCESS_KEY_SECRET',
  token: 'ALIBABA_CLOUD_SECURITY_TOKEN',
}

/** 取 DSH 凭证库服务；profile 未装载凭证插件时返回 undefined，由调用方降级。 */
function credentialStore(ctx) {
  const store = typeof ctx?.get === 'function' ? ctx.get('credentials') : undefined
  return store && typeof store.resolve === 'function' && typeof store.set === 'function' ? store : undefined
}

/** 从 DSH 凭证库读出 AccessKey（面板「登录」保存的那一份）。 */
async function readStoredCredentials(ctx) {
  const store = credentialStore(ctx)
  if (!store) return null
  const [id, secret] = await Promise.all([
    store.resolve(CREDENTIAL_REFS.id).catch(() => undefined),
    store.resolve(CREDENTIAL_REFS.secret).catch(() => undefined),
  ])
  if (!id?.value || !secret?.value) return null
  const token = await store.resolve(CREDENTIAL_REFS.token).catch(() => undefined)
  return {
    accessKeyId: id.value.trim(),
    accessKeySecret: secret.value.trim(),
    securityToken: token?.value?.trim() || '',
    source: `DSH 凭证库（${id.source}）`,
  }
}

async function resolveCredentials(ctx, config) {
  const id = String(config?.accessKeyId ?? '').trim()
  const secret = String(config?.accessKeySecret ?? '').trim()
  if (id && secret) {
    return { accessKeyId: id, accessKeySecret: secret, securityToken: String(config?.securityToken ?? '').trim(), source: '插件配置 accessKeyId' }
  }
  const fromStore = await readStoredCredentials(ctx)
  if (fromStore) return fromStore
  const fromEnv = readEnv()
  if (fromEnv) return fromEnv
  const fromCli = await readAliyunCli(config?.aliyunProfile)
  if (fromCli) return fromCli
  const error = new Error('尚未登录阿里云：缺少具有费用与成本只读权限的 AccessKey。')
  error.name = 'BailianQuotaConfigError'
  error.code = 'NOT_CONFIGURED'
  error.hint = [
    '任选一种方式配置：',
    '1) 在本面板的「登录阿里云」卡片里填入 AccessKey ID / Secret，保存后即可直接查看额度（推荐）；',
    '2) 在 ~/.dsh/profiles/<profile>/cordis.patch.yml 中该插件的 config 下写 accessKeyId / accessKeySecret（可选 securityToken、endpoint）；',
    '3) 设置环境变量 ALIBABA_CLOUD_ACCESS_KEY_ID / ALIBABA_CLOUD_ACCESS_KEY_SECRET；',
    '4) 用 aliyun CLI 登录（aliyun configure），插件会读取 ~/.aliyun/config.json 里已授权的 profile。',
    '该 AccessKey 需要 bss:DescribeAcccount 与 bss:DescribeCoupons 两项 RAM 权限。',
  ].join('\n')
  throw error
}

/* ------------------------------------------------------------------ *
 * 数据归一化
 * ------------------------------------------------------------------ */

function toNumber(value) {
  const num = typeof value === 'number' ? value : Number.parseFloat(String(value ?? '').replace(/,/g, ''))
  return Number.isFinite(num) ? num : null
}

function toText(value) {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return ''
}

function toBoolean(value) {
  if (typeof value === 'boolean') return value
  const text = String(value ?? '').trim().toLowerCase()
  if (['true', '1', 'yes', '有效', 'true'].includes(text)) return true
  if (['false', '0', 'no', '无效', 'expired', '已过期'].includes(text)) return false
  return undefined
}

function normalizeAccount(payload) {
  const data = payload?.Data ?? payload?.data ?? {}
  return {
    available: toNumber(data.AvailableAmount),
    cash: toNumber(data.AvailableCashAmount),
    credit: toNumber(data.CreditAmount),
    mybankCredit: toNumber(data.MybankCreditAmount),
    quotaLimit: toNumber(data.QuotaLimit),
    currency: toText(data.Currency) || 'CNY',
  }
}

const COUPON_KEY_PATTERN = /CashCouponId|CouponId|NominalValue|Balance|CashCouponType/i

/** 在任意层级的响应里找出「代金券数组」：元素是带代金券字段的对象数组。 */
function findCouponArray(node, depth = 0) {
  if (node === null || typeof node !== 'object' || depth > 8) return null
  if (Array.isArray(node)) {
    const items = node.filter((item) => item && typeof item === 'object' && !Array.isArray(item))
    if (items.length > 0 && items.some((item) => Object.keys(item).some((key) => COUPON_KEY_PATTERN.test(key)))) return items
    for (const item of node) {
      const found = findCouponArray(item, depth + 1)
      if (found) return found
    }
    return null
  }
  for (const value of Object.values(node)) {
    const found = findCouponArray(value, depth + 1)
    if (found) return found
  }
  return null
}

function normalizeCoupons(payload) {
  const items = findCouponArray(payload) ?? []
  return items.map((raw) => ({
    id: toText(raw.CashCouponId ?? raw.CouponId ?? raw.Id),
    type: toText(raw.CashCouponType ?? raw.CouponType ?? raw.Type),
    status: toText(raw.Status ?? raw.CashCouponStatus),
    nominal: toNumber(raw.NominalValue ?? raw.NominalAmount ?? raw.Amount),
    balance: toNumber(raw.Balance ?? raw.RemainingBalance ?? raw.RemainAmount),
    currency: toText(raw.Currency) || 'CNY',
    products: toText(raw.ApplicableProducts ?? raw.Product),
    scenarios: toText(raw.ApplicableScenarios ?? raw.Scene),
    effectiveAt: toText(raw.EffectiveTime ?? raw.EffectiveStartTime ?? raw.StartTime),
    expiryAt: toText(raw.ExpiryTime ?? raw.ExpiryDate ?? raw.EndTime),
    effective: toBoolean(raw.IsEffective),
  }))
}

function clampInt(value, min, max, fallback) {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(num)))
}

function normalizeEndpoint(endpoint) {
  const text = String(endpoint ?? '').trim()
  if (!text) return DEFAULT_ENDPOINT
  return text.replace(/^https?:\/\//i, '').replace(/\/+$/, '')
}

function formatMoney(value, currency = 'CNY') {
  if (value === null || value === undefined) return '—'
  const symbol = currency === 'USD' ? '$' : currency === 'JPY' ? '¥' : '¥'
  return `${symbol}${value.toFixed(2)}`
}

function formatTime(value) {
  const text = String(value ?? '')
  if (!text) return '—'
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(text) ? `${text}T00:00:00Z` : text)
  if (Number.isNaN(date.getTime())) return text
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

function couponState(coupon) {
  if (coupon.balance !== null && coupon.balance <= 0) return '已用完'
  if (coupon.effective === false) return '未生效/已失效'
  const expiry = Date.parse(coupon.expiryAt)
  if (Number.isFinite(expiry) && expiry < Date.now()) return '已过期'
  return coupon.status || '有效'
}

/* ------------------------------------------------------------------ *
 * 查询编排
 * ------------------------------------------------------------------ */

const CACHE = new Map()

function cachePut(key, value) {
  CACHE.delete(key)
  CACHE.set(key, value)
  while (CACHE.size > CACHE_MAX_ENTRIES) {
    const oldest = CACHE.keys().next().value
    if (oldest === undefined) break
    CACHE.delete(oldest)
  }
}

/**
 * 查询一次额度快照（带进程内缓存）。
 * @param {object} config - 插件配置
 * @param {object} options - { includeAccount, includeCoupons, expiryWithinDays, refresh }
 * @param {AbortSignal} [signal] - 取消信号
 */
async function getStatus(ctx, config, options = {}, signal) {
  const includeAccount = options.includeAccount !== false
  const includeCoupons = options.includeCoupons !== false
  const expiryWithinDays = clampInt(options.expiryWithinDays, 0, 3650, 0)
  const ttl = clampInt(config?.cacheSeconds, 0, 3600, 60)
  const canStoreCredentials = credentialStore(ctx) !== undefined
  const cacheKey = JSON.stringify({
    includeAccount,
    includeCoupons,
    expiryWithinDays,
    endpoint: normalizeEndpoint(config?.endpoint),
    ak: String(config?.accessKeyId ?? '').trim().slice(0, 8),
  })

  if (!options.refresh && ttl > 0) {
    const hit = CACHE.get(cacheKey)
    if (hit && Date.now() - hit.at < ttl * 1000) {
      return { ...hit.value, cached: true, cacheAgeSeconds: Math.round((Date.now() - hit.at) / 1000) }
    }
  }

  const credentials = await resolveCredentials(ctx, config).catch((error) => ({ error }))
  if (credentials.error) {
    return {
      ok: false,
      cached: false,
      fetchedAt: new Date().toISOString(),
      endpoint: normalizeEndpoint(config?.endpoint),
      credentialSource: null,
      canStoreCredentials,
      account: null,
      coupons: null,
      warnings: [],
      errors: [describeError(credentials.error, 'credentials')],
    }
  }
  const endpoint = normalizeEndpoint(config?.endpoint)
  const result = {
    ok: true,
    cached: false,
    fetchedAt: new Date().toISOString(),
    endpoint,
    credentialSource: credentials.source,
    canStoreCredentials,
    account: null,
    coupons: null,
    warnings: [],
    errors: [],
  }

  if (includeAccount) {
    try {
      result.account = normalizeAccount(await callBss({ action: 'QueryAccountBalance', credentials, endpoint, signal }))
    } catch (error) {
      result.errors.push(describeError(error, 'account'))
    }
  }

  if (includeCoupons) {
    const businessParams = {}
    if (expiryWithinDays > 0) {
      businessParams.ExpiryTimeStart = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
      businessParams.ExpiryTimeEnd = new Date(Date.now() + expiryWithinDays * 86_400_000).toISOString().replace(/\.\d{3}Z$/, 'Z')
    }
    try {
      const items = normalizeCoupons(await callBss({ action: 'QueryCashCoupons', businessParams, credentials, endpoint, signal, }))
      const filtered = expiryWithinDays > 0
        ? items.filter((coupon) => {
            const expiry = Date.parse(coupon.expiryAt)
            return !Number.isFinite(expiry) || expiry <= Date.now() + expiryWithinDays * 86_400_000
          })
        : items
      result.coupons = {
        total: filtered.length,
        balanceSum: filtered.reduce((sum, coupon) => sum + (coupon.balance ?? 0), 0),
        items: filtered.sort((a, b) => {
          const left = Date.parse(a.expiryAt)
          const right = Date.parse(b.expiryAt)
          if (!Number.isFinite(left) && !Number.isFinite(right)) return 0
          if (!Number.isFinite(left)) return 1
          if (!Number.isFinite(right)) return -1
          return left - right
        }),
      }
      if (result.coupons.total === 0) result.warnings.push('代金券列表为空：可能确实没有可用代金券，或当前 AK 无 bss:DescribeCoupons 权限。')
    } catch (error) {
      result.errors.push(describeError(error, 'coupons'))
    }
  }

  if (includeAccount && includeCoupons && result.errors.length === 2) result.ok = false
  if (!includeAccount && !includeCoupons) {
    result.ok = false
    result.errors.push({ part: 'request', code: 'NOTHING_SELECTED', message: 'includeAccount 与 includeCoupons 至少需要开启一个。' })
  }

  if (result.ok && ttl > 0) cachePut(cacheKey, { at: Date.now(), value: result })
  return result
}

function describeError(error, part) {
  return {
    part,
    code: error?.code ?? 'UNKNOWN',
    message: error instanceof Error ? error.message : String(error),
    ...(error?.hint ? { hint: error.hint } : {}),
    ...(error?.requestId ? { requestId: error.requestId } : {}),
  }
}

/** 把快照渲染成给模型 / 终端看的纯文本。 */
function renderText(status) {
  const lines = ['阿里云百炼额度（费用与成本 OpenAPI）']
  lines.push(`数据时间：${formatTime(status.fetchedAt)}${status.cached ? `（缓存 ${status.cacheAgeSeconds ?? 0}s）` : ''}`)
  if (status.credentialSource) lines.push(`凭证来源：${status.credentialSource}`)

  if (status.account) {
    const account = status.account
    lines.push('', '【可用额度】')
    lines.push(`  可用额度合计：${formatMoney(account.available, account.currency)}（${account.currency}）`)
    lines.push(`  现金余额：${formatMoney(account.cash, account.currency)}`)
    lines.push(`  信用额度：${formatMoney(account.credit, account.currency)}`)
    if (account.mybankCredit !== null) lines.push(`  网商银行信用额度：${formatMoney(account.mybankCredit, account.currency)}`)
    if (account.quotaLimit !== null) lines.push(`  信控额度上限：${formatMoney(account.quotaLimit, account.currency)}`)
  } else if (status.errors.some((item) => item.part === 'account')) {
    lines.push('', '【可用额度】查询失败（见下方错误）')
  }

  if (status.coupons) {
    const { total, balanceSum, items } = status.coupons
    lines.push('', `【代金券】共 ${total} 张，余额合计 ${formatMoney(balanceSum)}`)
    if (total === 0) lines.push('  （无代金券）')
    const shown = items.slice(0, MAX_RENDERED_COUPONS)
    shown.forEach((coupon, index) => {
      const parts = [
        `${index + 1}. ${formatMoney(coupon.nominal, coupon.currency)}`,
        `余额 ${formatMoney(coupon.balance, coupon.currency)}`,
        couponState(coupon),
        `${formatTime(coupon.effectiveAt)} ~ ${formatTime(coupon.expiryAt)}`,
      ]
      if (coupon.products) parts.push(`适用：${coupon.products}`)
      if (coupon.id) parts.push(`ID ${coupon.id}`)
      lines.push(`  ${parts.join(' · ')}`)
    })
    if (total > shown.length) lines.push(`  …其余 ${total - shown.length} 张未逐条列出（可用 expiryWithinDays 过滤后重查）。`)
  } else if (status.errors.some((item) => item.part === 'coupons')) {
    lines.push('', '【代金券】查询失败（见下方错误）')
  }

  for (const warning of status.warnings ?? []) lines.push('', `提示：${warning}`)
  if (status.errors?.length) {
    lines.push('', '【错误】')
    for (const error of status.errors) {
      lines.push(`  ${error.part}：${error.code} — ${error.message}${error.requestId ? `（RequestId：${error.requestId}）` : ''}`)
      if (error.hint) lines.push(`    ↳ ${error.hint}`)
    }
  }
  return lines.join('\n')
}

/* ------------------------------------------------------------------ *
 * 插件入口
 * ------------------------------------------------------------------ */

/**
 * 挂载插件。
 * @param {object} ctx - Cordis 上下文
 * @param {object} config - 本插件配置
 */
export function apply(ctx, config = {}) {
  ctx.effect(() => ctx.tools.register({
    name: 'bailian_quota',
    description: [
      '查询阿里云百炼平台的费用额度与代金券：返回账户可用额度（现金余额、信用额度）以及代金券清单（面额、余额、状态、生效与到期时间）。',
      '数据来自阿里云费用与成本 OpenAPI：QueryAccountBalance 与 QueryCashCoupons，需要已配置具备 bss:DescribeAcccount、bss:DescribeCoupons 权限的 AccessKey。',
      '未配置 AccessKey 时会返回带配置指引的错误。',
    ].join(''),
    parameters: {
      type: 'object',
      properties: {
        includeAccount: { type: 'boolean', description: '是否查询账户可用额度，默认 true。' },
        includeCoupons: { type: 'boolean', description: '是否查询代金券明细，默认 true。' },
        expiryWithinDays: { type: 'integer', description: '只关注 N 天内到期的代金券（0 或不传表示不过滤）。' },
        refresh: { type: 'boolean', description: '绕过本地缓存（默认缓存 60 秒）强制重新请求阿里云。' },
      },
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          text: { type: 'string', description: '可直接阅读的额度摘要。' },
          ok: { type: 'boolean', description: '是否至少有一项数据查询成功。' },
          cached: { type: 'boolean', description: '该结果是否来自缓存。' },
        },
        required: ['text'],
      },
      render: (_args, value) => [{ type: 'text', text: String(value?.text ?? '') }],
    },
    async execute(args, exec) {
      const input = args && typeof args === 'object' ? args : {}
      const status = await getStatus(ctx, config, {
        includeAccount: input.includeAccount,
        includeCoupons: input.includeCoupons,
        expiryWithinDays: input.expiryWithinDays,
        refresh: input.refresh === true,
      }, exec?.signal)
      return { text: renderText(status), ok: status.ok, cached: status.cached, status }
    },
  }), 'bailian-quota: tool')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/bailian-quota/status.json',
    resource: async (request) => {
      const url = new URL(request.url)
      const params = url.searchParams
      try {
        const status = await getStatus(ctx, config, {
          includeAccount: params.get('account') !== '0',
          includeCoupons: params.get('coupons') !== '0',
          expiryWithinDays: params.get('expiryWithinDays') ?? 0,
          refresh: params.get('refresh') === '1',
        })
        return jsonResponse({ ...status, text: renderText(status) })
      } catch (error) {
        return jsonResponse({
          ok: false,
          fetchedAt: new Date().toISOString(),
          account: null,
          coupons: null,
          warnings: [],
          errors: [describeError(error, 'request')],
          text: describeError(error, 'request').hint
            ? `查询失败：${describeError(error, 'request').message}\n${describeError(error, 'request').hint}`
            : `查询失败：${describeError(error, 'request').message}`,
        })
      }
    },
  }), 'bailian-quota: route')

  /*
   * 「登录阿里云」：面板表单把 AccessKey 发到这里，校验通过后写进 DSH 凭证库
   * （ctx.credentials，落盘 ~/.dsh/.credentials.yaml，仅当前系统用户可读），
   * 再立刻用新凭证查一次，返回整份状态给客户端直接渲染。
   * DELETE 同一路由用于退出登录 / 删除已保存的密钥。
   *
   * 这里必须用 handler 型路由而不是 resource：宿主（dsh-host-webserver）的
   * resource 路由只应答 GET/HEAD，其它方法在进入 resource 之前就被回 405 空响应，
   * 面板的 POST 会永远存不进去。handler 拿到的是 node 的 req/res，自己管状态码。
   */
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/bailian-quota/credentials',
    handler: (req, res) => handleCredentialsRequest(ctx, config, req, res),
  }), 'bailian-quota: credentials route')
}

/** handler 型路由入口：任何异常都收成 JSON，别让宿主回 500 空页。 */
async function handleCredentialsRequest(ctx, config, req, res) {
  try {
    await routeCredentials(ctx, config, req, res)
  } catch (error) {
    sendJson(res, 500, { ok: false, errors: [describeError(error, 'credentials')] })
  }
}

async function routeCredentials(ctx, config, req, res) {
  const method = String(req?.method ?? 'GET').toUpperCase()

  if (method !== 'POST' && method !== 'DELETE') {
    sendJson(res, 405, {
      ok: false,
      errors: [{ part: 'request', code: 'METHOD_NOT_ALLOWED', message: '只接受 POST 或 DELETE。' }],
    }, { allow: 'POST, DELETE' })
    return
  }

  const store = credentialStore(ctx)
  if (!store) {
    sendJson(res, 501, {
      ok: false,
      errors: [{
        part: 'credentials',
        code: 'CREDENTIAL_STORE_UNAVAILABLE',
        message: '当前 profile 没有装载 DSH 凭证库，无法在面板内保存 AccessKey。',
        hint: '改用配置或环境变量：ALIBABA_CLOUD_ACCESS_KEY_ID / ALIBABA_CLOUD_ACCESS_KEY_SECRET。',
      }],
    })
    return
  }

  if (method === 'DELETE') {
    await store.unset(CREDENTIAL_REFS.id).catch(() => {})
    await store.unset(CREDENTIAL_REFS.secret).catch(() => {})
    await store.unset(CREDENTIAL_REFS.token).catch(() => {})
    invalidateCache()
    const status = await getStatus(ctx, config, { refresh: true })
    sendJson(res, 200, { ok: true, signedOut: true, status: { ...status, text: renderText(status) } })
    return
  }

  let body
  try {
    body = await readJsonBody(req)
  } catch (error) {
    sendJson(res, 400, {
      ok: false,
      errors: [{ part: 'credentials', code: error?.code ?? 'INVALID_JSON', message: String(error?.message ?? error) }],
    })
    return
  }

  const accessKeyId = String(body?.accessKeyId ?? '').trim()
  const accessKeySecret = String(body?.accessKeySecret ?? '').trim()
  const securityToken = String(body?.securityToken ?? '').trim()
  const problem = validateCredentialInput({ accessKeyId, accessKeySecret, securityToken })
  if (problem) {
    sendJson(res, 400, { ok: false, errors: [{ part: 'credentials', code: 'INVALID_INPUT', message: problem }] })
    return
  }

  const endpoint = normalizeEndpoint(config?.endpoint)
  try {
    await callBss({
      action: 'QueryAccountBalance',
      credentials: { accessKeyId, accessKeySecret, securityToken },
      endpoint,
    })
  } catch (error) {
    sendJson(res, 400, { ok: false, errors: [describeError(error, 'credentials')] })
    return
  }

  await store.set(CREDENTIAL_REFS.id, accessKeyId)
  await store.set(CREDENTIAL_REFS.secret, accessKeySecret)
  if (securityToken) await store.set(CREDENTIAL_REFS.token, securityToken)
  else await store.unset(CREDENTIAL_REFS.token).catch(() => {})
  invalidateCache()

  const status = await getStatus(ctx, config, { refresh: true })
  sendJson(res, 200, { ok: true, signedIn: true, status: { ...status, text: renderText(status) } })
}

/**
 * 读 handler 路由的 JSON 请求体。
 * @param {import('node:http').IncomingMessage} req
 * @param {number} [limit] 字节上限
 */
async function readJsonBody(req, limit = 8192) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) {
      const error = new Error(`请求体超过 ${limit} 字节上限。`)
      error.code = 'PAYLOAD_TOO_LARGE'
      throw error
    }
    chunks.push(chunk)
  }
  const text = Buffer.concat(chunks).toString('utf8').trim()
  if (!text) return {}
  try {
    return JSON.parse(text)
  } catch {
    const error = new Error('请求体不是合法 JSON。')
    error.code = 'INVALID_JSON'
    throw error
  }
}

/** 用 node 的 res 写一份 JSON；handler 路由要自己负责完整的响应。 */
function sendJson(res, status, payload, extraHeaders = {}) {
  if (res.headersSent || res.writableEnded) return
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...extraHeaders,
  })
  res.end(body)
}

/** 校验面板提交的凭证形状；返回中文问题描述或 null。 */
function validateCredentialInput({ accessKeyId, accessKeySecret, securityToken }) {
  if (!accessKeyId) return '请填写 AccessKey ID。'
  if (!accessKeySecret) return '请填写 AccessKey Secret。'
  if (/\s/.test(accessKeyId)) return 'AccessKey ID 不能包含空格。'
  if (/\s/.test(accessKeySecret)) return 'AccessKey Secret 不能包含空格。'
  if (accessKeyId.length > 128) return 'AccessKey ID 过长。'
  if (accessKeySecret.length > 256) return 'AccessKey Secret 过长。'
  if (securityToken.length > 4096) return 'SecurityToken 过长。'
  return null
}

/** 登录 / 退出后清掉进程内缓存，保证下一次查询用的是新凭证。 */
function invalidateCache() {
  CACHE.clear()
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}