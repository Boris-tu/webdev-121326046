import express from 'express';
import path from 'node:path';
import { authenticateLocal } from '../services/auth.mjs';

const router = express.Router();

router.get('/login', (req, res) => {
  res.sendFile(path.join(process.cwd(), 'public', 'login.html'));
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const user = await authenticateLocal(email, password);
    if (!user) {
      return res.status(401).send('Invalid email or password');
    }
    req.session.user = user;
    return res.redirect('/sessions');
  } catch (err) {
    return next(err);
  }
});

export default router;