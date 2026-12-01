import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { config } from '../../src/config.js';
import { extractDocumentText, normalizeGeneratedQuestions, generateExamQuestions } from '../../src/services/aiQuestions.js';
import { validateExam } from '../../src/lib/rules.js';

test('extractDocumentText reads TXT, PPTX, and DOCX files and rejects unsupported ones', async () => {
  const txt = await extractDocumentText({ originalname: 'notes.txt', buffer: Buffer.from('Binary search trees') });
  assert.equal(txt, 'Binary search trees');

  const pptxZip = new JSZip();
  pptxZip.file('ppt/slides/slide2.xml', '<p:sld><a:p><a:t>Second slide</a:t></a:p></p:sld>');
  pptxZip.file('ppt/slides/slide1.xml', '<p:sld><a:p><a:t>First &amp; main slide</a:t></a:p></p:sld>');
  const pptxBuf = await pptxZip.generateAsync({ type: 'nodebuffer' });
  const pptxText = await extractDocumentText({ originalname: 'lecture.pptx', buffer: pptxBuf });
  assert.equal(pptxText, 'First & main slide\n\nSecond slide');

  const docxZip = new JSZip();
  docxZip.file('word/document.xml', '<w:document><w:body><w:p><w:r><w:t>Hello</w:t></w:r><w:r><w:t> World</w:t></w:r></w:p></w:body></w:document>');
  const docxBuf = await docxZip.generateAsync({ type: 'nodebuffer' });
  const docxText = await extractDocumentText({ originalname: 'handout.docx', buffer: docxBuf });
  assert.equal(docxText, 'Hello World');

  await assert.rejects(
    () => extractDocumentText({ originalname: 'image.png', buffer: Buffer.from('x') }),
    /Unsupported file type/
  );
});

test('normalizeGeneratedQuestions enforces valid MCQ and descriptive shapes', () => {
  const mcqs = normalizeGeneratedQuestions(
    [
      { title: 'BST', text: 'Average search time?', maxMarks: 2, options: ['O(1)', 'O(log n)', 'O(n)', 'O(n^2)'], correctIndex: 1 },
      { text: 'Too few options', options: ['A', 'B'] },
    ],
    'mcq',
    'quiz'
  );
  assert.equal(mcqs.length, 1);
  assert.equal(mcqs[0].options.length, 4);
  assert.equal(mcqs[0].correctIndex, 1);

  const written = normalizeGeneratedQuestions(
    [
      {
        title: 'Hashing',
        text: 'Explain separate chaining.',
        maxMarks: 10,
        keywords: ['linked list', 'collision'],
        rubric: [
          { text: 'Definition', points: 3 },
          { text: 'Collision handling', points: 4 },
        ],
      },
    ],
    'descriptive',
    'midterm'
  );
  assert.equal(written.length, 1);
  assert.equal(written[0].maxMarks, 7); // aligned with rubric sum so validateExam passes
  assert.doesNotThrow(() =>
    validateExam({
      title: 'Midterm 1',
      course: 'CS-214',
      kind: 'midterm',
      template: 'descriptive',
      durationMin: 90,
      startsAt: new Date(Date.now() + 60000).toISOString(),
      endsAt: new Date(Date.now() + 7200000).toISOString(),
      questions: written,
    })
  );
});

test('generateExamQuestions validates inputs, placeholder key, and formats Groq responses', async () => {
  await assert.rejects(
    () => generateExamQuestions({ kind: 'quiz', template: 'mcq', topic: '', count: 5 }),
    /Enter a topic name or upload a document/
  );
  await assert.rejects(
    () => generateExamQuestions({ kind: 'quiz', template: 'mcq', topic: 'Graphs', count: 0 }),
    /between 1 and 50/
  );

  const prevKey = config.groqApiKey;
  try {
    config.groqApiKey = 'your_groq_api_key_here';
    await assert.rejects(
      () => generateExamQuestions({ kind: 'quiz', template: 'mcq', topic: 'Graphs', count: 3 }),
      /Groq API key is not configured/
    );

    config.groqApiKey = 'gsk_test_key';
    const mockFetch = async (_url, init) => {
      const payload = JSON.parse(init.body);
      assert.match(payload.messages[0].content, /Midterm \/ Final exam/);
      assert.match(payload.messages[1].content, /Topic: Operating Systems/);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  questions: [
                    { title: 'Paging', text: 'What is a page fault?', maxMarks: 1, options: ['A', 'B', 'C', 'D'], correctIndex: 2 },
                    { title: 'Deadlock', text: 'Which condition is required?', maxMarks: 1, options: ['W', 'X', 'Y', 'Z'], correctIndex: 0 },
                  ],
                }),
              },
            },
          ],
        }),
      };
    };

    const questions = await generateExamQuestions({
      kind: 'midterm',
      template: 'mcq',
      topic: 'Operating Systems',
      count: 2,
      fetchImpl: mockFetch,
    });
    assert.equal(questions.length, 2);
    assert.equal(questions[0].correctIndex, 2);
    assert.equal(questions[1].title, 'Deadlock');

    // Automatic fallback when the configured model is inaccessible
    const calls = [];
    const fallbackFetch = async (url, init) => {
      calls.push({ url, body: init?.body ? JSON.parse(init.body) : null });
      if (url.endsWith('/models')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: [{ id: 'whisper-large-v3' }, { id: 'openai/gpt-oss-120b' }] }),
        };
      }
      if (calls.length === 1) {
        return {
          ok: false,
          status: 404,
          json: async () => ({ error: { code: 'model_not_found', message: 'The model does not exist or you do not have access to it.' } }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({ questions: [{ title: 'OS', text: 'What is a thread?', maxMarks: 5 }] }) } }],
        }),
      };
    };
    const fallbackQuestions = await generateExamQuestions({
      kind: 'quiz',
      template: 'descriptive',
      topic: 'Threads',
      count: 1,
      fetchImpl: fallbackFetch,
    });
    assert.equal(fallbackQuestions.length, 1);
    assert.equal(calls[2].body.model, 'openai/gpt-oss-120b');

    // Automatic compact-text retry when Groq rejects for TPM / request too large
    const tpmCalls = [];
    const tpmFetch = async (_url, init) => {
      const body = JSON.parse(init.body);
      tpmCalls.push(body);
      if (tpmCalls.length === 1) {
        return {
          ok: false,
          status: 413,
          json: async () => ({ error: { code: 'rate_limit_exceeded', message: 'Request too large for model ... TPM Limit 8000' } }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({ questions: [{ title: 'OS', text: 'What is paging?', maxMarks: 5 }] }) } }],
        }),
      };
    };
    const tpmQuestions = await generateExamQuestions({
      kind: 'quiz',
      template: 'descriptive',
      topic: '',
      count: 1,
      file: { originalname: 'long.txt', buffer: Buffer.from('A'.repeat(11000)) },
      fetchImpl: tpmFetch,
    });
    assert.equal(tpmQuestions.length, 1);
    assert.equal(tpmCalls.length, 2);
    assert.ok(tpmCalls[1].messages[1].content.length < tpmCalls[0].messages[1].content.length);
  } finally {
    config.groqApiKey = prevKey;
  }
});
