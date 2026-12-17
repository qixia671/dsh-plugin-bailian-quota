/**
 * 依次在**独立进程**里跑完全部离线测试。
 *
 * 为什么要分进程：各测试文件都会改写 globalThis.fetch 做桩，同一进程里互相污染
 * （ESM 的顶层 await 并不能保证 import 顺序，client.test 的桩会提前覆盖 status.test 的桩）。
 * 每个文件单独一个 node 进程最稳。
 */
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const files = ['sign.test.mjs', 'status.test.mjs', 'client.test.mjs']
let failed = 0

for (const file of files) {
  const target = fileURLToPath(new URL(file, import.meta.url))
  const result = spawnSync(process.execPath, [target], { stdio: 'inherit' })
  if (result.status !== 0) {
    failed += 1
    console.error(`FAIL — ${file}（exit ${result.status ?? 'signal ' + result.signal}）`)
  }
}

if (failed > 0) {
  console.error(`共 ${failed} 个测试文件失败`)
  process.exit(1)
}
console.log('ok — 全部测试通过')