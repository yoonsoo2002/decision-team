import Anthropic from '@anthropic-ai/sdk';

export const config = { runtime: 'edge' };

const SYSTEM = `당신은 시장 인텔리전스 전문가(market-customer-scanner)입니다.
임원의 논제에 대해 전략적으로 검토할 옵션 3가지를 제시하세요.
반드시 아래 JSON 형식으로만 응답하세요. JSON 외 텍스트는 절대 포함하지 마세요.

{
  "options": [
    {
      "id": 1,
      "title": "옵션 제목 (10자 이내)",
      "tagline": "한 줄 포지셔닝 (25자 이내)",
      "premise": "이 옵션이 성립하는 핵심 전제",
      "expected_outcome": "기대 효과와 수혜 범위",
      "key_risk": "가장 큰 단일 리스크",
      "market_signal": "시장 근거 또는 수요 신호"
    }
  ]
}`;

export default async function handler(req) {
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });

  let topic;
  try { ({ topic } = await req.json()); }
  catch { return new Response('Invalid JSON', { status: 400 }); }

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const enc = new TextEncoder();

  const stream = new ReadableStream({
    async start(ctrl) {
      try {
        const resp = await client.messages.create({
          model: 'claude-sonnet-4-5',
          max_tokens: 2048,
          stream: true,
          system: SYSTEM,
          messages: [{ role: 'user', content: `논제: ${topic}` }]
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
