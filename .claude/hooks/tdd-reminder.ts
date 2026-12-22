// PostToolUse 훅 (Edit|Write): TDD 리마인더.
// src/ 또는 server/ 의 소스 파일을 수정했는데 같은 위치에 `.test.ts(x)`가 없으면 stderr에 한 줄 경고를 낸다.
// 경고만 하고 작업은 막지 않는다 (PostToolUse는 이미 실행된 뒤라 exit 2도 되돌리지 않는다).
import { existsSync } from 'node:fs'
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path'

const input = JSON.parse(await Bun.stdin.text())
const filePath: string = input?.tool_input?.file_path ?? ''
if (!filePath) process.exit(0)

const root = resolve(process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd())
const abs = resolve(root, filePath)
const rel = relative(root, abs).split(sep).join('/')

const isTarget = /^(src|server)\//.test(rel) && /\.(ts|tsx)$/.test(rel)
const isExcluded =
  /\.(test|spec)\.(ts|tsx)$/.test(rel) ||
  rel.endsWith('.d.ts') ||
  rel.startsWith('src/test/') ||
  rel.startsWith('src/types/') ||
  rel === 'src/main.tsx'

if (!isTarget || isExcluded) process.exit(0)

const ext = extname(abs)
const name = basename(abs, ext)
const dir = dirname(abs)
const hasTest = ['.test.ts', '.test.tsx'].some((suffix) => existsSync(join(dir, name + suffix)))

if (hasTest) process.exit(0)

console.error(`TDD 리마인더: ${rel}에 대응하는 테스트 파일(${name}.test.ts[x])이 없습니다. 테스트를 먼저 작성하세요.`)
process.exit(2)
