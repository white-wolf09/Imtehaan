import path from 'node:path';
import JSZip from 'jszip';
import { extractText } from 'unpdf';
import { config } from '../config.js';
import { badRequest, HttpError } from '../lib/errors.js';
import { EXAM_KINDS, EXAM_TEMPLATES, MCQ_OPTION_COUNT } from '../lib/rules.js';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODELS_URL = 'https://api.groq.com/openai/v1/models';
const MAX_SOURCE_CHARS = 12000;
const RETRY_SOURCE_CHARS = 5000;
const MAX_QUESTIONS = 50;
const PREFERRED_MODELS = [
  'llama-3.1-8b-instant',
  'openai/gpt-oss-20b',
  'openai/gpt-oss-120b',
  'llama-3.3-70b-versatile',
];

function decodeXmlEntities(text) {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)));
}

function extractXmlParagraphs(xml, textTag, paragraphCloseTag) {
  const textRe = new RegExp(`<${textTag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${textTag}>`, 'g');
  const lines = [];
  for (const block of xml.split(paragraphCloseTag)) {
    let line = '';
    for (const m of block.matchAll(textRe)) line += decodeXmlEntities(m[1]);
    if (line.trim()) lines.push(line.trim());
  }
  return lines.join('\n');
}

export async function extractDocumentText(file) {
  if (!file?.buffer) return '';
  const ext = path.extname(file.originalname || '').toLowerCase();
  let raw = '';

  if (ext === '.txt' || ext === '.md') {
    raw = file.buffer.toString('utf8');
  } else if (ext === '.pdf') {
    try {
      const result = await extractText(new Uint8Array(file.buffer), { mergePages: true });
      raw = result?.text ?? '';
    } catch {
      throw badRequest('Could not read that PDF file. Make sure it is a valid PDF.');
    }
  } else if (ext === '.pptx') {
    try {
      const zip = await JSZip.loadAsync(file.buffer);
      const slidePaths = Object.keys(zip.files)
        .map((name) => ({ name, match: name.match(/^ppt\/slides\/slide(\d+)\.xml$/i) }))
        .filter((item) => item.match)
        .sort((a, b) => Number(a.match[1]) - Number(b.match[1]));
      const slides = [];
      for (const { name } of slidePaths) {
        const xml = await zip.files[name].async('string');
        const text = extractXmlParagraphs(xml, 'a:t', '</a:p>');
        if (text) slides.push(text);
      }
      raw = slides.join('\n\n');
    } catch {
      throw badRequest('Could not read that PowerPoint file. Make sure it is a valid .pptx file.');
    }
  } else if (ext === '.docx') {
    try {
      const zip = await JSZip.loadAsync(file.buffer);
      const docFile = zip.file('word/document.xml');
      if (!docFile) throw new Error('Missing document.xml');
      const xml = await docFile.async('string');
      raw = extractXmlParagraphs(xml, 'w:t', '</w:p>');
    } catch {
      throw badRequest('Could not read that Word document. Make sure it is a valid .docx file.');
    }
  } else {
    throw badRequest('Unsupported file type. Upload a PDF, PPTX, DOCX, or TXT file.');
  }

  const cleaned = raw.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (!cleaned) throw badRequest('No readable text was found in the uploaded file.');
  return clipSourceText(cleaned, MAX_SOURCE_CHARS);
}

function clipSourceText(text, maxChars) {
  if (text.length <= maxChars) return text;
  const part1 = Math.floor(maxChars * 0.45);
  const part2 = Math.floor(maxChars * 0.3);
  const part3 = maxChars - part1 - part2 - 12;
  const midStart = Math.floor((text.length - part2) / 2);
  return [
    text.slice(0, part1),
    text.slice(midStart, midStart + part2),
    text.slice(text.length - part3),
  ].join('\n...\n');
}

