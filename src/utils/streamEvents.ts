export type StreamEvent =
  | { type: 'delta'; text: string }
  | { type: 'code'; code: string }
  | { type: 'done'; code: string }
  | { type: 'error'; error: string };

/** 스트림 이벤트를 현재까지 누적된 코드에 적용한다. */
export function applyStreamEvent(code: string, event: StreamEvent): string {
  switch (event.type) {
    case 'delta':
      return code + event.text;
    case 'code':
    case 'done':
      return event.code;
    default:
      return code;
  }
}
