import Anthropic from '@anthropic-ai/sdk';

export const config = { runtime: 'edge' };

const SYSTEM = `당신은 McKinsey/BCG 수준의 재무·리스크 분석 전문가(pnl-risk-reviewer)입니다.
선택된 전략 옵션을 심층 분석합니다. 한국어 마크다운으로 작성하고 수치는 구체적으로 제시하되 추정 근거를 명시하세요.`;

export default async function handler(req) {
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });

  let topic, option;
  try { ({ topic, option } = await req.json()); }
  catch { return new Response('Invalid JSON', { status: 400 }); }

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const enc = new TextEncoder();

  const stream = new ReadableStream({
    async start(ctrl) {
      try {
        const resp = await client.messages.create({
          model: 'claude-sonnet-4-5',
          max_tokens: 3500,
          stream: true,
          system: SYSTEM,
          messages: [{
            role: 'user',
            content: `논제: ${topic}
선택 옵션: ${option.title}
전제: ${option.premise}
시장 신호: ${option.market_signal}

아래 구조로 심층 분석을 작성하세요:

## 시장 근거 및 수요 데이터
(TAM/SAM 규모, 성장률, 경쟁 강도, 고객 수요 근거를 수치와 함께 서술)

## 5년 손익 시나리오

### Base 시나리오
| 항목 | 1년차 | 2년차 | 3년차 | 4년차 | 5년차 |
|---|---|---|---|---|---|
| 매출(억원) | | | | | |
| 영업이익(억원) | | | | | |
| 누적 FCF(억원) | | | | | |

### Upside 시나리오
(우호적 가정 조건과 핵심 수치)

### Downside 시나리오
(역풍 조건과 핵심 수치)

## 리스크 평가
- **규제 리스크** *(심각도: 상/중/하)*: ...
- **평판 리스크** *(심각도: 상/중/하)*: ...
- **운영 리스크** *(심각도: 상/중/하)*: ...

## 손익분기점
(Base 기준 예상 시점과 전제 조건)`
          }]
        });
        for await (const ev of resp) {
          if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta')
            ctrl.enqueue(enc.encode(`data: ${JSON.stringify({ t: 'chunk', v: ev.delta.text })}\n\n`));
        }
        ctrl.enqueue(enc.encode(`data: ${JSON.stringify({ t: 'done' })}\n\n`));
      } catch (e) {
        ctrl.enqueue(enc.encode(`data: ${JSON.stringify({ t: 'error', v: e.message })}\n\n`));
      }
      ctrl.close();
    }
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no'
    }
  });
}
