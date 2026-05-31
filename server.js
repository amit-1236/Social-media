const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');
const path = require('path');
const multer = require('multer');
const fs = require('fs');

const app = express();
const db = new Database('social.db');

// ── Uploads folder ───────────────────────────────────────────────────────────
const uploadsDir = path.join(__dirname, 'public', 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, uploadsDir),
  filename:    (_, file, cb) => cb(null, `${Date.now()}-${file.originalname.replace(/\s+/g, '_')}`)
});
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024 } });

// ── Database schema ──────────────────────────────────────────────────────────
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    username   TEXT UNIQUE NOT NULL,
    email      TEXT UNIQUE NOT NULL,
    password   TEXT NOT NULL,
    name       TEXT NOT NULL,
    bio        TEXT DEFAULT '',
    avatar     TEXT DEFAULT '',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS posts (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL,
    content    TEXT NOT NULL,
    image      TEXT DEFAULT '',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS comments (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id    INTEGER NOT NULL,
    user_id    INTEGER NOT NULL,
    content    TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS likes (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    UNIQUE (post_id, user_id),
    FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS follows (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    follower_id INTEGER NOT NULL,
    following_id INTEGER NOT NULL,
    UNIQUE (follower_id, following_id),
    FOREIGN KEY (follower_id)  REFERENCES users(id),
    FOREIGN KEY (following_id) REFERENCES users(id)
  );
`);

// Seed demo users + posts
const userCount = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
if (userCount === 0) {
  const insertUser = db.prepare(
    'INSERT INTO users (username, email, password, name, bio, avatar) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const insertPost = db.prepare(
    'INSERT INTO posts (user_id, content) VALUES (?, ?)'
  );
  const insertFollow = db.prepare(
    'INSERT OR IGNORE INTO follows (follower_id, following_id) VALUES (?, ?)'
  );
  const insertLike = db.prepare(
    'INSERT OR IGNORE INTO likes (post_id, user_id) VALUES (?, ?)'
  );

  const hash = bcrypt.hashSync('password123', 10);

  const u1 = insertUser.run('alex_dev',   'alex@demo.com',  hash, 'Alex Johnson',  'Full-stack developer 🚀 | Coffee lover ☕', '').lastInsertRowid;
  const u2 = insertUser.run('sara_design','sara@demo.com',  hash, 'Sara Williams', 'UI/UX Designer 🎨 | Design systems nerd',   '').lastInsertRowid;
  const u3 = insertUser.run('mike_photo', 'mike@demo.com',  hash, 'Mike Chen',     'Photographer 📸 | Traveller ✈️',            '').lastInsertRowid;

  const p1 = insertPost.run(u1, 'Just shipped a new feature for our app! 🎉 The new dashboard is live and looking 🔥. What do you think?').lastInsertRowid;
  const p2 = insertPost.run(u2, 'Working on a new design system. Consistency is key! Every component matters. 🎨✨').lastInsertRowid;
  const p3 = insertPost.run(u3, 'Golden hour photography is unmatched. Spent the evening at the lake — nature never disappoints. 🌅').lastInsertRowid;
  const p4 = insertPost.run(u1, 'Hot take: dark mode should be the default. Your eyes will thank you later. 🌙').lastInsertRowid;
  const p5 = insertPost.run(u2, 'Reminder: white space is not wasted space. Let your designs breathe! 💭').lastInsertRowid;

  insertFollow.run(u1, u2); insertFollow.run(u1, u3);
  insertFollow.run(u2, u1); insertFollow.run(u3, u1); insertFollow.run(u3, u2);

  insertLike.run(p1, u2); insertLike.run(p1, u3);
  insertLike.run(p2, u1); insertLike.run(p2, u3);
  insertLike.run(p3, u1); insertLike.run(p3, u2);
  insertLike.run(p4, u2);
  insertLike.run(p5, u1); insertLike.run(p5, u3);
}

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
  secret: 'social-secret-2024',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 7 * 24 * 60 * 60 * 1000 }
}));
app.use(express.static(path.join(__dirname, 'public')));

const requireAuth = (req, res, next) => {
  if (!req.session.userId) return res.status(401).json({ error: 'Login required.' });
  next();
};

// helper: enrich posts with like count, comment count, liked-by-me
function enrichPosts(posts, viewerId) {
  const likeCount    = db.prepare('SELECT COUNT(*) as c FROM likes    WHERE post_id = ?');
  const commentCount = db.prepare('SELECT COUNT(*) as c FROM comments WHERE post_id = ?');
  const likedByMe    = db.prepare('SELECT 1 FROM likes WHERE post_id = ? AND user_id = ?');
  return posts.map(p => ({
    ...p,
    likes:      likeCount.get(p.id).c,
    comments:   commentCount.get(p.id).c,
    liked:      viewerId ? !!likedByMe.get(p.id, viewerId) : false,
  }));
}

// ── Auth routes ───────────────────────────────────────────────────────────────
app.post('/api/auth/register', async (req, res) => {
  const { username, email, password, name } = req.body;
  if (!username || !email || !password || !name)
    return res.status(400).json({ error: 'All fields are required.' });
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(email))
    return res.status(409).json({ error: 'Email already registered.' });
  if (db.prepare('SELECT id FROM users WHERE username = ?').get(username))
    return res.status(409).json({ error: 'Username taken.' });
  const hashed = await bcrypt.hash(password, 10);
  const result = db.prepare(
    'INSERT INTO users (username, email, password, name) VALUES (?, ?, ?, ?)'
  ).run(username, email, hashed, name);
  req.session.userId = result.lastInsertRowid;
  const user = db.prepare('SELECT id,username,name,bio,avatar FROM users WHERE id=?').get(result.lastInsertRowid);
  res.json({ user });
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user) return res.status(401).json({ error: 'Invalid credentials.' });
  const match = await bcrypt.compare(password, user.password);
  if (!match) return res.status(401).json({ error: 'Invalid credentials.' });
  req.session.userId = user.id;
  const { password: _, ...safe } = user;
  res.json({ user: safe });
});

app.post('/api/auth/logout', (req, res) => {
  req.session.destroy();
  res.json({ message: 'Logged out.' });
});

app.get('/api/auth/me', (req, res) => {
  if (!req.session.userId) return res.json({ user: null });
  const user = db.prepare('SELECT id,username,name,bio,avatar,email FROM users WHERE id=?').get(req.session.userId);
  res.json({ user });
});

// ── User / Profile routes ─────────────────────────────────────────────────────
app.get('/api/users/search', (req, res) => {
  const q = `%${req.query.q || ''}%`;
  const users = db.prepare(
    'SELECT id,username,name,bio,avatar FROM users WHERE username LIKE ? OR name LIKE ? LIMIT 20'
  ).all(q, q);
  res.json(users);
});

app.get('/api/users/:username', (req, res) => {
  const user = db.prepare(
    'SELECT id,username,name,bio,avatar,created_at FROM users WHERE username=?'
  ).get(req.params.username);
  if (!user) return res.status(404).json({ error: 'User not found.' });

  const followers  = db.prepare('SELECT COUNT(*) as c FROM follows WHERE following_id=?').get(user.id).c;
  const following  = db.prepare('SELECT COUNT(*) as c FROM follows WHERE follower_id=?').get(user.id).c;
  const postCount  = db.prepare('SELECT COUNT(*) as c FROM posts WHERE user_id=?').get(user.id).c;
  const isFollowing = req.session.userId
    ? !!db.prepare('SELECT 1 FROM follows WHERE follower_id=? AND following_id=?').get(req.session.userId, user.id)
    : false;

  res.json({ ...user, followers, following, postCount, isFollowing });
});

app.put('/api/users/me', requireAuth, upload.single('avatar'), (req, res) => {
  const { name, bio } = req.body;
  const avatar = req.file ? `/uploads/${req.file.filename}` : undefined;
  const fields = [];
  const vals   = [];
  if (name   !== undefined) { fields.push('name=?');   vals.push(name); }
  if (bio    !== undefined) { fields.push('bio=?');    vals.push(bio); }
  if (avatar !== undefined) { fields.push('avatar=?'); vals.push(avatar); }
  if (!fields.length) return res.status(400).json({ error: 'Nothing to update.' });
  vals.push(req.session.userId);
  db.prepare(`UPDATE users SET ${fields.join(',')} WHERE id=?`).run(...vals);
  const user = db.prepare('SELECT id,username,name,bio,avatar,email FROM users WHERE id=?').get(req.session.userId);
  res.json({ user });
});

// ── Follow routes ─────────────────────────────────────────────────────────────
app.post('/api/users/:id/follow', requireAuth, (req, res) => {
  const targetId = parseInt(req.params.id);
  if (targetId === req.session.userId)
    return res.status(400).json({ error: "You can't follow yourself." });
  const existing = db.prepare('SELECT 1 FROM follows WHERE follower_id=? AND following_id=?')
    .get(req.session.userId, targetId);
  if (existing) {
    db.prepare('DELETE FROM follows WHERE follower_id=? AND following_id=?').run(req.session.userId, targetId);
    return res.json({ following: false });
  }
  db.prepare('INSERT INTO follows (follower_id, following_id) VALUES (?, ?)').run(req.session.userId, targetId);
  res.json({ following: true });
});

app.get('/api/users/:id/followers', (req, res) => {
  const users = db.prepare(`
    SELECT u.id,u.username,u.name,u.avatar FROM follows f
    JOIN users u ON f.follower_id = u.id
    WHERE f.following_id = ?
  `).all(req.params.id);
  res.json(users);
});

app.get('/api/users/:id/following', (req, res) => {
  const users = db.prepare(`
    SELECT u.id,u.username,u.name,u.avatar FROM follows f
    JOIN users u ON f.following_id = u.id
    WHERE f.follower_id = ?
  `).all(req.params.id);
  res.json(users);
});

// ── Post routes ───────────────────────────────────────────────────────────────
// Feed: posts from followed users + own posts
app.get('/api/feed', requireAuth, (req, res) => {
  const posts = db.prepare(`
    SELECT p.*, u.username, u.name, u.avatar
    FROM posts p JOIN users u ON p.user_id = u.id
    WHERE p.user_id = ? OR p.user_id IN (
      SELECT following_id FROM follows WHERE follower_id = ?
    )
    ORDER BY p.created_at DESC LIMIT 50
  `).all(req.session.userId, req.session.userId);
  res.json(enrichPosts(posts, req.session.userId));
});

// Explore: all posts
app.get('/api/posts', (req, res) => {
  const posts = db.prepare(`
    SELECT p.*, u.username, u.name, u.avatar
    FROM posts p JOIN users u ON p.user_id = u.id
    ORDER BY p.created_at DESC LIMIT 50
  `).all();
  res.json(enrichPosts(posts, req.session.userId || null));
});

// User posts
app.get('/api/users/:username/posts', (req, res) => {
  const user = db.prepare('SELECT id FROM users WHERE username=?').get(req.params.username);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  const posts = db.prepare(`
    SELECT p.*, u.username, u.name, u.avatar
    FROM posts p JOIN users u ON p.user_id = u.id
    WHERE p.user_id = ? ORDER BY p.created_at DESC
  `).all(user.id);
  res.json(enrichPosts(posts, req.session.userId || null));
});

// Create post
app.post('/api/posts', requireAuth, upload.single('image'), (req, res) => {
  const { content } = req.body;
  if (!content?.trim()) return res.status(400).json({ error: 'Content required.' });
  const image = req.file ? `/uploads/${req.file.filename}` : '';
  const result = db.prepare('INSERT INTO posts (user_id, content, image) VALUES (?, ?, ?)').run(req.session.userId, content.trim(), image);
  const post = db.prepare(`
    SELECT p.*, u.username, u.name, u.avatar FROM posts p
    JOIN users u ON p.user_id = u.id WHERE p.id = ?
  `).get(result.lastInsertRowid);
  res.json(enrichPosts([post], req.session.userId)[0]);
});

// Delete post
app.delete('/api/posts/:id', requireAuth, (req, res) => {
  const post = db.prepare('SELECT * FROM posts WHERE id=?').get(req.params.id);
  if (!post) return res.status(404).json({ error: 'Post not found.' });
  if (post.user_id !== req.session.userId) return res.status(403).json({ error: 'Not your post.' });
  db.prepare('DELETE FROM posts WHERE id=?').run(req.params.id);
  res.json({ message: 'Post deleted.' });
});

// ── Like routes ───────────────────────────────────────────────────────────────
app.post('/api/posts/:id/like', requireAuth, (req, res) => {
  const postId = parseInt(req.params.id);
  const existing = db.prepare('SELECT 1 FROM likes WHERE post_id=? AND user_id=?').get(postId, req.session.userId);
  if (existing) {
    db.prepare('DELETE FROM likes WHERE post_id=? AND user_id=?').run(postId, req.session.userId);
  } else {
    db.prepare('INSERT OR IGNORE INTO likes (post_id, user_id) VALUES (?, ?)').run(postId, req.session.userId);
  }
  const count = db.prepare('SELECT COUNT(*) as c FROM likes WHERE post_id=?').get(postId).c;
  res.json({ liked: !existing, count });
});

// ── Comment routes ────────────────────────────────────────────────────────────
app.get('/api/posts/:id/comments', (req, res) => {
  const comments = db.prepare(`
    SELECT c.*, u.username, u.name, u.avatar FROM comments c
    JOIN users u ON c.user_id = u.id
    WHERE c.post_id = ? ORDER BY c.created_at ASC
  `).all(req.params.id);
  res.json(comments);
});

app.post('/api/posts/:id/comments', requireAuth, (req, res) => {
  const { content } = req.body;
  if (!content?.trim()) return res.status(400).json({ error: 'Comment required.' });
  const result = db.prepare('INSERT INTO comments (post_id, user_id, content) VALUES (?, ?, ?)').run(req.params.id, req.session.userId, content.trim());
  const comment = db.prepare(`
    SELECT c.*, u.username, u.name, u.avatar FROM comments c
    JOIN users u ON c.user_id = u.id WHERE c.id=?
  `).get(result.lastInsertRowid);
  res.json(comment);
});

app.delete('/api/comments/:id', requireAuth, (req, res) => {
  const comment = db.prepare('SELECT * FROM comments WHERE id=?').get(req.params.id);
  if (!comment) return res.status(404).json({ error: 'Comment not found.' });
  if (comment.user_id !== req.session.userId) return res.status(403).json({ error: 'Not your comment.' });
  db.prepare('DELETE FROM comments WHERE id=?').run(req.params.id);
  res.json({ message: 'Deleted.' });
});

// ── Suggestions (who to follow) ───────────────────────────────────────────────
app.get('/api/suggestions', requireAuth, (req, res) => {
  const users = db.prepare(`
    SELECT id, username, name, avatar FROM users
    WHERE id != ? AND id NOT IN (
      SELECT following_id FROM follows WHERE follower_id = ?
    )
    ORDER BY RANDOM() LIMIT 5
  `).all(req.session.userId, req.session.userId);
  res.json(users);
});

// ── Start ─────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🌐  SocialApp → http://localhost:${PORT}`));
