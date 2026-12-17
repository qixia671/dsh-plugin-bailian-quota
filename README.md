# dsh-plugin-bailian-quota

在 DeepSeek Harness 里查看**阿里云百炼平台**的额度与代金券：

- **设置面板**：设置 → 「百炼额度」，一屏看到可用额度、现金余额、信用额度、代金券清单（面额 / 剩余余额 / 状态 / 有效期 / 适用范围）；
- **工具 `bailian_quota`**：让 agent 直接读额度（支持只看 N 天内到期的券、强制刷新）；
- **只读 HTTP 路由** `/bailian-quota/status.json`：面板与脚本共用同一份数据。

数据来自阿里云「费用与成本」OpenAPI（BSS，`business.aliyuncs.com`）：

| API | 内容 | 需要的 RAM 权限 |
| --- | --- | --- |
| `QueryAccountBalance` | 可用额度、现金余额、信用额度、信控额度上限 | `bss:DescribeAcccount` |
| `QueryCashCoupons` | 代金券面额、余额、状态、生效/到期时间 | `bss:DescribeCoupons` |

> 注意：`DASHSCOPE_API_KEY`（`sk-` 开头）是百炼模型的调用密钥，**不能**用于费用与成本 OpenAPI；这里需要阿里云账号 / RAM 用户的 AccessKey。

## 安装

从 GitHub 克隆后安装：

```powershell
git clone https://github.com/qixia671/dsh-plugin-bailian-quota.git
```

然后在 DSH 里用插件管理器指向克隆下来的目录（安装后 profile 会加载本插件）：

```
plugin_manager install_bundle  <克隆下来的目录>
```

也可以直接把本地目录塞进去，效果一样：

```
plugin_manager install_bundle  D:\deepseek harness\人设\dsh-plugin-bailian-quota
```

也可以手动把目录放进 `~/.dsh/profiles/<profile>/node_modules/`，并在该 profile 的 `package.json` → `dsh.profile.bundles` 里加上 `dsh-plugin-bailian-quota`。

安装后在 **设置 → 百炼额度** 打开面板（首次进入需要刷新一次 Web 页面让客户端插件加载）。

## 登录 / 配置凭证

### 方式一：在面板里登录（推荐）

打开 **设置 → 百炼额度**，面板会显示「登录阿里云」卡片：

1. 填 `AccessKey ID`、`AccessKey Secret`（STS 临时凭证再填 `SecurityToken`）；
2. 点「登录并查询余额」——插件会先用这组密钥调一次 `QueryAccountBalance` 校验，通过后写入 **DSH 凭证库**（`~/.dsh/.credentials.yaml`，仅当前系统用户可读），并立刻显示额度；
3. 之后面板右上角出现「更换密钥」「退出登录」，退出即从凭证库删除这三条引用。

写入的是凭证库里这三个引用名（与阿里云官方环境变量同名，方便被其它工具复用）：

```
ALIBABA_CLOUD_ACCESS_KEY_ID
ALIBABA_CLOUD_ACCESS_KEY_SECRET
ALIBABA_CLOUD_SECURITY_TOKEN     # 仅 STS 临时凭证
```

