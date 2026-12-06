import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import type {
  BreederDirectoryItem,
  CommunityPost,
  CommunityPostType,
  DirectMessage,
  MessageThread,
  PostComment,
} from '@rabbittree/shared';
import type { DB } from '../db.js';
import { config } from '../config.js';
import { newId, requireAuth, type AuthRequest } from '../auth.js';

const VALID_POST_TYPES: CommunityPostType[] = [
  'update',
  'for_sale',
  'litter_announcement',
  'show_win',
  'question',
  'transport',
];

function hydratePosts(db: DB, rows: any[], viewerUserId: string | null): CommunityPost[] {
  if (rows.length === 0) return [];

  const getComments = db.prepare(`
    SELECT c.*, s.name as rabbitry_name, s.slug as rabbitry_slug, s.owner_name, s.avatar_url
    FROM post_comments c
    JOIN rabbitry_settings s ON s.user_id = c.user_id
    WHERE c.post_id = ?
    ORDER BY c.created_at ASC
  `);

  const getRabbit = db.prepare(`
    SELECT id, prefix, name, breed, variety, sex, price_cents, share_token, photo_url, is_pedigree_public
    FROM rabbits WHERE id = ?
  `);

  return rows.map((row) => {
    const comments: PostComment[] = getComments.all(row.id).map((c: any) => ({
      id: c.id,
      postId: c.post_id,
      userId: c.user_id,
      authorRabbitryName: c.rabbitry_name,
      authorSlug: c.rabbitry_slug,
      authorOwnerName: c.owner_name,
      authorAvatarUrl: c.avatar_url || null,
      body: c.body,
      createdAt: c.created_at,
    }));

    const rabRow = row.rabbit_id ? getRabbit.get(row.rabbit_id) : null;

    return {
      id: row.id,
      userId: row.user_id,
      authorRabbitryName: row.rabbitry_name,
      authorSlug: row.rabbitry_slug,
      authorOwnerName: row.owner_name,
      authorLocation: row.author_location || '',
      authorAvatarUrl: row.author_avatar_url || null,
      authorBio: row.author_bio || '',
      postType: row.post_type,
      title: row.title || '',
      body: row.body,
      photoUrl: row.photo_url || null,
      rabbitId: row.rabbit_id || null,
      rabbitSummary: rabRow
        ? {
            id: rabRow.id,
            prefix: rabRow.prefix,
            name: rabRow.name,
            breed: rabRow.breed,
            variety: rabRow.variety,
            sex: rabRow.sex,
            priceCents: rabRow.price_cents,
            shareToken: rabRow.share_token,
            photoUrl: rabRow.photo_url,
          }
        : null,
      breedTag: row.breed_tag || '',
      locationTag: row.location_tag || '',
      likesCount: Number(row.likes_count || 0),
      likedByMe: Boolean(row.liked_by_me),
      commentsCount: comments.length,
      comments,
      isFollowingAuthor: viewerUserId ? Boolean(row.is_following_author) : false,
      createdAt: row.created_at,
    };
  });
}