export function normalizeGeneratedQuestions(rawList, template, kind) {
  if (!Array.isArray(rawList)) return [];
  const defaultWrittenMarks = kind === 'quiz' ? 5 : 10;
  const out = [];

  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const text = String(item.text ?? '').trim();
    if (!text) continue;
    const title = String(item.title ?? '').trim().slice(0, 80);

    if (template === 'mcq') {
      const rawOptions = Array.isArray(item.options) ? item.options : [];
      const options = rawOptions
        .slice(0, MCQ_OPTION_COUNT)
        .map((o) => ({ text: String(typeof o === 'string' ? o : o?.text ?? '').trim() }))
        .filter((o) => o.text);
      if (options.length !== MCQ_OPTION_COUNT) continue;
      const idx = Number(item.correctIndex);
      const correctIndex = Number.isInteger(idx) && idx >= 0 && idx < MCQ_OPTION_COUNT ? idx : 0;
      const marks = Math.max(1, Math.round(Number(item.maxMarks) || 1));
      out.push({
        title,
        text,
        note: '',
        maxMarks: marks,
        keywords: [],
        rubric: [],
        options,
        correctIndex,
      });
    } else {
      const note = String(item.note ?? '').trim();
      const keywords = Array.isArray(item.keywords)
        ? item.keywords.map((k) => String(k ?? '').trim()).filter(Boolean).slice(0, 8)
        : [];
      let rubric = Array.isArray(item.rubric)
        ? item.rubric
            .map((r) => ({
              text: String(r?.text ?? '').trim(),
              points: Math.max(0, Math.round(Number(r?.points) || 0)),
            }))
            .filter((r) => r.text)
        : [];
      const rubricSum = rubric.reduce((sum, r) => sum + r.points, 0);
      let maxMarks = Math.max(1, Math.round(Number(item.maxMarks) || defaultWrittenMarks));
      if (rubric.length > 0) {
        if (rubricSum > 0) maxMarks = rubricSum;
        else rubric = [];
      }
      out.push({ title, text, note, maxMarks, keywords, rubric });
    }
  }
  return out;
}

function buildPrompts({ kind, template, topic, count, documentText }) {
  const examLabel = kind === 'quiz' ? 'Quiz' : 'Midterm / Final exam';
  const depthHint =
    kind === 'quiz'
      ? 'Keep questions concise and focused on key concepts suitable for a short quiz.'
      : 'Make questions thorough and well-suited for a Midterm / Final exam, testing conceptual understanding and application.';

  const schemaHint =
    template === 'mcq'
      ? `Return a JSON object: {"questions":[{"title":"short 2-4 word label","text":"question stem","maxMarks":1,"options":["opt A","opt B","opt C","opt D"],"correctIndex":0}]}. Each question MUST have exactly 4 distinct options and correctIndex 0..3.`
      : `Return a JSON object: {"questions":[{"title":"short 2-4 word label","text":"question text","note":"optional brief instruction","maxMarks":${kind === 'quiz' ? 5 : 10},"keywords":["concept 1","concept 2"],"rubric":[{"text":"criterion","points":3},{"text":"criterion","points":2}]}]}. Rubric points in each question MUST add up to maxMarks.`;

  const system = [
    `You are an expert university examiner creating a ${examLabel}.`,
    depthHint,
    `Generate exactly ${count} ${template === 'mcq' ? 'multiple-choice questions (MCQs)' : 'written/short-answer questions'}.`,
    schemaHint,
    'Respond with valid JSON only, no markdown fences or extra text.',
  ].join(' ');

  const parts = [];
  if (topic) parts.push(`Topic: ${topic}`);
  if (documentText) parts.push(`Reference Material:\n${documentText}`);
  parts.push(`Generate ${count} ${template === 'mcq' ? 'MCQs' : 'questions'} based on the above.`);

  return { system, user: parts.join('\n\n') };
}

async function callGroqChat({ apiKey, model, system, user, maxTokens, fetchImpl }) {
  let response;
  try {
    response = await fetchImpl(GROQ_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.4,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
      signal: AbortSignal.timeout(45000),
    });
  } catch (err) {
    if (err?.name === 'TimeoutError') throw new HttpError(504, 'AI generation timed out. Please try again.');
    throw new HttpError(502, 'Could not reach the Groq AI service. Check your internet connection.');
  }
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