需要先在[阿里云控制台创建 AccessKey](https://ram.console.aliyun.com/manage/ak)。**阿里云费用与成本 OpenAPI 不支持网页账号的 OAuth 登录**：它只认 AccessKey（或 STS 临时凭证），所以「登录」这一步就是把 AK 交给 DSH 凭证库保管，而不是跳转阿里云网页。

### 方式二：插件配置

在 `~/.dsh/profiles/<profile>/cordis.patch.yml` 末尾追加一段覆盖（覆盖会替换整份 config，所以字段要写全）：

```yaml
- id: bailian-quota
  config:
    accessKeyId: LTAI...
    accessKeySecret: ...
    # securityToken: ...        # STS 临时凭证才需要
    # endpoint: business.aliyuncs.com
    cacheSeconds: 60
```

保存后重启 Web 宿主（或重新启用一次插件）生效。**配置优先于面板里保存的密钥**：两者都存在时用配置里的。

### 方式三：环境变量

`ALIBABA_CLOUD_ACCESS_KEY_ID` / `ALIBABA_CLOUD_ACCESS_KEY_SECRET`（可选 `ALIBABA_CLOUD_SECURITY_TOKEN`）。

### 方式四：aliyun CLI 的 profile

`aliyun configure` 之后读取 `~/.aliyun/config.json`；`aliyunProfile` 不填时取第一个带 AK 的 profile。

解析优先级：插件配置 → DSH 凭证库（面板登录）→ 环境变量 → `~/.aliyun/config.json`。面板上方的小标签会显示当前实际用的是哪一份。

### RAM 权限

给该 AccessKey 对应的 RAM 用户授予这两条系统策略之外的权限（最小权限）：

```json
{
  "Version": "1",
  "Statement": [
    { "Effect": "Allow", "Action": ["bss:DescribeAcccount", "bss:DescribeCoupons"], "Resource": "*" }
  ]
}
```

权限不足时插件会直接把缺失的权限名提示出来。

## 使用

- 设置面板：设置 → 百炼额度；未登录时先出现登录卡片，登录后显示额度；右上角「刷新」跳过 60 秒缓存。
- 让 agent 查询：直接说「查一下百炼额度」/「还有多少代金券快过期了」，agent 会调用 `bailian_quota`。
- 命令行自测（端口取当前 DSH Web 地址，默认 `http://127.0.0.1:9994`；桌面端会带 token，直接 curl 可能返回 403，属正常）：

  ```powershell
  curl.exe http://127.0.0.1:9994/bailian-quota/status.json
  curl.exe "http://127.0.0.1:9994/bailian-quota/status.json?refresh=1&expiryWithinDays=30"
  ```

  参数：`account=0` 不查余额、`coupons=0` 不查代金券、`expiryWithinDays=N`（只看 N 天内到期）、`refresh=1` 跳过缓存。

## 常见问题

| 现象 | 原因 / 处理 |
| --- | --- |
| `NOT_CONFIGURED` | 四种凭证来源都没命中，按上文任选一种配置。 |
| `Forbidden.RAM` / `NoPermission` | AK 没有 `bss:DescribeAcccount`、`bss:DescribeCoupons` 权限。 |
| `SignatureDoesNotMatch` | AK ID 与 Secret 不成对，或复制时带了空格/引号。 |
| 面板显示「正在读取…」不动 | 面板启动时读不到路由：确认插件已启用，并刷新页面；路由只在 DSH Web 进程内可用。 |
| 点「登录并查询余额」提示 `保存失败（HTTP 405）` | 旧版本的 bug：写入路由当时注册成 `resource` 型，而 DSH 宿主的 resource 路由只应答 GET/HEAD，POST 在进入插件前就被回 405。v0.2.1 起改成 `handler` 型；升级后刷新页面即可。 |
| 点「登录并查询余额」提示 `CREDENTIAL_STORE_UNAVAILABLE` | 当前 profile 未装载 DSH 凭证库，改用环境变量或插件配置。 |
| 代金券为空但账号里明明有 | 该 AK 无 `bss:DescribeCoupons` 权限，或券不在默认分页范围内（面板只展示默认返回的一页）。 |

## 安全说明

- 面板登录写入的是 DSH 凭证库 `~/.dsh/.credentials.yaml`（版本化 YAML，文件权限仅当前系统用户可读；agent 的进程与你同用户，故它属于「不主动交给 agent」而非强隔离）。可在面板「退出登录」删除。
- 若用插件配置方式，AccessKey 会以明文写在 `cordis.patch.yml` 里；建议用 RAM 子账号的最小权限 AK。
- `/bailian-quota/status.json` 与 `/bailian-quota/credentials` 没有额外鉴权，但只监听 DSH 自身的本地 Web 端口；不要把它反代到公网。
- 除 DSH 凭证库（登录时）外，插件不写任何文件到磁盘，只读阿里云账单接口；进程内缓存最多 60 秒、16 份。

## 开发

```
node test/run-all.mjs   # = 下面三个文件各自独立进程跑一遍（互不污染 globalThis）
node test/sign.test.mjs      # 用阿里云官方签名示例向量校验 RPC 签名
node test/status.test.mjs    # 假 fetch 跑通「注册 → 查询 → 归一化 → 渲染 → 路由 → 面板登录」
node test/client.test.mjs    # 桩件跑通客户端「加载 → 槽位注册 → 首屏 → 登录卡片 → 提交」
```

> 注意别把三个测试 import 进同一个进程：它们都会改写 `globalThis.fetch` 做桩，而 ESM 的顶层 `await` 并不能保证 import 顺序，会互相覆盖。`test/run-all.mjs` 用子进程隔离。

宿主代码 `index.js`（工具 + 两条路由 + 签名 + 凭证解析）、客户端代码 `client.js`（`settings.section` 面板），零外部依赖。

## 许可证

[MIT](LICENSE)