import bcrypt from 'bcrypt';
import {
  createUser,
  findUserByEmail,
  findUserByGoogleId,
  linkGoogleIdToUser,
} from '../data/access.mjs';
import { ServiceError } from './sessions.mjs';

export async function authenticateLocal(email, password) {
  if (!email || !password) return null;

  const user = await findUserByEmail(email.trim().toLowerCase());
  if (!user || !user.password_hash) return null;

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) return null;

  return { id: user.id, email: user.email };
}

export function getGoogleAuthUrl({ state, redirectUri }) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId || clientId === 'your_google_client_id') {
    throw new ServiceError(503, 'Google sign-in is not configured');
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeGoogleCode({ code, redirectUri, fetchImpl = fetch }) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new ServiceError(503, 'Google sign-in is not configured');
  }

  const tokenRes = await fetchImpl('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
    signal: AbortSignal.timeout(5000),
  });

  if (!tokenRes.ok) {
    throw new ServiceError(502, 'Failed to exchange Google authorization code');
  }

  const tokens = await tokenRes.json();
  const profileRes = await fetchImpl('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
    signal: AbortSignal.timeout(5000),
  });

  if (!profileRes.ok) {
    throw new ServiceError(502, 'Failed to fetch Google user profile');
  }

  const profile = await profileRes.json();
  return {
    googleId: profile.sub,
    email: profile.email,
    emailVerified: Boolean(profile.email_verified),
  };
}

export async function authenticateGoogleProfile({ googleId, email, emailVerified }) {
  if (!googleId || !email) {
    throw new ServiceError(400, 'Incomplete Google profile');
  }

  const normalizedEmail = email.trim().toLowerCase();

  const byGoogleId = await findUserByGoogleId(googleId);
  if (byGoogleId) {
    return { id: byGoogleId.id, email: byGoogleId.email };
  }

  if (!emailVerified) {
    throw new ServiceError(403, 'Google email is not verified and cannot be linked');
  }

  const byEmail = await findUserByEmail(normalizedEmail);
  if (byEmail) {
    const linked = await linkGoogleIdToUser(byEmail.id, googleId);
    return { id: linked.id, email: linked.email };
  }

  const created = await createUser({
    email: normalizedEmail,
    passwordHash: null,
    googleId,
  });
  return { id: created.id, email: created.email };
}