export function createCommunityRouter(db: DB): Router {
  const router = Router();
  router.use(requireAuth);

  fs.mkdirSync(config.uploadsDir, { recursive: true });
  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, config.uploadsDir),
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
        cb(null, `${newId('post')}${ext}`);
      },
    }),
    limits: { fileSize: 8 * 1024 * 1024 },
  });

  // List active Breed Groups with post & breeder counts
  router.get('/community/breeds', (_req: AuthRequest, res) => {
    const postRows = db.prepare(`
      SELECT breed_tag as breed, COUNT(*) as postsCount
      FROM community_posts
      WHERE breed_tag != ''
      GROUP BY LOWER(breed_tag)
      ORDER BY postsCount DESC, breed ASC
    `).all() as Array<{ breed: string; postsCount: number }>;

    const breederRows = db.prepare(`
      SELECT breed, COUNT(DISTINCT user_id) as breedersCount
      FROM rabbits
      WHERE origin != 'external' AND breed != ''
      GROUP BY LOWER(breed)
    `).all() as Array<{ breed: string; breedersCount: number }>;

    const merged = new Map<string, { breed: string; postsCount: number; breedersCount: number }>();
    for (const p of postRows) {
      merged.set(p.breed.toLowerCase(), {
        breed: p.breed,
        postsCount: Number(p.postsCount || 0),
        breedersCount: 0,
      });
    }
    for (const b of breederRows) {
      const key = b.breed.toLowerCase();
      const existing = merged.get(key);
      if (existing) {
        existing.breedersCount = Number(b.breedersCount || 0);
      } else {
        merged.set(key, {
          breed: b.breed,
          postsCount: 0,
          breedersCount: Number(b.breedersCount || 0),
        });
      }
    }

    const groups = Array.from(merged.values()).sort(
      (a, b) => b.postsCount - a.postsCount || b.breedersCount - a.breedersCount || a.breed.localeCompare(b.breed)
    );
    res.json(groups);
  });

  // List community posts (All / Following / Mine, filter by Breed Group, post type, or search)
  router.get('/community/posts', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const tab = String(req.query.tab || 'all');
    const type = String(req.query.type || 'all');
    const breed = String(req.query.breed || '').trim();
    const q = String(req.query.q || '').trim();

    const conditions: string[] = ['1 = 1'];
    const params: any[] = [uid, uid];

    if (tab === 'mine') {
      conditions.push('p.user_id = ?');
      params.push(uid);
    } else if (tab === 'following') {
      conditions.push('(p.user_id = ? OR EXISTS (SELECT 1 FROM rabbitry_connections rc WHERE rc.follower_user_id = ? AND rc.following_user_id = p.user_id))');
      params.push(uid, uid);
    }

    if (breed && breed !== 'all') {
      conditions.push('LOWER(p.breed_tag) = LOWER(?)');
      params.push(breed);
    }

    if (type !== 'all' && VALID_POST_TYPES.includes(type as CommunityPostType)) {
      conditions.push('p.post_type = ?');
      params.push(type);
    } else if (type === 'all') {
      // Keep the social posts feed cleanly separated from For-Sale marketplace listings
      conditions.push("p.post_type != 'for_sale'");
    }

    if (q) {
      const like = `%${q}%`;
      conditions.push('(p.title LIKE ? OR p.body LIKE ? OR p.breed_tag LIKE ? OR p.location_tag LIKE ? OR s.name LIKE ?)');
      params.push(like, like, like, like, like);
    }

    const rows = db.prepare(`
      SELECT p.*,
        s.name as rabbitry_name,
        s.slug as rabbitry_slug,
        s.owner_name,
        s.location as author_location,
        s.avatar_url as author_avatar_url,
        s.bio as author_bio,
        (SELECT COUNT(*) FROM post_likes pl WHERE pl.post_id = p.id) as likes_count,
        EXISTS(SELECT 1 FROM post_likes pl WHERE pl.post_id = p.id AND pl.user_id = ?) as liked_by_me,
        EXISTS(SELECT 1 FROM rabbitry_connections rc WHERE rc.follower_user_id = ? AND rc.following_user_id = p.user_id) as is_following_author
      FROM community_posts p
      JOIN rabbitry_settings s ON s.user_id = p.user_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY p.created_at DESC
      LIMIT 80
    `).all(...params);

    res.json(hydratePosts(db, rows, uid));
  });

  // Create a post (multipart/form-data with optional photo OR JSON)
  router.post('/community/posts', upload.single('photo'), (req: AuthRequest, res) => {
    const uid = req.userId!;
    const bodyText = String(req.body?.body || '').trim();
    if (!bodyText) {
      res.status(400).json({ error: 'Post text is required' });
      return;
    }

    const rawType = String(req.body?.postType || 'update');
    const postType: CommunityPostType = VALID_POST_TYPES.includes(rawType as CommunityPostType)
      ? (rawType as CommunityPostType)
      : 'update';
    const title = String(req.body?.title || '').trim().slice(0, 140);
    const rabbitId = req.body?.rabbitId ? String(req.body.rabbitId) : null;
    const breedTag = String(req.body?.breedTag || '').trim().slice(0, 80);
    const settings = db.prepare('SELECT location FROM rabbitry_settings WHERE user_id = ?').get(uid) as any;
    const locationTag = String(req.body?.locationTag || settings?.location || '').trim().slice(0, 100);
    const photoUrl = req.file ? `/uploads/${req.file.filename}` : null;

    let resolvedBreedTag = breedTag;
    if (rabbitId) {
      const r = db.prepare('SELECT id, breed FROM rabbits WHERE id = ? AND user_id = ?').get(rabbitId, uid) as any;
      if (!r) {
        res.status(404).json({ error: 'Linked rabbit not found' });
        return;
      }
      if (!resolvedBreedTag && r.breed) resolvedBreedTag = r.breed;
    }

    const id = newId('pst');
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO community_posts (
        id, user_id, post_type, title, body, photo_url, rabbit_id,
        breed_tag, location_tag, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, uid, postType, title, bodyText, photoUrl, rabbitId, resolvedBreedTag, locationTag, now, now);

    const row = db.prepare(`
      SELECT p.*,
        s.name as rabbitry_name,
        s.slug as rabbitry_slug,
        s.owner_name,
        s.location as author_location,
        s.avatar_url as author_avatar_url,
        s.bio as author_bio,
        0 as likes_count,
        0 as liked_by_me,
        0 as is_following_author
      FROM community_posts p
      JOIN rabbitry_settings s ON s.user_id = p.user_id
      WHERE p.id = ?
    `).get(id);

    res.status(201).json(hydratePosts(db, [row], uid)[0]);
  });

  // Update own post
  router.put('/community/posts/:id', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const existing = db.prepare('SELECT * FROM community_posts WHERE id = ? AND user_id = ?').get(req.params.id, uid) as any;
    if (!existing) {
      res.status(404).json({ error: 'Post not found' });
      return;
    }
    const b = req.body || {};
    const postType = VALID_POST_TYPES.includes(b.postType) ? b.postType : existing.post_type;
    db.prepare(`
      UPDATE community_posts SET
        post_type = ?, title = ?, body = ?, breed_tag = ?, location_tag = ?, rabbit_id = ?, updated_at = ?
      WHERE id = ? AND user_id = ?
    `).run(
      postType,
      b.title !== undefined ? String(b.title).trim().slice(0, 140) : existing.title,
      b.body !== undefined ? String(b.body).trim() : existing.body,
      b.breedTag !== undefined ? String(b.breedTag).trim().slice(0, 80) : existing.breed_tag,
      b.locationTag !== undefined ? String(b.locationTag).trim().slice(0, 100) : existing.location_tag,
      b.rabbitId !== undefined ? (b.rabbitId || null) : existing.rabbit_id,
      new Date().toISOString(),
      existing.id,
      uid
    );
    const row = db.prepare(`
      SELECT p.*,
        s.name as rabbitry_name, s.slug as rabbitry_slug, s.owner_name, s.location as author_location,
        (SELECT COUNT(*) FROM post_likes pl WHERE pl.post_id = p.id) as likes_count,
        EXISTS(SELECT 1 FROM post_likes pl WHERE pl.post_id = p.id AND pl.user_id = ?) as liked_by_me,
        0 as is_following_author
      FROM community_posts p
      JOIN rabbitry_settings s ON s.user_id = p.user_id
      WHERE p.id = ?
    `).get(uid, existing.id);
    res.json(hydratePosts(db, [row], uid)[0]);
  });

  // Delete own post
  router.delete('/community/posts/:id', (req: AuthRequest, res) => {
    const info = db
      .prepare('DELETE FROM community_posts WHERE id = ? AND user_id = ?')
      .run(req.params.id, req.userId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Post not found' });
      return;
    }
    res.json({ ok: true });
  });

  // Toggle Like
  router.post('/community/posts/:id/like', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const postId = String(req.params.id);
    const exists = db.prepare('SELECT id FROM community_posts WHERE id = ?').get(postId);
    if (!exists) {
      res.status(404).json({ error: 'Post not found' });
      return;
    }

    const existing = db
      .prepare('SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?')
      .get(postId, uid);

    let liked = false;
    if (existing) {
      db.prepare('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?').run(postId, uid);
    } else {
      db.prepare('INSERT INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)')
        .run(postId, uid, new Date().toISOString());
      liked = true;
    }

    const countRow = db.prepare('SELECT COUNT(*) as c FROM post_likes WHERE post_id = ?').get(postId) as any;
    res.json({ liked, likesCount: Number(countRow.c || 0) });
  });

  // Add comment
  router.post('/community/posts/:id/comments', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const postId = String(req.params.id);
    const bodyText = String(req.body?.body || '').trim();
    if (!bodyText) {
      res.status(400).json({ error: 'Comment cannot be empty' });
      return;
    }
    const post = db.prepare('SELECT id FROM community_posts WHERE id = ?').get(postId);
    if (!post) {
      res.status(404).json({ error: 'Post not found' });
      return;
    }

    const id = newId('cmt');
    const now = new Date().toISOString();
    db.prepare('INSERT INTO post_comments (id, post_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, postId, uid, bodyText.slice(0, 1000), now);

    const row = db.prepare(`
      SELECT c.*, s.name as rabbitry_name, s.slug as rabbitry_slug, s.owner_name, s.avatar_url
      FROM post_comments c
      JOIN rabbitry_settings s ON s.user_id = c.user_id
      WHERE c.id = ?
    `).get(id) as any;

    const comment: PostComment = {
      id: row.id,
      postId: row.post_id,
      userId: row.user_id,
      authorRabbitryName: row.rabbitry_name,
      authorSlug: row.rabbitry_slug,
      authorOwnerName: row.owner_name,
      authorAvatarUrl: row.avatar_url || null,
      body: row.body,
      createdAt: row.created_at,
    };
    res.status(201).json(comment);
  });

  // Delete own comment
  router.delete('/community/comments/:commentId', (req: AuthRequest, res) => {
    const info = db
      .prepare('DELETE FROM post_comments WHERE id = ? AND user_id = ?')
      .run(req.params.commentId, req.userId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Comment not found' });
      return;
    }
    res.json({ ok: true });
  });

  // Breeder Directory (Discover & Connect with other Rabbitries)
  router.get('/community/directory', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const q = String(req.query.q || '').trim().toLowerCase();

    const rows = db.prepare(`
      SELECT s.*,
        (SELECT COUNT(*) FROM rabbits r WHERE r.user_id = s.user_id AND (r.is_public_for_sale = 1 OR r.status = 'for_sale')) as for_sale_count,
        (SELECT COUNT(*) FROM community_posts p WHERE p.user_id = s.user_id) as posts_count,
        (SELECT COUNT(*) FROM rabbitry_connections rc WHERE rc.following_user_id = s.user_id) as followers_count,
        EXISTS(SELECT 1 FROM rabbitry_connections rc WHERE rc.follower_user_id = ? AND rc.following_user_id = s.user_id) as is_following
      FROM rabbitry_settings s
      WHERE s.public_profile_enabled = 1 OR s.user_id = ?
      ORDER BY followers_count DESC, posts_count DESC, s.name ASC
    `).all(uid, uid);

    const breedsStmt = db.prepare(`
      SELECT DISTINCT breed FROM rabbits
      WHERE user_id = ? AND origin != 'external' AND breed != ''
      LIMIT 6
    `);

    let items: BreederDirectoryItem[] = rows.map((row: any) => ({
      userId: row.user_id,
      rabbitryName: row.name,
      slug: row.slug,
      rabbitreeNumber: row.rabbitree_number || '',
      speciesMode: row.species_mode || 'rabbits',
      prefix: row.prefix,
      ownerName: row.owner_name,
      location: row.location || '',
      bio: row.bio || '',
      avatarUrl: row.avatar_url || null,
      coverUrl: row.cover_url || null,
      arbaNumber: row.arba_number || '',
      breeds: breedsStmt.all(row.user_id).map((b: any) => b.breed),
      forSaleCount: Number(row.for_sale_count || 0),
      postsCount: Number(row.posts_count || 0),
      followersCount: Number(row.followers_count || 0),
      isFollowing: Boolean(row.is_following),
      isMe: row.user_id === uid,
    }));

    if (q) {
      items = items.filter(
        (item) =>
          item.rabbitryName.toLowerCase().includes(q) ||
          (item.rabbitreeNumber || '').toLowerCase().includes(q) ||
          item.ownerName.toLowerCase().includes(q) ||
          item.location.toLowerCase().includes(q) ||
          item.bio.toLowerCase().includes(q) ||
          item.breeds.some((b) => b.toLowerCase().includes(q))
      );
    }

    res.json(items);
  });

  // Follow / Connect with another rabbitry
  router.post('/community/connect/:targetUserId', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const targetId = String(req.params.targetUserId);
    if (uid === targetId) {
      res.status(400).json({ error: 'You cannot follow your own rabbitry' });
      return;
    }
    const target = db.prepare('SELECT user_id FROM rabbitry_settings WHERE user_id = ?').get(targetId);
    if (!target) {
      res.status(404).json({ error: 'Rabbitry not found' });
      return;
    }

    const existing = db
      .prepare('SELECT 1 FROM rabbitry_connections WHERE follower_user_id = ? AND following_user_id = ?')
      .get(uid, targetId);

    let following = false;
    if (existing) {
      db.prepare('DELETE FROM rabbitry_connections WHERE follower_user_id = ? AND following_user_id = ?')
        .run(uid, targetId);
    } else {
      db.prepare('INSERT INTO rabbitry_connections (follower_user_id, following_user_id, created_at) VALUES (?, ?, ?)')
        .run(uid, targetId, new Date().toISOString());
      following = true;
    }

    const countRow = db
      .prepare('SELECT COUNT(*) as c FROM rabbitry_connections WHERE following_user_id = ?')
      .get(targetId) as any;

    res.json({ following, followersCount: Number(countRow.c || 0) });
  });

  // Direct Messages: List conversation threads
  router.get('/community/messages/threads', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const allMsgs = db.prepare(`
      SELECT * FROM direct_messages
      WHERE sender_user_id = ? OR recipient_user_id = ?
      ORDER BY created_at DESC
    `).all(uid, uid) as any[];

    const threadMap = new Map<string, { lastMessage: string; lastMessageAt: string; unreadCount: number }>();
    for (const m of allMsgs) {
      const otherId = m.sender_user_id === uid ? m.recipient_user_id : m.sender_user_id;
      const existing = threadMap.get(otherId);
      const isUnread = m.recipient_user_id === uid && !m.read_at ? 1 : 0;
      if (!existing) {
        threadMap.set(otherId, {
          lastMessage: m.body,
          lastMessageAt: m.created_at,
          unreadCount: isUnread,
        });
      } else {
        existing.unreadCount += isUnread;
      }
    }

    const getSettings = db.prepare('SELECT user_id, name, slug, owner_name, location, avatar_url FROM rabbitry_settings WHERE user_id = ?');
    const threads: MessageThread[] = [];
    for (const [otherUserId, info] of threadMap.entries()) {
      const s = getSettings.get(otherUserId) as any;
      if (!s) continue;
      threads.push({
        otherUserId,
        rabbitryName: s.name,
        slug: s.slug,
        ownerName: s.owner_name,
        location: s.location || '',
        avatarUrl: s.avatar_url || null,
        lastMessage: info.lastMessage,
        lastMessageAt: info.lastMessageAt,
        unreadCount: info.unreadCount,
      });
    }

    res.json(threads);
  });

  // Public Guest Inquiries received via /r/:slug
  router.get('/community/inquiries', (req: AuthRequest, res) => {
    const rows = db.prepare(`
      SELECT * FROM public_inquiries
      WHERE recipient_user_id = ?
      ORDER BY created_at DESC
      LIMIT 100
    `).all(req.userId);
    res.json(
      rows.map((r: any) => ({
        id: r.id,
        recipientUserId: r.recipient_user_id,
        senderName: r.sender_name,
        senderEmail: r.sender_email || '',
        senderPhone: r.sender_phone || '',
        body: r.body,
        readAt: r.read_at || null,
        createdAt: r.created_at,
      }))
    );
  });

  router.put('/community/inquiries/:id/read', (req: AuthRequest, res) => {
    db.prepare('UPDATE public_inquiries SET read_at = ? WHERE id = ? AND recipient_user_id = ?')
      .run(new Date().toISOString(), req.params.id, req.userId);
    res.json({ ok: true });
  });

  // Direct Messages: Get thread with a specific rabbitry (and mark incoming read)
  router.get('/community/messages/:otherUserId', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const otherId = String(req.params.otherUserId);
    const now = new Date().toISOString();

    db.prepare(`
      UPDATE direct_messages SET read_at = ?
      WHERE sender_user_id = ? AND recipient_user_id = ? AND read_at IS NULL
    `).run(now, otherId, uid);

    const rows = db.prepare(`
      SELECT * FROM direct_messages
      WHERE (sender_user_id = ? AND recipient_user_id = ?)
         OR (sender_user_id = ? AND recipient_user_id = ?)
      ORDER BY created_at ASC
      LIMIT 200
    `).all(uid, otherId, otherId, uid);

    const messages: DirectMessage[] = rows.map((m: any) => ({
      id: m.id,
      senderUserId: m.sender_user_id,
      recipientUserId: m.recipient_user_id,
      rabbitId: m.rabbit_id || null,
      body: m.body,
      readAt: m.read_at || null,
      createdAt: m.created_at,
    }));

    const partner = db
      .prepare('SELECT user_id, name, slug, owner_name, location, avatar_url FROM rabbitry_settings WHERE user_id = ?')
      .get(otherId) as any;

    res.json({
      partner: partner
        ? {
            userId: partner.user_id,
            rabbitryName: partner.name,
            slug: partner.slug,
            ownerName: partner.owner_name,
            location: partner.location || '',
            avatarUrl: partner.avatar_url || null,
          }
        : null,
      messages,
    });
  });

  // Direct Messages: Send a message
  router.post('/community/messages', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const recipientUserId = String(req.body?.recipientUserId || '');
    const bodyText = String(req.body?.body || '').trim();
    const rabbitId = req.body?.rabbitId ? String(req.body.rabbitId) : null;

    if (!recipientUserId || !bodyText) {
      res.status(400).json({ error: 'recipientUserId and message body are required' });
      return;
    }
    if (recipientUserId === uid) {
      res.status(400).json({ error: 'Cannot message your own rabbitry' });
      return;
    }

    const recipient = db.prepare('SELECT user_id FROM rabbitry_settings WHERE user_id = ?').get(recipientUserId);
    if (!recipient) {
      res.status(404).json({ error: 'Recipient rabbitry not found' });
      return;
    }

    const id = newId('msg');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO direct_messages (id, sender_user_id, recipient_user_id, rabbit_id, body, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, uid, recipientUserId, rabbitId, bodyText.slice(0, 2000), now);

    const msg: DirectMessage = {
      id,
      senderUserId: uid,
      recipientUserId,
      rabbitId,
      body: bodyText.slice(0, 2000),
      readAt: null,
      createdAt: now,
    };
    res.status(201).json(msg);
  });

  return router;
}
