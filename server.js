const express = require('express');
const Anthropic = require('@anthropic-ai/sdk');
const path = require('path');

const app = express();
const PORT = 3000;
const MODEL = 'claude-sonnet-4-5';

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY
});

app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

function startSSE(res) {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
}

function send(res, obj) {
  res.write(`data: ${JSON.stringify(obj)}\n\n`);
}

async function runStream(res, params) {
  const stream = client.messages.stream(params);
  stream.on('text', (text) => send(res, { t: 'chunk', v: text }));
  stream.on('finalMessage', () => { send(res, { t: 'done' }); res.end(); });
  stream.on('error', (err) => { send(res, { t: 'error', v: err.message }); res.end(); });
}

// STEP 1 — market-customer-scanner: 전략 옵션 3가지 도출
app.post('/api/step1', async (req, res) => {
  startSSE(res);
  try {
    await runStream(res, {
      model: MODEL,
      max_tokens: 2048,
      system: `당신은 시장 인텔리전스 전문가(market-customer-scanner)입니다.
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
}`,
      messages: [{ role: 'user', content: `논제: ${req.body.topic}` }]
    });
  } catch (err) {
    send(res, { t: 'error', v: err.message });
    res.end();
  }
});

// STEP 2 — pnl-risk-reviewer: 선택 옵션 심층 분석
app.post('/api/step2', async (req, res) => {
  startSSE(res);
  const { topic, option } = req.body;
  try {
    await runStream(res, {
      model: MODEL,
      max_tokens: 3500,
      system: `당신은 McKinsey/BCG 수준의 재무·리스크 분석 전문가(pnl-risk-reviewer)입니다.
선택된 전략 옵션을 심층 분석합니다. 한국어 마크다운으로 작성하고 수치는 구체적으로 제시하되 추정 근거를 명시하세요.`,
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
  } catch (err) {
    send(res, { t: 'error', v: err.message });
    res.end();
  }
});

// STEP 3 — decision-brief-writer: 임원 결재 브리프
app.post('/api/step3', async (req, res) => {
  startSSE(res);
  const { topic, option, analysis } = req.body;
  try {
    await runStream(res, {
      model: MODEL,
      max_tokens: 2000,
      system: `당신은 임원 결재 문서 전문 컨설턴트(decision-brief-writer)입니다.
단언적이고 명확한 한국어로 작성하세요.
"검토 필요", "고려할 수 있음" 같은 모호한 표현은 절대 사용하지 마세요.`,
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
  } catch (err) {
    send(res, { t: 'error', v: err.message });
    res.end();
  }
});

app.listen(PORT, () => {
  console.log('\n  ✅ 전략 컨설팅 워크스테이션 실행 중');
  console.log(`  🌐 브라우저에서 열기: http://localhost:${PORT}\n`);
});
