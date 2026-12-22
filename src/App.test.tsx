import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';

function stubApi() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/config') {
        return { ok: true, json: async () => ({ envKeys: { anthropic: false, google: false } }) };
      }
      const encoder = new TextEncoder();
      return {
        ok: true,
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(
              encoder.encode('{"type":"done","code":"render(<b>미리보기</b>)"}\n'),
            );
            controller.close();
          },
        }),
      };
    }),
  );
}

const saved = (key: string) => JSON.parse(localStorage.getItem(key) as string);

beforeEach(stubApi);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('App 새로고침 유지', () => {
  it('저장된 Provider와 API 키로 시작한다', () => {
    localStorage.setItem('rcg:provider', JSON.stringify('anthropic'));
    localStorage.setItem('rcg:apiKey', JSON.stringify('sk-ant-saved'));

    render(<App />);

    expect(screen.getByLabelText('Provider')).toHaveValue('anthropic');
    expect(screen.getByLabelText('API Key')).toHaveValue('sk-ant-saved');
  });

  it('저장값이 없으면 기본 Provider(google)와 빈 키로 시작한다', () => {
    render(<App />);
    expect(screen.getByLabelText('Provider')).toHaveValue('google');
    expect(screen.getByLabelText('API Key')).toHaveValue('');
  });

  it('API 키를 입력하면 저장된다', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByLabelText('API Key'), 'AIza-test');

    await waitFor(() => expect(saved('rcg:apiKey')).toBe('AIza-test'));
  });

  it('Provider를 바꾸면 선택이 저장되고 이전 provider의 키는 지워진다', async () => {
    localStorage.setItem('rcg:apiKey', JSON.stringify('AIza-old'));
    const user = userEvent.setup();
    render(<App />);

    await user.selectOptions(screen.getByLabelText('Provider'), 'anthropic');

    await waitFor(() => {
      expect(saved('rcg:provider')).toBe('anthropic');
      expect(saved('rcg:apiKey')).toBe('');
    });
  });

  it('생성하면 프롬프트 히스토리에 기록되고 화면에 최근 프롬프트로 나타난다', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByLabelText('API Key'), 'AIza-test');
    await user.type(screen.getByRole('textbox', { name: '무엇을 만들까요?' }), '프로필 카드');
    await user.click(screen.getByRole('button', { name: '컴포넌트 생성' }));

    await waitFor(() => expect(saved('rcg:promptHistory')).toEqual(['프로필 카드']));
    expect(await screen.findByText('최근 프롬프트')).toBeInTheDocument();
  });

  it('생성에 실패한 프롬프트는 히스토리에 기록하지 않는다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/config') {
          return { ok: true, json: async () => ({ envKeys: { anthropic: false, google: false } }) };
        }
        return { ok: false, json: async () => ({ error: 'API 키가 올바르지 않습니다' }) };
      }),
    );
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByLabelText('API Key'), 'wrong-key');
    await user.type(screen.getByRole('textbox', { name: '무엇을 만들까요?' }), '로그인 폼');
    await user.click(screen.getByRole('button', { name: '컴포넌트 생성' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('API 키가 올바르지 않습니다');
    expect(screen.queryByText('최근 프롬프트')).not.toBeInTheDocument();
    expect(localStorage.getItem('rcg:promptHistory')).toBe('[]');
  });

  it('저장된 히스토리에 중복이 있어도 한 번만 보여준다', () => {
    localStorage.setItem('rcg:promptHistory', JSON.stringify(['a', 'a', ' a ']));
    render(<App />);
    expect(screen.getAllByRole('button', { name: 'a' })).toHaveLength(1);
  });

  it('생성한 컴포넌트가 새로고침(재마운트) 후에도 남아 있다', async () => {
    const user = userEvent.setup();
    const first = render(<App />);

    await user.type(screen.getByLabelText('API Key'), 'AIza-test');
    await user.type(screen.getByRole('textbox', { name: '무엇을 만들까요?' }), '프로필 카드');
    await user.click(screen.getByRole('button', { name: '컴포넌트 생성' }));
    expect(await screen.findByText('생성된 컴포넌트 1개')).toBeInTheDocument();
    first.unmount();

    render(<App />);
    expect(screen.getByText('생성된 컴포넌트 1개')).toBeInTheDocument();
  });

  it('기록 지우기를 누르면 히스토리가 비워지고 저장소에도 반영된다', async () => {
    localStorage.setItem('rcg:promptHistory', JSON.stringify(['a', 'b']));
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: '기록 지우기' }));

    await waitFor(() => expect(saved('rcg:promptHistory')).toEqual([]));
    expect(screen.queryByText('최근 프롬프트')).not.toBeInTheDocument();
  });
});
