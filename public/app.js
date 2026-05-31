/* ══════════════════════════════════════════════════════════
   STATE
══════════════════════════════════════════════════════════ */
let currentUser   = null;
let currentPage   = 'feed';
let openComments  = new Set();   // set of post IDs with comments expanded
let searchTimer   = null;

/* ══════════════════════════════════════════════════════════
   BOOT
══════════════════════════════════════════════════════════ */
(async () => {
  await checkAuth();
  navigate(currentUser ? 'feed' : 'explore');
})();

/* ══════════════════════════════════════════════════════════
   ROUTER
══════════════════════════════════════════════════════════ */
function navigate(page, param = null) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => {
    n.classList.toggle('active', n.dataset.page === page);
  });
  const el = document.getElementById(`page-${page}`);
  if (el) el.classList.add('active');
  currentPage = page;
  window.scrollTo({ top: 0, behavior: 'smooth' });

  if (page === 'feed')    loadFeed();
  if (page === 'explore') loadExplore();
}

function navigateToMyProfile() {
  if (!currentUser) return navigate('login');
  loadProfile(currentUser.username);
  navigate('profile');
}

function navigateToProfile(username) {
  loadProfile(username);
  navigate('profile');
}

/* ══════════════════════════════════════════════════════════
   AUTH
══════════════════════════════════════════════════════════ */
async function checkAuth() {
  try {
    const res  = await api('/api/auth/me');
    currentUser = res.user;
  } catch { currentUser = null; }
  updateAuthUI();
}

function updateAuthUI() {
  const loggedIn = !!currentUser;
  el('sidebar-user').style.display  = loggedIn ? 'flex' : 'none';
  el('compose-card').style.display  = loggedIn ? 'flex' : 'none';
  el('suggestions-card').style.display = loggedIn ? 'block' : 'none';
  el('nav-profile').style.display   = loggedIn ? 'flex' : 'none';
  el('nav-login').style.display     = loggedIn ? 'none'  : 'flex';
  el('mob-profile-btn').style.display = loggedIn ? '' : 'none';
  el('mob-login-btn').style.display   = loggedIn ? 'none' : '';
  el('mob-prof').style.display        = loggedIn ? '' : 'none';

  if (loggedIn) {
    el('sidebar-name').textContent  = currentUser.name;
    el('sidebar-uname').textContent = '@' + currentUser.username;
    el('sidebar-avatar').src        = currentUser.avatar || avatarPlaceholder(currentUser.name);
    el('compose-avatar').src        = currentUser.avatar || avatarPlaceholder(currentUser.name);
    loadSuggestions();
  }
}

async function login() {
  const email    = el('l-email').value.trim();
  const password = el('l-pass').value;
  const errEl    = el('login-err');
  errEl.style.display = 'none';
  try {
    const res   = await api('/api/auth/login', { method: 'POST', body: { email, password } });
    currentUser = res.user;
    updateAuthUI();
    showToast(`Welcome back, ${currentUser.name.split(' ')[0]}! 👋`);
    navigate('feed');
  } catch (e) { errEl.textContent = e.message; errEl.style.display = 'block'; }
}

async function register() {
  const name     = el('r-name').value.trim();
  const username = el('r-uname').value.trim().toLowerCase();
  const email    = el('r-email').value.trim();
  const password = el('r-pass').value;
  const errEl    = el('reg-err');
  errEl.style.display = 'none';
  if (!name || !username || !email || !password)
    return showErr(errEl, 'All fields are required.');
  if (password.length < 6)
    return showErr(errEl, 'Password must be at least 6 characters.');
  try {
    const res   = await api('/api/auth/register', { method: 'POST', body: { name, username, email, password } });
    currentUser = res.user;
    updateAuthUI();
    showToast(`Account created! Welcome, ${currentUser.name.split(' ')[0]}! 🎉`);
    navigate('feed');
  } catch (e) { showErr(errEl, e.message); }
}

async function logout() {
  await api('/api/auth/logout', { method: 'POST' });
  currentUser = null;
  updateAuthUI();
  showToast('Logged out.');
  navigate('explore');
}

