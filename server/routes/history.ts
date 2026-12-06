import { Router } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { getFileHistory, saveFileHistory } from '../services/db.ts';

export function createHistoryRouter(): Router {
  const router = Router();

  router.get('/', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const records = getFileHistory(req.userId!);
      const history = records.map((item) => {
        const parsedDate = new Date(`${item.timestamp.replace(' ', 'T')}Z`);
        const seconds = Math.floor(parsedDate.getTime() / 1000);
        return {
          id: String(item.id),
          uid: item.uid,
          fileName: item.fileName,
          toolName: item.toolName,
          timestamp: { seconds },
        };
      });

      res.json({ success: true, history });
    } catch (error) {
      console.error('Error fetching history from SQLite:', error);
      res.status(500).json({ error: 'Failed to fetch file history' });
    }
  });

  router.post('/', requireAuth, (req: AuthenticatedRequest, res) => {
    const { fileName, toolName } = req.body ?? {};
    if (!fileName || !toolName) {
      res.status(400).json({ error: 'fileName and toolName are required' });
      return;
    }

    try {
      saveFileHistory(req.userId!, fileName, toolName);
      res.json({ success: true });
    } catch (error) {
      console.error('Error saving history to SQLite:', error);
      res.status(500).json({ error: 'Failed to save file history' });
    }
  });

  return router;
}
