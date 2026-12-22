// PreToolUse 훅: git commit 직전에 `bun run test`를 실행한다.
// 테스트가 하나라도 실패하면 exit 2로 도구 호출을 차단하고, 사유를 Claude에게 전달한다.
import { spawnSync } from 'node:child_process'

const GIT_COMMIT = /\bgit\s+(?:(?:-[a-zA-Z]\s+\S+|--[\w-]+(?:=\S+)?)\s+)*commit\b/

const input = JSON.parse(await Bun.stdin.text())
const command: string = input?.tool_input?.command ?? ''

if (!GIT_COMMIT.test(command)) process.exit(0)

const cwd = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd()
const result = spawnSync('bun', ['run', 'test'], {
  cwd,
  encoding: 'utf8',
  shell: process.platform === 'win32',
})

if (result.status === 0) process.exit(0)

const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`.trim()
const tail = output.split('\n').slice(-40).join('\n')
console.error(
  `커밋 차단: 테스트가 실패했습니다 (exit ${result.status ?? result.error?.message}).\n` +
    '모든 테스트를 통과시킨 뒤 다시 커밋하세요. 훅을 우회하거나 비활성화하지 마세요.\n\n' +
    tail,
)
process.exit(2)
