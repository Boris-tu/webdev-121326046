import express from 'express';
import session from 'express-session';
import 'dotenv/config';
import authRoutes from './routes/auth.mjs';
import sessionRoutes from './routes/sessions.mjs';

const app = express();
app.set('trust proxy', 1);

app.use(express.urlencoded({ extended: false }));
app.use(express.json());
app.use(express.static('public'));
app.use(
  session({
    secret: process.env.SESSION_SECRET || 'dev-session-secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    },
  })
);

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.use(authRoutes);
app.use(sessionRoutes);

app.get('/', (req, res) => {
  res.redirect(req.session.user ? '/sessions' : '/login');
});

export function startServer(port = process.env.PORT || 3000) {
  return new Promise((resolve) => {
    const server = app.listen(port, () => {
      console.log(`Server running at http://localhost:${server.address().port}`);
      resolve(server);
    });
  });
}

/* node:coverage ignore next 3 */
if (process.env.NODE_ENV !== 'test') {
  await startServer();
}

export { app };
