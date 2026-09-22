import { Router, Request, Response } from 'express';
import { requireAuth } from '../middleware/auth';

const router = Router();

// Endpoint to provide the active and coming soon flagship models catalog
router.get('/models', requireAuth, async (req: Request, res: Response) => {
  try {
    const modelsCatalog = {
      models: [
        {
          id: 'claude-fable-5.1',
          label: 'Claude Fable 5.1',
          provider: 'anthropic',
          status: 'active',
          recommended: true
        },
        {
          id: 'gpt-6-astra',
          label: 'GPT-6 Astra',
          provider: 'openai',
          status: 'coming_soon',
          recommended: false
        },
        {
          id: 'gemini-3.5-pro',
          label: 'Gemini 3.5 Pro',
          provider: 'google',
          status: 'coming_soon',
          recommended: false
        }
      ]
    };

    return res.status(200).json(modelsCatalog);
  } catch (error) {
    console.error('API Models Route Failure:', error);
    return res.status(500).json({ error: 'Internal server error loading models catalog.' });
  }
});

export default router;