/* ══════════════════════════════════════════════════════════
   FEED
══════════════════════════════════════════════════════════ */
async function loadFeed() {
  if (!currentUser) { el('feed-posts').innerHTML = '<div class="no-posts">👋 <a href="#" onclick="navigate(\'login\')">Log in</a> to see your personalized feed.</div>'; return; }
  el('feed-posts').innerHTML = '<div class="loading-posts">Loading feed…</div>';
  try {
    const posts = await api('/api/feed');
    renderPosts(posts, 'feed-posts');
  } catch { el('feed-posts').innerHTML = '<div class="no-posts">Failed to load feed.</div>'; }
}

/* ══════════════════════════════════════════════════════════
   EXPLORE
══════════════════════════════════════════════════════════ */
async function loadExplore() {
  el('explore-posts').innerHTML = '<div class="loading-posts">Loading…</div>';
  try {
    const posts = await api('/api/posts');
    renderPosts(posts, 'explore-posts');
  } catch { el('explore-posts').innerHTML = '<div class="no-posts">Failed to load.</div>'; }
}

function handlePeopleSearch(query) {
  clearTimeout(searchTimer);
  const resultsEl = el('search-results');
  if (!query.trim()) { resultsEl.innerHTML = ''; return; }
  searchTimer = setTimeout(async () => {
    const users = await api(`/api/users/search?q=${encodeURIComponent(query)}`);
    if (!users.length) { resultsEl.innerHTML = '<div style="color:var(--muted);font-size:.88rem;margin-top:10px">No users found.</div>'; return; }
    resultsEl.innerHTML = `<div class="search-results-list">${users.map(u => `
      <div class="search-user-item" onclick="navigateToProfile('${u.username}')">
        <img class="avatar-md" src="${u.avatar || avatarPlaceholder(u.name)}" alt=""/>
        <div>
          <div class="search-user-name">${u.name}</div>
          <div class="search-user-uname">@${u.username}</div>
        </div>
      </div>
    `).join('')}</div>`;
  }, 300);
}

/* ══════════════════════════════════════════════════════════
   PROFILE
══════════════════════════════════════════════════════════ */
async function loadProfile(username) {
  el('profile-content').innerHTML = '<div class="loading-posts">Loading profile…</div>';
  try {
    const [user, posts] = await Promise.all([
      api(`/api/users/${username}`),
      api(`/api/users/${username}/posts`)
    ]);
    const isMe = currentUser && currentUser.username === username;
    el('profile-content').innerHTML = `
      <div class="profile-header-banner"></div>
      <div class="profile-header-card">
        <div class="profile-top">
          <div class="profile-avatar-wrap">
            <img class="avatar-xl" src="${user.avatar || avatarPlaceholder(user.name)}" alt="" id="prof-avatar-img"/>
          </div>
          <div style="display:flex;gap:8px;align-items:center;padding-bottom:8px">
            ${isMe
              ? `<button class="btn btn-outline btn-sm" onclick="toggleEditForm()">Edit Profile</button>`
              : currentUser
                ? `<button class="btn btn-sm ${user.isFollowing ? 'btn-follow following' : 'btn-follow'}" id="follow-btn-${user.id}" onclick="toggleFollow(${user.id}, '${username}')">
                    ${user.isFollowing ? 'Following' : 'Follow'}
                   </button>`
                : ''
            }
          </div>
        </div>
        <div class="profile-name">${user.name}</div>
        <div class="profile-uname">@${user.username}</div>
        ${user.bio ? `<div class="profile-bio">${user.bio}</div>` : ''}
        <div class="profile-stats">
          <div class="stat-item"><div class="stat-num">${user.postCount}</div><div class="stat-label">Posts</div></div>
          <div class="stat-item" onclick="openFollowersList(${user.id},'followers')"><div class="stat-num">${user.followers}</div><div class="stat-label">Followers</div></div>
          <div class="stat-item" onclick="openFollowersList(${user.id},'following')"><div class="stat-num">${user.following}</div><div class="stat-label">Following</div></div>
        </div>
        ${isMe ? `
        <div class="edit-profile-form" id="edit-profile-form">
          <input type="text" id="edit-name" placeholder="Name" value="${user.name}"/>
          <textarea id="edit-bio" placeholder="Bio" rows="2">${user.bio || ''}</textarea>
          <div style="display:flex;gap:8px;align-items:center">
            <label class="file-label" for="edit-avatar">📷 Change avatar</label>
            <input type="file" id="edit-avatar" accept="image/*" style="display:none"/>
          </div>
          <div style="display:flex;gap:8px">
            <button class="btn btn-primary btn-sm" onclick="saveProfile()">Save</button>
            <button class="btn btn-outline btn-sm" onclick="toggleEditForm()">Cancel</button>
          </div>
        </div>` : ''}
      </div>
      <div id="profile-posts"></div>
    `;
    renderPosts(posts, 'profile-posts');
  } catch (e) {
    el('profile-content').innerHTML = '<div class="no-posts">User not found.</div>';
  }
}

