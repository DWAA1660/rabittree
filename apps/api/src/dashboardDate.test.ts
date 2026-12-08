import { expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { createDatabase } from './db.js';

it('uses the viewer calendar date for overdue and due-today dashboard counts', async () => {
  const app = createApp(createDatabase(':memory:'));
  const registered = await request(app).post('/api/v1/auth/register').send({
    email: 'dashboard-date@example.test',
    password: 'fixture-password',
    ownerName: 'Fixture',
    rabbitryName: 'Fixture Rabbitry',
    prefix: 'FIX',
    seedDemo: false,
  });
  expect(registered.status).toBe(201);
  const auth = `Bearer ${registered.body.token}`;
  const task = await request(app).post('/api/v1/tasks').set('Authorization', auth).send({
    title: 'Check the nest',
    dueDate: '2026-12-07',
  });
  expect(task.status).toBe(201);
  const today = await request(app).get('/api/v1/dashboard').set('Authorization', auth).set('X-RabbitTree-Local-Date', '2026-12-07');
  expect(today.status).toBe(200);
  expect(today.headers.vary).toContain('X-RabbitTree-Local-Date');
  expect(today.body.kpis).toMatchObject({ dueTodayTasks: 1, overdueTasks: 0 });
  const tomorrow = await request(app).get('/api/v1/dashboard').set('Authorization', auth).set('X-RabbitTree-Local-Date', '2026-12-08');
  expect(tomorrow.body.kpis).toMatchObject({ dueTodayTasks: 0, overdueTasks: 1 });
  const invalid = await request(app).get('/api/v1/dashboard').set('Authorization', auth).set('X-RabbitTree-Local-Date', '2026-02-31');
  expect(invalid.status).toBe(200);
});

it('uses the saved workspace zone instead of the device date across midnight', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-08T02:00:00Z'));
  try {
    const app = createApp(createDatabase(':memory:'));
    const register = await request(app).post('/api/v1/auth/register').send({
      email: 'workspace-date@example.test', password: 'fixture-password',
      ownerName: 'Fixture', rabbitryName: 'Workspace', prefix: 'FIX', seedDemo: false,
    });
    expect(register.status).toBe(201);
    const token = `Bearer ${register.body.token}`;
    const settings = (timeZone: string | null) => request(app).put('/api/v1/settings').set('Authorization', token).send({ timeZone });
    expect((await settings('Not/A_Time_Zone')).status).toBe(400);
    const saved = await settings('America/Denver');
    expect(saved.status).toBe(200);
    expect(saved.body.timeZone).toBe('America/Denver');
    expect((await request(app).post('/api/v1/tasks').set('Authorization', token).send({
      title: 'Check the water', dueDate: '2026-12-07',
    })).status).toBe(201);
    const getDashboard = () => request(app).get('/api/v1/dashboard').set('Authorization', token).set('X-RabbitTree-Local-Date', '2026-12-08');
    expect((await getDashboard()).body.kpis).toMatchObject({ dueTodayTasks: 1, overdueTasks: 0 });
    expect((await settings(null)).body.timeZone).toBeNull();
    expect((await getDashboard()).body.kpis).toMatchObject({ dueTodayTasks: 0, overdueTasks: 1 });
  } finally {
    vi.useRealTimers();
  }
});
