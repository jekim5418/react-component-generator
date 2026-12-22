export const MAX_PROMPT_LENGTH = 500;

export interface PromptValidation {
  valid: boolean;
  length: number;
  error?: string;
}

export function validatePrompt(prompt: string): PromptValidation {
  // 전송 시 trim된 값이 쓰이므로 같은 기준으로 센다. 서로게이트 쌍은 한 글자로 센다.
  const length = Array.from(prompt.trim()).length;

  if (length > MAX_PROMPT_LENGTH) {
    return {
      valid: false,
      length,
      error: `프롬프트는 ${MAX_PROMPT_LENGTH}자 이하로 입력해주세요. (현재 ${length}자)`,
    };
  }

  return { valid: true, length };
}
