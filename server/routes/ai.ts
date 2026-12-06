import fs from 'fs';
import { Router } from 'express';
import type { Multer } from 'multer';
import { ThinkingLevel } from '@google/genai';
import {
  FAST_TEXT_MODEL,
  ULTRA_FAST_MODEL,
  getFastGenerationConfig,
  getGemini,
  handleGeminiError,
} from '../services/gemini.ts';
import {
  extractTextPipeline,
  extractTextPipelineStream,
  streamScannedFileWithGemini,
} from '../services/pdfPipeline.ts';
import { validateAiPrompt } from '../services/validators.ts';

const USER_API_KEY_HEADER = 'x-user-gemini-key';

const IMAGE_OCR_PROMPT =
  'أنت خبير OCR دقيق جداً وملتزم بنقل النص كما هو بالتفصيل. استخرج جميع النصوص من هذه الصورة بدقة متناهية كما هي وبأكملها، سواء كانت باللغة العربية أو الإنجليزية. لا تضف أي تعليقات توضيحية، ولا تقم بتلخيص أو حذف أي شيء من النص. فقط أرجع النص الأصلي بالكامل وبنفس التنسيق.';

function safeUnlink(filePath?: string): void {
  if (!filePath || !fs.existsSync(filePath)) return;
  try {
    fs.unlinkSync(filePath);
  } catch (error) {
    console.error('Failed to delete temp file:', error);
  }
}

function initSseResponse(res: import('express').Response): void {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
}

function sendSseEvent(res: import('express').Response, payload: Record<string, unknown>): void {
  if (!res.writableEnded) {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  }
}

export function createAiRouter(upload: Multer): Router {
  const router = Router();

  router.post('/gemini', async (req, res) => {
    try {
      const contentType = req.headers['content-type'];
      if (!contentType?.includes('application/json')) {
        res.status(415).json({ error: 'Content-Type غير صحيح' });
        return;
      }

      const cleanPrompt = validateAiPrompt(req.body?.prompt);
      const userApiKey = req.header(USER_API_KEY_HEADER)?.trim() || undefined;
      const ai = getGemini(userApiKey);

      const result = await ai.models.generateContent({
        model: FAST_TEXT_MODEL,
        contents: [{ role: 'user', parts: [{ text: cleanPrompt }] }],
        config: getFastGenerationConfig(),
      });

      res.json({ result: result.text || '' });
    } catch (error) {
      const friendlyError = handleGeminiError(error);
      res.status(500).json({ error: friendlyError.message });
    }
  });

  router.post('/gemini/stream', async (req, res) => {
    let clientClosed = false;
    req.on('close', () => {
      clientClosed = true;
    });

    try {
      const contentType = req.headers['content-type'];
      if (!contentType?.includes('application/json')) {
        res.status(415).json({ error: 'Content-Type غير صحيح' });
        return;
      }

      const cleanPrompt = validateAiPrompt(req.body?.prompt);
      const userApiKey = req.header(USER_API_KEY_HEADER)?.trim() || undefined;
      const ai = getGemini(userApiKey);

      initSseResponse(res);

      const stream = await ai.models.generateContentStream({
        model: FAST_TEXT_MODEL,
        contents: [{ role: 'user', parts: [{ text: cleanPrompt }] }],
        config: getFastGenerationConfig(),
      });

      for await (const chunk of stream) {
        if (clientClosed) break;
        const text = chunk.text || '';
        if (text) {
          sendSseEvent(res, { text });
        }
      }

      if (!clientClosed) {
        sendSseEvent(res, { done: true });
      }
      res.end();
    } catch (error) {
      const friendlyError = handleGeminiError(error);
      if (res.headersSent) {
        sendSseEvent(res, { error: friendlyError.message });
        res.end();
      } else {
        res.status(500).json({ error: friendlyError.message });
      }
    }
  });

  router.post('/gemini/verify', async (req, res) => {
    try {
      const userApiKey = req.header(USER_API_KEY_HEADER)?.trim();
      if (!userApiKey) {
        res.status(400).json({ error: 'يرجى إدخال مفتاح API للتحقق منه.' });
        return;
      }

      const ai = getGemini(userApiKey);
      await ai.models.generateContent({
        model: ULTRA_FAST_MODEL,
        contents: [{ role: 'user', parts: [{ text: 'ping' }] }],
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      });

      res.json({ valid: true });
    } catch (error) {
      const friendlyError = handleGeminiError(error);
      res.status(400).json({ valid: false, error: friendlyError.message });
    }
  });

  router.post('/ocr', upload.single('file'), async (req, res) => {
    const filePath = req.file?.path;
    try {
      if (!req.file || !filePath) {
        res.status(400).json({ error: 'الرجاء إرفاق ملف للـ OCR (صورة أو PDF).' });
        return;
      }

      const userApiKey = req.header(USER_API_KEY_HEADER)?.trim() || undefined;
      const isPdf =
        req.file.mimetype === 'application/pdf' ||
        req.file.originalname.toLowerCase().endsWith('.pdf');

      let extractedText = '';

      if (isPdf) {
        extractedText = await extractTextPipeline(filePath, userApiKey);
      } else {
        const base64Data = (await fs.promises.readFile(filePath)).toString('base64');
        const ai = getGemini(userApiKey);

        const result = await ai.models.generateContent({
          model: FAST_TEXT_MODEL,
          contents: [
            {
              inlineData: {
                data: base64Data,
                mimeType: req.file.mimetype || 'image/jpeg',
              },
            },
            { text: IMAGE_OCR_PROMPT },
          ],
          config: getFastGenerationConfig(),
        });

        extractedText = result.text || '';
      }

      safeUnlink(filePath);
      res.json({ text: extractedText });
    } catch (error) {
      safeUnlink(filePath);
      const friendlyError = handleGeminiError(error);
      res.status(500).json({ error: friendlyError.message });
    }
  });

  router.post('/ocr/stream', upload.single('file'), async (req, res) => {
    const filePath = req.file?.path;
    let clientClosed = false;
    req.on('close', () => {
      clientClosed = true;
    });

    try {
      if (!req.file || !filePath) {
        res.status(400).json({ error: 'الرجاء إرفاق ملف للـ OCR (صورة أو PDF).' });
        return;
      }

      const userApiKey = req.header(USER_API_KEY_HEADER)?.trim() || undefined;
      const isPdf =
        req.file.mimetype === 'application/pdf' ||
        req.file.originalname.toLowerCase().endsWith('.pdf');

      initSseResponse(res);

      const emitChunk = (text: string) => {
        if (!clientClosed && text) {
          sendSseEvent(res, { text });
        }
      };

      if (isPdf) {
        await extractTextPipelineStream(filePath, emitChunk, userApiKey);
      } else {
        await streamScannedFileWithGemini(
          filePath,
          req.file.mimetype || 'image/jpeg',
          emitChunk,
          userApiKey
        );
      }

      safeUnlink(filePath);
      if (!clientClosed) {
        sendSseEvent(res, { done: true });
      }
      res.end();
    } catch (error) {
      safeUnlink(filePath);
      const friendlyError = handleGeminiError(error);
      if (res.headersSent) {
        sendSseEvent(res, { error: friendlyError.message });
        res.end();
      } else {
        res.status(500).json({ error: friendlyError.message });
      }
    }
  });

  return router;
}
