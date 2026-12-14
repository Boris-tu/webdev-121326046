import express from 'express';
import path from 'node:path';
import { generateSessionAgenda } from '../services/agenda.mjs';
import {
  ServiceError,
  cancelSession,
  createGroup,
  editSession,
  getGroups,
  getSessionDetail,
  getUpcomingSessions,
  joinSession,
  leaveSession,
  scheduleSession,
} from '../services/sessions.mjs';

const router = express.Router();

function requirePageAuth(req, res, next) {
  if (!req.session.user) {
    return res.redirect('/login');
  }
  return next();
}

function requireApiAuth(req, res, next) {
  if (!req.session.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  return next();
}

function handleError(res, err) {
  if (err instanceof ServiceError) {
    return res.status(err.status).json({ error: err.message });
  }
  console.error(err);
  return res.status(500).json({ error: 'Internal server error' });
}

// --- HTML Pages ---
router.get('/sessions', requirePageAuth, (req, res) => {
  return res.sendFile(path.join(process.cwd(), 'public', 'sessions.html'));
});

router.get('/sessions/:id', requirePageAuth, (req, res) => {
  return res.sendFile(path.join(process.cwd(), 'public', 'session-detail.html'));
});

router.get('/create', requirePageAuth, (req, res) => {
  return res.sendFile(path.join(process.cwd(), 'public', 'create.html'));
});

// --- Groups API ---
router.get('/api/groups', requireApiAuth, async (req, res) => {
  try {
    return res.json(await getGroups());
  } catch (err) {
    return handleError(res, err);
  }
});

router.post('/api/groups', requireApiAuth, async (req, res) => {
  try {
    const group = await createGroup({ title: req.body.title, organizerId: req.session.user.id });
    return res.status(201).json(group);
  } catch (err) {
    return handleError(res, err);
  }
});

// --- Sessions API ---
router.get('/api/sessions', requireApiAuth, async (req, res) => {
  try {
    return res.json(await getUpcomingSessions());
  } catch (err) {
    return handleError(res, err);
  }
});

router.post('/api/sessions', requireApiAuth, async (req, res) => {
  try {
    const created = await scheduleSession({
      groupId: Number(req.body.group_id),
      startTime: req.body.start_time,
      endTime: req.body.end_time,
      capacity: Number(req.body.capacity),
      userId: req.session.user.id,
    });
    return res.status(201).json(created);
  } catch (err) {
    return handleError(res, err);
  }
});

router.get('/api/sessions/:id', requireApiAuth, async (req, res) => {
  try {
    const detail = await getSessionDetail(Number(req.params.id), req.session.user.id);
    return res.json(detail);
  } catch (err) {
    return handleError(res, err);
  }
});

router.post('/api/sessions/:id/join', requireApiAuth, async (req, res) => {
  try {
    const updated = await joinSession(Number(req.params.id), req.session.user.id);
    return res.json(updated);
  } catch (err) {
    return handleError(res, err);
  }
});

router.post('/api/sessions/:id/leave', requireApiAuth, async (req, res) => {
  try {
    const updated = await leaveSession(Number(req.params.id), req.session.user.id);
    return res.json(updated);
  } catch (err) {
    return handleError(res, err);
  }
});

router.put('/api/sessions/:id', requireApiAuth, async (req, res) => {
  try {
    const updated = await editSession(
      Number(req.params.id),
      {
        startTime: req.body.start_time,
        endTime: req.body.end_time,
        capacity: Number(req.body.capacity),
      },
      req.session.user.id
    );
    return res.json(updated);
  } catch (err) {
    return handleError(res, err);
  }
});

router.delete('/api/sessions/:id', requireApiAuth, async (req, res) => {
  try {
    const result = await cancelSession(Number(req.params.id), req.session.user.id);
    return res.json(result);
  } catch (err) {
    return handleError(res, err);
  }
});

router.post('/api/sessions/:id/agenda', requireApiAuth, async (req, res) => {
  try {
    const agenda = await generateSessionAgenda(Number(req.params.id), {
      goalNotes: req.body?.goal_notes,
    });
    return res.json(agenda);
  } catch (err) {
    return handleError(res, err);
  }
});

export default router;