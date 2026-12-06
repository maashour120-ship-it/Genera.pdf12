import fs from 'fs';
import { Router } from 'express';
import type { Multer } from 'multer';
import { handleGeminiError } from '../services/gemini.ts';
import { answerQuestionWithRAG } from '../services/geminiCaching.ts';
import { extractTextPipeline } from '../services/pdfPipeline.ts';
import { vectorizeAndStore } from '../services/ragVectorStore.ts';

function safeUnlink(filePath?: string): void {
  if (!filePath || !fs.existsSync(filePath)) return;
  try {
    fs.unlinkSync(filePath);
  } catch (error) {
    console.error('Failed to delete temp file:', error);
  }
}

export function createPipelineRouter(upload: Multer): Router {
  const router = Router();

  router.post('/upload', upload.single('file'), async (req, res) => {
    const filePath = req.file?.path;
    try {
      if (!req.file || !filePath) {
        res.status(400).json({ error: 'الرجاء إرفاق ملف PDF.' });
        return;
      }

      const userApiKey = req.header('x-user-gemini-key')?.trim() || undefined;
      const documentId = `doc-${Date.now()}`;
      const fullText = await extractTextPipeline(filePath, userApiKey);
      await vectorizeAndStore(fullText, documentId, userApiKey);
      safeUnlink(filePath);

      res.json({
        success: true,
        documentId,
        message: 'تم معالجة الملف وتخزينه بنجاح!',
      });
    } catch (error) {
      safeUnlink(filePath);
      const friendlyError = handleGeminiError(error);
      res.status(500).json({ error: friendlyError.message });
    }
  });

  router.post('/ask', async (req, res) => {
    try {
      const { documentId, question } = req.body ?? {};
      if (!documentId || !question) {
        res.status(400).json({ error: 'يرجى توفير documentId والسؤال.' });
        return;
      }

      const userApiKey = req.header('x-user-gemini-key')?.trim() || undefined;
      const answer = await answerQuestionWithRAG(question, documentId, userApiKey);
      res.json({ answer });
    } catch (error) {
      const friendlyError = handleGeminiError(error);
      res.status(500).json({ error: friendlyError.message });
    }
  });

  return router;
}