function toggleEditForm() {
  const form = el('edit-profile-form');
  form.classList.toggle('open');
}

async function saveProfile() {
  const formData = new FormData();
  formData.append('name', el('edit-name').value.trim());
  formData.append('bio',  el('edit-bio').value.trim());
  const avatarFile = el('edit-avatar').files[0];
  if (avatarFile) formData.append('avatar', avatarFile);
  try {
    const res = await fetch('/api/users/me', { method: 'PUT', body: formData, credentials: 'same-origin' });
    if (!res.ok) throw new Error('Failed to save.');
    const data = await res.json();
    currentUser = data.user;
    updateAuthUI();
    showToast('Profile updated!');
    loadProfile(currentUser.username);
  } catch { showToast('Failed to update profile.'); }
}

async function toggleFollow(userId, username) {
  if (!currentUser) return navigate('login');
  try {
    const res = await api(`/api/users/${userId}/follow`, { method: 'POST' });
    const btn = el(`follow-btn-${userId}`);
    if (btn) {
      btn.textContent = res.following ? 'Following' : 'Follow';
      btn.classList.toggle('following', res.following);
    }
    showToast(res.following ? `Following @${username}` : `Unfollowed @${username}`);
    loadSuggestions();
  } catch (e) { showToast(e.message); }
}

/* ══════════════════════════════════════════════════════════
   POSTS
══════════════════════════════════════════════════════════ */
function renderPosts(posts, containerId) {
  const container = el(containerId);
  if (!posts.length) {
    container.innerHTML = `<div class="no-posts">No posts yet${containerId === 'feed-posts' ? ' — follow someone to see their posts!' : '.'}</div>`;
    return;
  }
  container.innerHTML = posts.map(p => postHTML(p)).join('');
}

function postHTML(p) {
  const timeAgo = relativeTime(p.created_at);
  const isOwn   = currentUser && currentUser.id === p.user_id;
  return `
    <div class="post-card" id="post-${p.id}">
      <div class="post-header">
        <img class="avatar-md" src="${p.avatar || avatarPlaceholder(p.name)}" alt=""/>
        <div class="post-header-info">
          <div class="post-author" onclick="navigateToProfile('${p.username}')">${p.name} <span style="font-weight:400;color:var(--muted)">@${p.username}</span></div>
          <div class="post-meta">${timeAgo}</div>
        </div>
        ${isOwn ? `<button class="action-btn delete-btn" onclick="deletePost(${p.id})" title="Delete">🗑</button>` : ''}
      </div>
      <div class="post-content">${escHtml(p.content)}</div>
      ${p.image ? `<img class="post-image" src="${p.image}" alt="post image" loading="lazy"/>` : ''}
      <div class="post-actions">
        <button class="action-btn ${p.liked ? 'liked' : ''}" id="like-btn-${p.id}" onclick="toggleLike(${p.id})">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="${p.liked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/></svg>
          <span id="like-count-${p.id}">${p.likes}</span>
        </button>
        <button class="action-btn" onclick="toggleComments(${p.id})">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg>
          <span id="comment-count-${p.id}">${p.comments}</span>
        </button>
      </div>
      <div class="comments-section" id="comments-${p.id}" style="display:none"></div>
    </div>
  `;
}

