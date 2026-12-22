---
name: create-pr
description: 현재 브랜치의 변경사항을 분석해 한국어 제목과 본문을 작성하고 GitHub Pull Request를 생성한다. 사용자가 PR, 풀리퀘스트, 풀리퀘, "올려줘", "리뷰 요청할 수 있게 만들어줘", "create-pr"를 언급하거나 푸시한 브랜치를 리뷰 대상으로 넘기려 할 때 반드시 이 스킬을 사용한다. 커밋 작성(commit 스킬), 코드 수정, 머지에는 쓰지 않는다.
context: fork
allowed-tools: Read Glob Grep Bash
---

# Create PR

이 스킬은 fork된 별도 컨텍스트에서 돌아간다. 메인 대화의 내용은 보이지 않으므로, 판단 근거는 git 기록과 코드뿐이다. 추가 요청(예: "draft로", "리뷰어 지정")이 인자로 넘어오면 반영한다. 메인 대화를 오염시키지 않도록 최종 응답은 결과 요약만 짧게 돌려준다.

## 제약

- 도구는 Read, Glob, Grep, Bash뿐이다. 파일을 수정하지 않는다. 코드를 고치다 PR을 만들면 리뷰 대상과 PR 내용이 어긋난다.
- 커밋을 만들지 않는다. 미커밋 변경이 있으면 PR에 포함되지 않는다고 알리고 `/commit`을 안내한다.
- 머지하지 않는다. 강제 푸시(`--force`)를 하지 않는다. 되돌리기 어렵고 협업자의 작업을 덮을 수 있다.
- diff에 비밀 값(.env, API 키, 토큰)이 보이면 PR을 만들지 않고 중단해 알린다. 공개 저장소에서는 한 번 올라가면 회수할 수 없다.

## 절차

### 1. 사전 확인

```bash
git branch --show-current
git status --short
gh auth status
git remote show origin | grep "HEAD branch"
```

- `gh` 로그인이 없거나 origin이 없으면 필요한 조치를 알리고 끝낸다.
- 현재 브랜치가 기본 브랜치이면 PR을 만들 수 없다. 기본 브랜치 대비 커밋이 있으면 변경 성격에 맞는 새 브랜치(`feat/...`, `fix/...`)를 만들어 이어가고, 커밋이 없으면 알리고 끝낸다.

### 2. 변경사항 분석

```bash
BASE=<기본 브랜치>
git fetch origin $BASE
git log --oneline origin/$BASE..HEAD
git diff --stat origin/$BASE...HEAD
git diff origin/$BASE...HEAD
gh pr list --head "$(git branch --show-current)" --state open
```

- 커밋과 diff에서 목적과 영향 범위를 파악한다. diff만으로 의도가 안 보이면 Read, Grep으로 주변 코드를 확인한다.
- 같은 브랜치의 열린 PR이 이미 있으면 새로 만들지 않고 그 URL을 알린다.
- 프로젝트에 `AGENTS.md`가 있으면 읽고 테스트·커밋 규칙을 따른다.

### 3. 템플릿 선택과 작성

저장소 이름으로 템플릿을 고른다.

```bash
gh repo view --json name -q .name
```

| 저장소 이름 | 템플릿 | 언어 |
| --- | --- | --- |
| `react-component-generator` (이 프로젝트) | [references/template-kr.md](references/template-kr.md) | 한국어 |
| 그 외 모든 저장소 | [references/template-en.md](references/template-en.md) | English |

- 선택한 템플릿 파일 하나만 Read로 읽고, 그 안의 제목 규칙과 본문 구조를 그대로 따른다. 다른 템플릿은 읽지 않는다.
- 제목과 본문은 템플릿의 언어로 쓴다. 이 스킬 문서가 한국어여도 en 템플릿 대상 저장소의 PR은 영어로 쓴다. 그 저장소의 리뷰어가 읽기 때문이다.
- 템플릿 끝의 attribution 줄을 그대로 포함한다.
- 사실만 쓴다. 실행하지 않은 테스트를 통과했다고 쓰면 리뷰어가 잘못된 신뢰를 갖는다. 테스트는 `AGENTS.md`의 명령으로 직접 실행해도 된다.
- 리뷰어가 목록에서 제목만 보고 내용을 짐작할 수 있어야 한다.

### 4. 푸시와 PR 생성

```bash
git push -u origin <브랜치>
gh pr create --base $BASE --title "<제목>" --body "$(cat <<'EOF'
<본문>
EOF
)"
```

- 원격에 같은 이름의 브랜치가 있고 히스토리가 갈라져 있으면 푸시하지 말고 중단해 알린다.
- 기본은 일반 PR이다. 인자로 요청이 있을 때만 `--draft`를 붙인다.

### 5. 결과 보고

아래만 짧게 돌려준다.

- PR URL과 제목
- 사용한 템플릿(kr 또는 en)
- 포함된 커밋 수와 한 줄 요약
- 주의할 점 (미커밋 변경 제외, 테스트 미실행 등)

보고 자체는 한국어로 한다. 이 보고는 PR이 아니라 사용자에게 가는 글이다.
