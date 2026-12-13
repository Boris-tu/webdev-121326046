import express from 'express';
import path from 'node:path';
import { getUpcomingSessions } from '../services/sessions.mjs';

const router = express.Router();

router.get('/sessions', (req, res) => {
  if (!req.session.user) {
    return res.redirect('/login');
  }
  return res.sendFile(path.join(process.cwd(), 'public', 'sessions.html'));
});

router.get('/api/sessions', (req, res) => {
  if (!req.session.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const sessions = getUpcomingSessions();
  return res.json(sessions);
});

export default router;