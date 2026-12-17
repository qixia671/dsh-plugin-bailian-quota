/**
 * 签名逻辑回归测试：用阿里云官方文档里的 RPC 签名示例（DescribeRegions）做独立校验。
 * 运行：node test/sign.test.mjs
 */
import { createHmac } from 'node:crypto'
import assert from 'node:assert/strict'
import { signRequest, canonicalQuery, percentEncode, buildSignedUrl } from '../index.js'

const secret = 'testsecret'
const params = {
  AccessKeyId: 'testid',
  Action: 'DescribeRegions',
  Format: 'XML',
  SignatureMethod: 'HMAC-SHA1',
  SignatureNonce: '3ee8c1b8-83d3-44af-a94f-4e0ad82fd6cf',
  SignatureVersion: '1.0',
  Timestamp: '2016-02-23T12:46:24Z',
  Version: '2014-05-26',
}

// 阿里云文档给出的 StringToSign（注意 Timestamp 里的冒号被双重编码成 %253A）
const expectedStringToSign = 'GET&%2F&AccessKeyId%3Dtestid%26Action%3DDescribeRegions%26Format%3DXML'
  + '%26SignatureMethod%3DHMAC-SHA1%26SignatureNonce%3D3ee8c1b8-83d3-44af-a94f-4e0ad82fd6cf'
  + '%26SignatureVersion%3D1.0%26Timestamp%3D2016-02-23T12%253A46%253A24Z%26Version%3D2014-05-26'

const expectedSignature = createHmac('sha1', `${secret}&`).update(expectedStringToSign, 'utf8').digest('base64')

assert.equal(percentEncode('2016-02-23T12:46:24Z'), '2016-02-23T12%3A46%3A24Z')
assert.equal(percentEncode('/'), '%2F')
assert.equal(percentEncode("a b!*'()~_."), 'a%20b%21%2A%27%28%29~_.')
assert.equal(percentEncode('2016-02-23T12%3A46%3A24Z'), '2016-02-23T12%253A46%253A24Z')

const canonical = canonicalQuery(params)
assert.ok(canonical.startsWith('AccessKeyId=testid&Action=DescribeRegions&'), '参数必须按名字典序排列')
assert.equal(signRequest({ secret, params }), expectedSignature)
assert.equal(signRequest({ secret, params, method: 'GET' }), expectedSignature)

const url = buildSignedUrl({
  action: 'QueryAccountBalance',
  businessParams: {},
  credentials: { accessKeyId: 'testid', accessKeySecret: secret },
  endpoint: 'business.aliyuncs.com',
  nonce: 'fixed-nonce',
  timestamp: '2016-02-23T12:46:24Z',
})
assert.ok(url.startsWith('https://business.aliyuncs.com/?'), 'URL 必须指向配置的 endpoint')
assert.ok(url.includes('Action=QueryAccountBalance'))
assert.ok(url.includes('Format=JSON'))
assert.ok(/&Signature=[A-Za-z0-9%]+$/.test(url), 'URL 末尾必须是 URL 编码后的 Signature')

const stsUrl = buildSignedUrl({
  action: 'QueryCashCoupons',
  credentials: { accessKeyId: 'id', accessKeySecret: 'secret', securityToken: 'token-value' },
  endpoint: 'business.aliyuncs.com',
  nonce: 'n',
  timestamp: '2016-02-23T12:46:24Z',
})
assert.ok(stsUrl.includes('SecurityToken=token-value'), 'STS 临时凭证必须带上 SecurityToken')

console.log('ok — RPC 签名与 URL 构造全部通过')
console.log('signature:', expectedSignature)