/**
 * dsh-plugin-bailian-quota —— 阿里云百炼额度面板（客户端）。
 * 由 @deepseek-ai/dsh-client-ui-settings 的 settings.section 槽位承载。
 */
window.__ModuleLoader__.load({
  id: `dsh-plugin-bailian-quota`,
  factory: (require) => {
    const React = require('react')
    const h = React.createElement

    const CSS_KEY = `dsh-plugin-bailian-quota/section.css`
    const CSS = `
.bq-section{display:flex;flex-direction:column;gap:14px;font-size:13px;color:var(--dsw-alias-label-primary)}
.bq-head{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px}
.bq-title{margin:0;font-size:15px;font-weight:600;line-height:22px}
.bq-sub{color:var(--dsw-alias-label-secondary);font-size:12px}
.bq-actions{margin-left:auto;display:flex;align-items:center;gap:8px}
.bq-chip{color:var(--dsw-alias-label-secondary);border:1px solid var(--dsw-alias-border-l2);border-radius:999px;padding:1px 9px;font-size:11px;line-height:18px;white-space:nowrap;max-width:320px;overflow:hidden;text-overflow:ellipsis}
.bq-btn{font:inherit;font-size:12px;color:var(--dsw-alias-brand-primary);background:0 0;border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 40%,transparent);border-radius:999px;padding:2px 12px;line-height:18px;cursor:pointer;transition:background-color .15s ease}
.bq-btn:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent)}
.bq-btn:disabled{opacity:.5;cursor:default}
.bq-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}
.bq-card{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:2px;min-width:0}
.bq-card-label{color:var(--dsw-alias-label-secondary);font-size:11px}
.bq-card-value{font-size:20px;font-weight:600;font-variant-numeric:tabular-nums;line-height:26px}
.bq-card-hint{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));font-size:11px}
.bq-table{width:100%;border-collapse:collapse;font-size:12px}
.bq-table th{color:var(--dsw-alias-label-secondary);font-weight:500;text-align:left;border-bottom:1px solid var(--dsw-alias-border-l2);padding:6px 8px;white-space:nowrap}
.bq-table td{border-bottom:1px solid color-mix(in srgb,var(--dsw-alias-border-l2) 55%,transparent);padding:6px 8px;vertical-align:top}
.bq-table tr:last-child td{border-bottom:0}
.bq-num{font-variant-numeric:tabular-nums;white-space:nowrap}
.bq-tag{display:inline-block;border-radius:4px;padding:0 6px;font-size:11px;line-height:17px;white-space:nowrap}
.bq-tag-ok{color:var(--dsw-alias-state-success-primary);background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 14%,transparent)}
.bq-tag-off{color:var(--dsw-alias-label-secondary);background:color-mix(in srgb,var(--dsw-alias-label-secondary) 14%,transparent)}
.bq-tag-warn{color:var(--dsw-alias-state-warn-primary);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 16%,transparent)}
.bq-dim{color:var(--dsw-alias-label-secondary)}
.bq-note{color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.5}
.bq-auth{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);border-radius:10px;padding:12px 14px;display:flex;flex-direction:column;gap:10px}
.bq-auth-head{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
.bq-auth-title{font-size:13px;font-weight:600}
.bq-auth-sub{color:var(--dsw-alias-label-secondary);font-size:11.5px}
.bq-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}
.bq-field{display:flex;flex-direction:column;gap:4px;min-width:0}
.bq-field>span{color:var(--dsw-alias-label-secondary);font-size:11px}
.bq-input{font:inherit;font-size:12.5px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1,rgba(0,0,0,.12));border:1px solid var(--dsw-alias-border-l2);border-radius:6px;padding:5px 8px;line-height:18px;outline:none;min-width:0}
.bq-input:focus{border-color:var(--dsw-alias-brand-primary)}
.bq-auth-foot{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.bq-link{color:var(--dsw-alias-brand-primary);font-size:11.5px;text-decoration:none}
.bq-link:hover{text-decoration:underline}
.bq-auth-error{color:var(--dsw-alias-state-error-primary);font-size:11.5px;line-height:1.5}
.bq-ok{color:var(--dsw-alias-state-success-primary);font-size:11.5px}
.bq-error{border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,var(--dsw-alias-border-l2));background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,transparent);border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:6px}
.bq-error-title{color:var(--dsw-alias-state-error-primary);font-weight:600;font-size:12px}
.bq-error pre{margin:0;white-space:pre-wrap;word-break:break-word;font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-primary)}
.bq-empty{color:var(--dsw-alias-label-secondary);font-size:12px;padding:8px 0}
.bq-warnlist{margin:0;padding-left:18px;color:var(--dsw-alias-state-warn-primary);font-size:11.5px;line-height:1.6}
`

    function injectCss() {
      if (typeof document === `undefined`) return
      const selector = `style[data-plugin-css=` + JSON.stringify(CSS_KEY) + `]`
      if (document.querySelector(selector) !== null) return
      const style = document.createElement(`style`)
      style.dataset.plugin = `dsh-plugin-bailian-quota`
      style.dataset.pluginCss = CSS_KEY
      style.textContent = CSS
      document.head.appendChild(style)
    }

    function money(value, currency) {
      if (value === null || value === undefined || Number.isNaN(Number(value))) return `—`
      const symbol = currency === `USD` ? `$` : `¥`
      return symbol + Number(value).toFixed(2)
    }

    function time(value) {
      if (!value) return `—`
      const text = String(value)
      const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(text) ? text + `T00:00:00Z` : text)
      if (Number.isNaN(date.getTime())) return text
      return new Intl.DateTimeFormat(`zh-CN`, {
        timeZone: `Asia/Shanghai`,
        year: `numeric`,
        month: `2-digit`,
        day: `2-digit`,
        hour: `2-digit`,
        minute: `2-digit`,
        hour12: false,
      }).format(date)
    }

    function couponState(coupon) {
      if (coupon.balance !== null && coupon.balance !== undefined && coupon.balance <= 0) return { text: `已用完`, cls: `bq-tag-off` }
      const expiry = Date.parse(coupon.expiryAt)
      if (Number.isFinite(expiry) && expiry < Date.now()) return { text: `已过期`, cls: `bq-tag-off` }
      if (coupon.effective === false) return { text: `已失效`, cls: `bq-tag-off` }
      const label = coupon.status || `有效`
      return { text: label, cls: /有效|active|available/i.test(label) ? `bq-tag-ok` : `bq-tag-warn` }
    }

    function AccountCards({ account }) {
      const cards = [
        { label: `可用额度合计`, value: money(account.available, account.currency), hint: account.currency },
        { label: `现金余额`, value: money(account.cash, account.currency), hint: `充值余额` },
        { label: `信用额度`, value: money(account.credit, account.currency), hint: `信控额度` },
      ]
      if (account.mybankCredit !== null && account.mybankCredit !== undefined) {
        cards.push({ label: `网商银行信用额度`, value: money(account.mybankCredit, account.currency), hint: undefined })
      }
      if (account.quotaLimit !== null && account.quotaLimit !== undefined) {
        cards.push({ label: `信控额度上限`, value: money(account.quotaLimit, account.currency), hint: undefined })
      }
      return h(`div`, { className: `bq-cards` }, cards.map((card) => h(`div`, { className: `bq-card`, key: card.label },
        h(`div`, { className: `bq-card-label` }, card.label),
        h(`div`, { className: `bq-card-value` }, card.value),
        card.hint ? h(`div`, { className: `bq-card-hint` }, card.hint) : null,
      )))
    }

    function CouponsTable({ coupons }) {
      if (!coupons.items.length) return h(`div`, { className: `bq-empty` }, `当前没有代金券。`)
      const rows = coupons.items.slice(0, 100).map((coupon, index) => {
        const state = couponState(coupon)
        return h(`tr`, { key: coupon.id || `coupon-${index}` },
          h(`td`, { className: `bq-num` }, money(coupon.nominal, coupon.currency)),
          h(`td`, { className: `bq-num` }, money(coupon.balance, coupon.currency)),
          h(`td`, null, h(`span`, { className: `bq-tag ` + state.cls }, state.text)),
          h(`td`, { className: `bq-num` }, time(coupon.effectiveAt) + ` ~ ` + time(coupon.expiryAt)),
          h(`td`, { className: `bq-dim` }, coupon.products || coupon.scenarios || `—`),
        )
      })
      return h(`table`, { className: `bq-table` },
        h(`thead`, null, h(`tr`, null,
          h(`th`, null, `面额`),
          h(`th`, null, `剩余余额`),
          h(`th`, null, `状态`),
          h(`th`, null, `有效期`),
          h(`th`, null, `适用范围`),
        )),
        h(`tbody`, null, rows),
      )
    }

    function ErrorBox({ errors }) {
      const primary = errors[0]
      return h(`div`, { className: `bq-error` },
        h(`div`, { className: `bq-error-title` }, `${primary.code} — 查询失败`),
        h(`pre`, null, primary.message + (primary.hint ? `\n\n` + primary.hint : ``)),
        errors.length > 1 ? h(`pre`, { className: `bq-dim` }, errors.slice(1).map((item) => item.part + `：` + item.code + ` — ` + item.message).join(`\n`)) : null,
      )
    }

    const AK_CONSOLE = `https://ram.console.aliyun.com/manage/ak`

    function TextField({ label, value, placeholder, secret, disabled, onChange }) {
      return h(`label`, { className: `bq-field` },
        h(`span`, null, label),
        h(`input`, {
          className: `bq-input`,
          type: secret ? `password` : `text`,
          value,
          placeholder: placeholder || ``,
          disabled: disabled === true,
          autoComplete: secret ? `new-password` : `off`,
          spellCheck: false,
          onChange: (event) => onChange(event.target.value),
        }),
      )
    }

    function LoginCard({ form, phase, error, canStore, onChange, onSubmit, onCancel }) {
      const busy = phase === `saving`
      const disabled = busy || canStore === false
      return h(`div`, { className: `bq-auth` },
        h(`div`, { className: `bq-auth-head` },
          h(`span`, { className: `bq-auth-title` }, `登录阿里云`),
          h(`span`, { className: `bq-auth-sub` }, `填入具备费用与成本只读权限的 AccessKey，登录后本面板直接显示余额与代金券`),
        ),
        h(`div`, { className: `bq-fields` },
          h(TextField, {
            label: `AccessKey ID`,
            value: form.accessKeyId,
            placeholder: `LTAI...`,
            disabled,
            onChange: (value) => onChange({ accessKeyId: value }),
          }),
          h(TextField, {
            label: `AccessKey Secret`,
            value: form.accessKeySecret,
            placeholder: `点右侧控制台链接创建后粘贴`,
            secret: true,
            disabled,
            onChange: (value) => onChange({ accessKeySecret: value }),
          }),
          h(TextField, {
            label: `SecurityToken（可选）`,
            value: form.securityToken,
            placeholder: `仅 STS 临时凭证需要`,
            secret: true,
            disabled,
            onChange: (value) => onChange({ securityToken: value }),
          }),
        ),
        h(`div`, { className: `bq-auth-foot` },
          h(`button`, {
            className: `bq-btn`,
            type: `button`,
            disabled,
            onClick: onSubmit,
          }, busy ? `正在校验…` : `登录并查询余额`),
          onCancel
            ? h(`button`, { className: `bq-btn`, type: `button`, disabled: busy, onClick: onCancel }, `取消`)
            : null,
          h(`a`, {
            className: `bq-link`,
            href: AK_CONSOLE,
            target: `_blank`,
            rel: `noreferrer noopener`,
          }, `没有 AccessKey？去阿里云控制台创建`),
        ),
        error ? h(`div`, { className: `bq-auth-error` }, error) : null,
        canStore === false
          ? h(`div`, { className: `bq-auth-error` }, `当前 profile 未装载 DSH 凭证库，无法在面板内保存密钥；请改用环境变量 ALIBABA_CLOUD_ACCESS_KEY_ID/SECRET 或插件配置。`)
          : null,
        h(`div`, { className: `bq-note` },
          `保存前会先用这组密钥调用一次 QueryAccountBalance 校验权限；通过后写入 DSH 凭证库（~/.dsh/.credentials.yaml，仅当前系统用户可读），随时可在本面板「退出登录」删除。` +
          `该 AccessKey 需要 RAM 权限 bss:DescribeAcccount 与 bss:DescribeCoupons。若插件配置里已写死 accessKeyId，配置优先于此处保存的密钥。`,
        ),
      )
    }

    /**
     * 读一次响应：先按文本读，再尽量解析成 JSON。
     *
     * 宿主对未声明的请求可能直接回空 body（例如 webserver 的 resource 路由只收
     * GET/HEAD，POST 会被回 405 空响应），此时 response.json() 必然抛错，只剩一个
     * 状态码可看。这里保留原始文本，好把「HTTP 405」变成能定位的报错。
     */
    async function readJsonResponse(response) {
      let text = ``
      try {
        text = await response.text()
      } catch {
        text = ``
      }
      let payload = null
      if (text) {
        try {
          payload = JSON.parse(text)
        } catch {
          payload = null
        }
      }
      return { payload, text, status: response.status }
    }

    function describeFailure({ payload, text, status }) {
      const detail = payload && Array.isArray(payload.errors) ? payload.errors[0] : null
      if (detail) return detail.code + ` — ` + detail.message + (detail.hint ? `\n` + detail.hint : ``)
      if (payload && typeof payload.message === `string` && payload.message) {
        return (payload.code ? payload.code + ` — ` : ``) + payload.message
      }
      const snippet = String(text || ``).replace(/\s+/g, ` `).trim().slice(0, 200)
      if (status === 405) {
        return `HTTP 405 — 宿主拒绝了这次请求（路由只实现了 GET）。这是插件 bug，请把这条信息反馈给插件作者。`
      }
      return `保存失败（HTTP ` + status + `）` + (snippet ? `：` + snippet : `（响应体为空）`)
    }

    function QuotaSection() {
      const [state, setState] = React.useState({ phase: `loading`, data: null, error: null })
      const [nonce, setNonce] = React.useState(0)
      const [authOpen, setAuthOpen] = React.useState(false)
      const [authPhase, setAuthPhase] = React.useState(`idle`)
      const [authError, setAuthError] = React.useState(``)
      const [flash, setFlash] = React.useState(``)
      const [form, setForm] = React.useState({ accessKeyId: ``, accessKeySecret: ``, securityToken: `` })

      React.useEffect(() => {
        let cancelled = false
        const url = `/bailian-quota/status.json` + (nonce > 0 ? `?refresh=1` : ``)
        fetch(url, { headers: { accept: `application/json` } })
          .then(readJsonResponse)
          .then((body) => {
            if (cancelled) return
            if (body.payload) setState({ phase: `ready`, data: body.payload, error: null })
            else setState({ phase: `ready`, data: null, error: new Error(describeFailure(body)) })
          })
          .catch((error) => { if (!cancelled) setState({ phase: `ready`, data: null, error }) })
        return () => { cancelled = true }
      }, [nonce])

      const data = state.data
      const errors = data && Array.isArray(data.errors) ? data.errors : []
      const warnings = data && Array.isArray(data.warnings) ? data.warnings : []
      const loading = state.phase === `loading`
      const notConfigured = errors.some((item) => item && item.code === `NOT_CONFIGURED`)
      const showAuth = authOpen || notConfigured
      const source = data && typeof data.credentialSource === `string` ? data.credentialSource : ``
      const signedInHere = source.indexOf(`DSH 凭证库`) === 0

      const patchForm = (patch) => setForm((current) => Object.assign({}, current, patch))

      async function submitLogin() {
        setAuthPhase(`saving`)
        setAuthError(``)
        try {
          const response = await fetch(`/bailian-quota/credentials`, {
            method: `POST`,
            headers: { 'content-type': `application/json`, accept: `application/json` },
            body: JSON.stringify(form),
          })
          const body = await readJsonResponse(response)
          const payload = body.payload
          if (payload && payload.ok && payload.status) {
            setState({ phase: `ready`, data: payload.status, error: null })
            setForm({ accessKeyId: ``, accessKeySecret: ``, securityToken: `` })
            setAuthPhase(`idle`)
            setAuthOpen(false)
            setFlash(`登录成功，已用这组 AccessKey 读取到最新额度。`)
            return
          }
          setAuthPhase(`idle`)
          setAuthError(describeFailure(body))
        } catch (error) {
          setAuthPhase(`idle`)
          setAuthError(`网络错误：` + String(error && error.message || error))
        }
      }

      async function signOut() {
        setAuthPhase(`saving`)
        setAuthError(``)
        try {
          const response = await fetch(`/bailian-quota/credentials`, { method: `DELETE`, headers: { accept: `application/json` } })
          const body = await readJsonResponse(response)
          const payload = body.payload
          setAuthPhase(`idle`)
          if (!payload || !payload.ok) {
            setAuthError(describeFailure(body))
            return
          }
          if (payload.status) setState({ phase: `ready`, data: payload.status, error: null })
          setFlash(`已退出登录，面板内保存的 AccessKey 已删除。`)
        } catch (error) {
          setAuthPhase(`idle`)
          setAuthError(`网络错误：` + String(error && error.message || error))
        }
      }

      return h(`div`, { className: `bq-section` },
        h(`div`, { className: `bq-head` },
          h(`h3`, { className: `bq-title` }, `阿里云百炼额度`),
          h(`span`, { className: `bq-sub` }, `费用与成本 OpenAPI · 可用额度 + 代金券`),
          h(`div`, { className: `bq-actions` },
            source ? h(`span`, { className: `bq-chip`, title: source }, source) : null,
            signedInHere
              ? h(`button`, {
                className: `bq-btn`,
                type: `button`,
                disabled: loading || authPhase === `saving`,
                onClick: () => setAuthOpen(true),
              }, `更换密钥`)
              : null,
            signedInHere
              ? h(`button`, {
                className: `bq-btn`,
                type: `button`,
                disabled: loading || authPhase === `saving`,
                onClick: signOut,
              }, `退出登录`)
              : null,
            h(`button`, {
              className: `bq-btn`,
              type: `button`,
              disabled: loading,
              onClick: () => setNonce((value) => value + 1),
            }, loading ? `查询中…` : `刷新`),
          ),
        ),

        flash ? h(`div`, { className: `bq-ok` }, flash) : null,

        showAuth
          ? h(LoginCard, {
            form,
            phase: authPhase,
            error: authError,
            canStore: data ? data.canStoreCredentials !== false : true,
            onChange: patchForm,
            onSubmit: submitLogin,
            onCancel: notConfigured ? null : () => { setAuthOpen(false); setAuthError(``) },
          })
          : null,

        state.error ? h(ErrorBox, { errors: [{ code: `CLIENT_ERROR`, message: String(state.error && state.error.message || state.error) }] }) : null,

        data ? h(React.Fragment, null,
          data.account ? h(AccountCards, { account: data.account }) : null,
          data.coupons ? h(`div`, null,
            h(`div`, { className: `bq-head` },
              h(`span`, { className: `bq-sub` }, `代金券 ${data.coupons.total} 张 · 余额合计 ` + money(data.coupons.balanceSum)),
            ),
            h(CouponsTable, { coupons: data.coupons }),
          ) : null,
          errors.length && !notConfigured ? h(ErrorBox, { errors }) : null,
          data.ok === false && !errors.length ? h(`div`, { className: `bq-error` }, h(`div`, { className: `bq-error-title` }, `未取得数据`), h(`pre`, null, `服务端没有返回可用额度或代金券。`)) : null,
          warnings.length ? h(`ul`, { className: `bq-warnlist` }, warnings.map((item) => h(`li`, { key: item }, item))) : null,
          h(`div`, { className: `bq-note` },
            `数据时间 ` + time(data.fetchedAt) + (data.cached ? `（缓存）` : `（实时）`) + ` · endpoint ` + (data.endpoint || `business.aliyuncs.com`),
          ),
        ) : loading ? h(`div`, { className: `bq-empty` }, `正在读取阿里云账单数据…`) : null,
      )
    }

    function apply(ctx) {
      injectCss()
      ctx.effect(() => ctx.locale.register(`dsh-plugin-bailian-quota`, {
        zh: { nav: `百炼额度` },
        en: { nav: `Bailian Quota` },
      }), `bailian-quota: dictionaries`)
      const locale = ctx.locale.bind(`dsh-plugin-bailian-quota`)
      ctx.slots.inject(`settings.section`, () => ctx.slots.register({
        name: `settings.section`,
        id: `bailian-quota`,
        order: 16,
        label: () => locale(`nav`),
      }, QuotaSection))
    }

    return { name: `dsh-plugin-bailian-quota`, inject: [`slots`, `locale`], apply }
  },
})