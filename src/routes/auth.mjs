import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import {
  authenticateGoogleProfile,
  authenticateLocal,
  exchangeGoogleCode,
  getGoogleAuthUrl,
} from '../services/auth.mjs';
import { ServiceError } from '../services/sessions.mjs';

const router = express.Router();

function getRedirectUri(req) {
  return process.env.GOOGLE_REDIRECT_URI || `${req.protocol}://${req.get('host')}/auth/google/callback`;
}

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

router.get('/auth/google', (req, res) => {
  try {
    const state = crypto.randomBytes(16).toString('hex');
    req.session.oauthState = state;
    const url = getGoogleAuthUrl({ state, redirectUri: getRedirectUri(req) });
    return res.redirect(url);
  } catch (err) {
    if (err instanceof ServiceError) {
      return res.status(err.status).send(err.message);
    }
    return res.status(500).send('Unable to start Google sign-in');
  }
});

router.get('/auth/google/callback', async (req, res) => {
  try {
    const { code, state } = req.query;
    if (!code || !state || state !== req.session.oauthState) {
      return res.status(400).send('Invalid OAuth state or missing code');
    }
    delete req.session.oauthState;

    const profile = await exchangeGoogleCode({
      code: String(code),
      redirectUri: getRedirectUri(req),
    });
    const user = await authenticateGoogleProfile(profile);
    req.session.user = user;
    return res.redirect('/sessions');
  } catch (err) {
    if (err instanceof ServiceError) {
      return res.status(err.status).send(err.message);
    }
    return res.status(500).send('Google sign-in failed');
  }
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/login');
  });
});

export default router;