async function toggleLike(postId) {
  if (!currentUser) return (navigate('login'), showToast('Log in to like posts.'));
  try {
    const res  = await api(`/api/posts/${postId}/like`, { method: 'POST' });
    const btn  = el(`like-btn-${postId}`);
    const cnt  = el(`like-count-${postId}`);
    const icon = btn.querySelector('path');
    btn.classList.toggle('liked', res.liked);
    icon.setAttribute('fill', res.liked ? 'currentColor' : 'none');
    cnt.textContent = res.count;
  } catch {}
}

async function toggleComments(postId) {
  const section = el(`comments-${postId}`);
  if (section.style.display === 'none') {
    section.style.display = 'block';
    openComments.add(postId);
    await loadComments(postId);
  } else {
    section.style.display = 'none';
    openComments.delete(postId);
  }
}

async function loadComments(postId) {
  const section  = el(`comments-${postId}`);
  const comments = await api(`/api/posts/${postId}/comments`);
  const countEl  = el(`comment-count-${postId}`);
  if (countEl) countEl.textContent = comments.length;

  section.innerHTML = `
    <div class="comments-list">
      ${comments.map(c => `
        <div class="comment-item" id="comment-${c.id}">
          <img class="avatar-sm" src="${c.avatar || avatarPlaceholder(c.name)}" alt=""/>
          <div class="comment-bubble">
            <div class="comment-author" onclick="navigateToProfile('${c.username}')">${c.name}</div>
            <div class="comment-text">${escHtml(c.content)}</div>
            <div style="display:flex;align-items:center;gap:12px">
              <div class="comment-time">${relativeTime(c.created_at)}</div>
              ${currentUser && currentUser.id === c.user_id
                ? `<button class="btn-ghost" style="font-size:.75rem;color:var(--danger)" onclick="deleteComment(${c.id},${postId})">Delete</button>`
                : ''}
            </div>
          </div>
        </div>
      `).join('')}
    </div>
    ${currentUser ? `
    <div class="comment-form">
      <img class="avatar-sm" src="${currentUser.avatar || avatarPlaceholder(currentUser.name)}" alt=""/>
      <input type="text" id="comment-input-${postId}" placeholder="Write a comment…" onkeydown="if(event.key==='Enter')submitComment(${postId})"/>
      <button class="btn btn-primary btn-sm" onclick="submitComment(${postId})">Send</button>
    </div>` : `<p style="font-size:.85rem;color:var(--muted);margin-top:8px"><a href="#" onclick="navigate('login')">Log in</a> to comment.</p>`}
  `;
}

async function submitComment(postId) {
  const input   = el(`comment-input-${postId}`);
  const content = input.value.trim();
  if (!content) return;
  try {
    await api(`/api/posts/${postId}/comments`, { method: 'POST', body: { content } });
    input.value = '';
    await loadComments(postId);
  } catch (e) { showToast(e.message); }
}

async function deleteComment(commentId, postId) {
  if (!confirm('Delete this comment?')) return;
  try {
    await api(`/api/comments/${commentId}`, { method: 'DELETE' });
    await loadComments(postId);
  } catch { showToast('Failed to delete comment.'); }
}

async function deletePost(postId) {
  if (!confirm('Delete this post?')) return;
  try {
    await api(`/api/posts/${postId}`, { method: 'DELETE' });
    const card = el(`post-${postId}`);
    if (card) card.remove();
    showToast('Post deleted.');
  } catch { showToast('Failed to delete.'); }
}

/* ══════════════════════════════════════════════════════════
   COMPOSE
══════════════════════════════════════════════════════════ */
async function createPost() {
  if (!currentUser) return navigate('login');
  const content = el('compose-text').value.trim();
  if (!content) return showToast('Write something first.');
  const formData = new FormData();
  formData.append('content', content);
  const imgFile = el('compose-image').files[0];
  if (imgFile) formData.append('image', imgFile);
  try {
    const res = await fetch('/api/posts', { method: 'POST', body: formData, credentials: 'same-origin' });
    if (!res.ok) throw new Error('Failed to post.');
    const post = await res.json();
    el('compose-text').value = '';
    clearImagePreview();
    const container = el('feed-posts');
    if (container.querySelector('.no-posts')) container.innerHTML = '';
    container.insertAdjacentHTML('afterbegin', postHTML(post));
    showToast('Posted! 🎉');
  } catch { showToast('Failed to create post.'); }
}

