import Anthropic from '@anthropic-ai/sdk';

export const config = { runtime: 'edge' };

const SYSTEM = `당신은 임원 결재 문서 전문 컨설턴트(decision-brief-writer)입니다.
단언적이고 명확한 한국어로 작성하세요.
"검토 필요", "고려할 수 있음" 같은 모호한 표현은 절대 사용하지 마세요.`;

export default async function handler(req) {
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });

  let topic, option, analysis;
  try { ({ topic, option, analysis } = await req.json()); }
  catch { return new Response('Invalid JSON', { status: 400 }); }

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const enc = new TextEncoder();

  const stream = new ReadableStream({
    async start(ctrl) {
      try {
        const resp = await client.messages.create({
          model: 'claude-sonnet-4-5',
          max_tokens: 2000,
          stream: true,
          system: SYSTEM,
          messages: [{
            role: 'user',
            content: `논제: ${topic}
선택 옵션: ${option.title}

분석 결과:
${analysis}

위를 바탕으로 임원 결재용 한 장 브리프를 작성하세요:

## 권고
> [출시 / 보류 / 조건부 출시] — [이유를 포함한 단언적 한 문장]

## 근거 (3가지)
1. **[제목]**: [1-2문장, 수치 포함]
2. **[제목]**: [1-2문장]
3. **[제목]**: [1-2문장]

## 핵심 리스크 (3가지)
1. **[제목]** *(심각도: 상/중/하)*: [1-2문장]
2. **[제목]** *(심각도: 상/중/하)*: [1-2문장]
3. **[제목]** *(심각도: 상/중/하)*: [1-2문장]

## 다음 액션
- **[담당 부서]**: [기한까지 구체적 결과물]

## 옵션 비교
| 옵션 | 기대 수익 | 주요 리스크 | 실행 난이도 | 권고 |
|------|-----------|-------------|-------------|------|
| 즉시 출시 | | | | |
| 보류 | | | | |
| 조건부 출시 | | | | |`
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
