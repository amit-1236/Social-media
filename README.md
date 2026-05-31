# 🌐 Nexus — Mini Social Media Platform

Full-stack social media app built with **Express.js + SQLite** (backend) and **HTML/CSS/Vanilla JS** (frontend).

---

## Features

| Feature | Details |
|---|---|
| 👤 User Profiles | Bio, avatar upload, followers/following counts, post history |
| 📝 Posts | Create with text + optional image, delete your own posts |
| 💬 Comments | Add / delete comments on any post |
| ❤️ Likes | Toggle like, live count updates |
| 👥 Follow System | Follow/unfollow users, followers & following modals |
| 🏠 Feed | Personalised feed from followed users |
| 🔍 Explore | Browse all posts + search users |
| 💡 Suggestions | "Who to follow" sidebar widget |
| 🔐 Auth | Register, login, logout (bcrypt + sessions) |

---

## Quick Start

### Prerequisites
- Node.js v18+

### 1. Install
```bash
cd social_media
npm install
```

### 2. Start
```bash
npm start
```

### 3. Open
```
http://localhost:3000
```

> Database (`social.db`) and 3 demo users with posts are seeded automatically.

---

## Demo Accounts

| Email | Password | Username |
|---|---|---|
| alex@demo.com | password123 | alex_dev |
| sara@demo.com | password123 | sara_design |
| mike@demo.com | password123 | mike_photo |

---

## Project Structure

```
social_media/
├── server.js           ← Express API (auth, posts, comments, likes, follows)
├── package.json
├── social.db           ← SQLite DB (auto-created)
└── public/
    ├── index.html      ← SPA shell
    ├── style.css       ← All styles (responsive)
    ├── app.js          ← Frontend logic
    └── uploads/        ← User-uploaded images (auto-created)
```

---

## API Reference

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | /api/auth/register | — | Register |
| POST | /api/auth/login | — | Login |
| POST | /api/auth/logout | — | Logout |
| GET | /api/auth/me | — | Session user |
| GET | /api/users/:username | — | Profile + stats |
| PUT | /api/users/me | ✓ | Update profile |
| GET | /api/users/search?q= | — | Search users |
| POST | /api/users/:id/follow | ✓ | Toggle follow |
| GET | /api/users/:id/followers | — | Followers list |
| GET | /api/users/:id/following | — | Following list |
| GET | /api/feed | ✓ | Personal feed |
| GET | /api/posts | — | All posts |
| POST | /api/posts | ✓ | Create post |
| DELETE | /api/posts/:id | ✓ | Delete own post |
| POST | /api/posts/:id/like | ✓ | Toggle like |
| GET | /api/posts/:id/comments | — | Get comments |
| POST | /api/posts/:id/comments | ✓ | Add comment |
| DELETE | /api/comments/:id | ✓ | Delete own comment |
| GET | /api/suggestions | ✓ | Who to follow |
