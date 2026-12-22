function parseLine(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    throw new Error('응답을 해석할 수 없습니다. 다시 시도해주세요.');
  }
}

/**
 * 청크 단위로 NDJSON 텍스트를 받아 완결된 줄을 객체로 파싱하는 파서를 만든다.
 * 개행 없이 끝난 마지막 줄은 스트림이 끝난 뒤 `parse('\n')`으로 마저 꺼낸다.
 */
export function createNdjsonParser(): (chunk: string) => unknown[] {
  let buffer = '';
  return (chunk) => {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    return lines.filter((line) => line.trim() !== '').map(parseLine);
  };
}
