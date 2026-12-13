import bcrypt from 'bcrypt';
import { findUserByEmail } from '../data/access.mjs';

export async function authenticateLocal(email, password) {
  if (!email || !password) return null;

  const user = findUserByEmail(email.trim().toLowerCase());
  if (!user || !user.password_hash) return null;

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) return null;

  return { id: user.id, email: user.email };
}