function isModelAccessError(response, data) {
  const errCode = data?.error?.code || '';
  const errMsg = data?.error?.message || '';
  return response.status === 404 || errCode === 'model_not_found' || /does not exist|do not have access/i.test(errMsg);
}

function isTooLargeError(response, data) {
  const errCode = data?.error?.code || '';
  const errMsg = data?.error?.message || '';
  return response.status === 413 || errCode === 'rate_limit_exceeded' || /too large|TPM|reduce your message size/i.test(errMsg);
}

function isChatModel(id) {
  const lower = id.toLowerCase();
  return !lower.includes('whisper') && !lower.includes('orpheus') && !lower.includes('guard') && !lower.includes('tts');
}

async function pickAvailableGroqModel(apiKey, failedModel, fetchImpl) {
  try {
    const res = await fetchImpl(GROQ_MODELS_URL, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    const body = await res.json().catch(() => ({}));
    const ids = (body?.data ?? []).map((m) => m?.id).filter((id) => typeof id === 'string' && id !== failedModel && isChatModel(id));
    if (ids.length === 0) return null;
    for (const preferred of PREFERRED_MODELS) {
      if (ids.includes(preferred)) return preferred;
    }
    return ids[0];
  } catch {
    return null;
  }
}

export async function generateExamQuestions({ kind, template, topic, count, file, fetchImpl = fetch }) {
  if (!EXAM_KINDS.includes(kind)) throw badRequest('Choose Quiz or Midterm / Final');
  if (!EXAM_TEMPLATES.includes(template)) throw badRequest('Choose Written answers or MCQ test');

  const n = Number(count);
  if (!Number.isInteger(n) || n < 1 || n > MAX_QUESTIONS) {
    throw badRequest(`Number of questions must be a whole number between 1 and ${MAX_QUESTIONS}`);
  }

  const cleanTopic = String(topic ?? '').trim();
  const documentText = file ? await extractDocumentText(file) : '';
  if (!cleanTopic && !documentText) {
    throw badRequest('Enter a topic name or upload a document (PDF, PPTX, DOCX, TXT)');
  }

  const apiKey = String(config.groqApiKey ?? '').trim();
  if (!apiKey || apiKey === 'your_groq_api_key_here') {
    throw badRequest('Groq API key is not configured. Add your GROQ_API_KEY in backend/.env.');
  }

  let activeModel = config.groqModel;
  let maxTokens = Math.min(2500, Math.max(1000, n * 180));
  const { system, user } = buildPrompts({ kind, template, topic: cleanTopic, count: n, documentText });

  let { response, data } = await callGroqChat({ apiKey, model: activeModel, system, user, maxTokens, fetchImpl });

  if (!response.ok && isModelAccessError(response, data)) {
    const fallback = await pickAvailableGroqModel(apiKey, activeModel, fetchImpl);
    if (fallback) {
      activeModel = fallback;
      ({ response, data } = await callGroqChat({ apiKey, model: activeModel, system, user, maxTokens, fetchImpl }));
    }
  }

  if (!response.ok && isTooLargeError(response, data) && documentText.length > RETRY_SOURCE_CHARS) {
    const compact = buildPrompts({
      kind,
      template,
      topic: cleanTopic,
      count: n,
      documentText: clipSourceText(documentText, RETRY_SOURCE_CHARS),
    });
    maxTokens = Math.min(1800, maxTokens);
    ({ response, data } = await callGroqChat({ apiKey, model: activeModel, system: compact.system, user: compact.user, maxTokens, fetchImpl }));
  }

  if (!response.ok) {
    const msg = data?.error?.message || `Groq API error (${response.status})`;
    throw new HttpError(response.status === 401 ? 400 : 502, msg);
  }

  const rawContent = String(data?.choices?.[0]?.message?.content ?? '').trim();
  const content = rawContent.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new HttpError(502, 'AI returned an invalid response. Please try again.');
  }

  const questions = normalizeGeneratedQuestions(parsed?.questions, template, kind).slice(0, n);
  if (questions.length === 0) {
    throw new HttpError(502, 'AI could not generate valid questions from the provided input. Please try again.');
  }

  return questions;
}