function previewImage(input) {
  if (!input.files[0]) return;
  const reader = new FileReader();
  reader.onload = e => {
    el('image-preview').src = e.target.result;
    el('image-preview-wrap').style.display = 'block';
  };
  reader.readAsDataURL(input.files[0]);
}

function clearImagePreview() {
  el('compose-image').value = '';
  el('image-preview').src = '';
  el('image-preview-wrap').style.display = 'none';
}

/* ══════════════════════════════════════════════════════════
   SUGGESTIONS
══════════════════════════════════════════════════════════ */
async function loadSuggestions() {
  if (!currentUser) return;
  try {
    const users = await api('/api/suggestions');
    const list  = el('suggestions-list');
    if (!users.length) { el('suggestions-card').style.display = 'none'; return; }
    el('suggestions-card').style.display = 'block';
    list.innerHTML = users.map(u => `
      <div class="suggestion-item">
        <img class="avatar-sm" src="${u.avatar || avatarPlaceholder(u.name)}" alt=""/>
        <div class="suggestion-info">
          <div class="suggestion-name" onclick="navigateToProfile('${u.username}')">${u.name}</div>
          <div class="suggestion-uname">@${u.username}</div>
        </div>
        <button class="btn-follow" id="sugg-follow-${u.id}" onclick="toggleFollow(${u.id},'${u.username}')">Follow</button>
      </div>
    `).join('');
  } catch {}
}

/* ══════════════════════════════════════════════════════════
   FOLLOWERS / FOLLOWING MODAL
══════════════════════════════════════════════════════════ */
async function openFollowersList(userId, type) {
  el('modal-title').textContent = type === 'followers' ? 'Followers' : 'Following';
  el('modal-overlay').classList.add('open');
  el('modal').classList.add('open');
  el('modal-body').innerHTML = '<div style="padding:20px;color:var(--muted)">Loading…</div>';
  try {
    const users = await api(`/api/users/${userId}/${type}`);
    el('modal-body').innerHTML = users.length
      ? users.map(u => `
          <div class="modal-user-item" onclick="closeModal(); navigateToProfile('${u.username}')">
            <img class="avatar-md" src="${u.avatar || avatarPlaceholder(u.name)}" alt=""/>
            <div>
              <div class="modal-user-name">${u.name}</div>
              <div class="modal-user-uname">@${u.username}</div>
            </div>
          </div>
        `).join('')
      : '<div style="padding:20px;color:var(--muted)">None yet.</div>';
  } catch { el('modal-body').innerHTML = '<div style="padding:20px;color:var(--muted)">Failed to load.</div>'; }
}

function closeModal() {
  el('modal-overlay').classList.remove('open');
  el('modal').classList.remove('open');
}

/* ══════════════════════════════════════════════════════════
   HELPERS
══════════════════════════════════════════════════════════ */
async function api(url, { method = 'GET', body } = {}) {
  const res = await fetch(url, {
    method,
    headers: body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {},
    body: body && !(body instanceof FormData) ? JSON.stringify(body) : body,
    credentials: 'same-origin',
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function el(id) { return document.getElementById(id); }

let _toastTimer;
function showToast(msg) {
  const t = el('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

function showErr(el, msg) { el.textContent = msg; el.style.display = 'block'; }

function escHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function avatarPlaceholder(name) {
  const initials = name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0,2);
  const colours  = ['6366f1','7c3aed','0ea5e9','10b981','f59e0b','ef4444','ec4899'];
  const colour   = colours[name.charCodeAt(0) % colours.length];
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(initials)}&background=${colour}&color=fff&size=128`;
}

function relativeTime(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60)   return 'just now';
  if (s < 3600) return `${Math.floor(s/60)}m ago`;
  if (s < 86400) return `${Math.floor(s/3600)}h ago`;
  return `${Math.floor(s/86400)}d ago`;
}
