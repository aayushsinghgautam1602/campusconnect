const client = window.ccSupabase;
let currentUser = null, currentName = "Student", posts = [];

const welcome = document.getElementById("welcome"),
  postsEl = document.getElementById("posts"),
  studentsEl = document.getElementById("students"),
  eventsListEl = document.getElementById("events-list"),
  feedMessage = document.getElementById("feed-message"),
  eventForm = document.getElementById("event-form"),
  eventMessage = document.getElementById("event-message"),
  eventTitle = document.getElementById("event-title"),
  eventDate = document.getElementById("event-date"),
  eventLocation = document.getElementById("event-location"),
  eventDesc = document.getElementById("event-desc"),
  createEventBtn = document.getElementById("create-event-btn"),
  profileForm = document.getElementById("profile-form"),
  profileMessage = document.getElementById("profile-message"),
  profName = document.getElementById("prof-name"),
  profDept = document.getElementById("prof-dept"),
  profSem = document.getElementById("prof-sem"),
  profBio = document.getElementById("prof-bio"),
  saveProfileBtn = document.getElementById("save-profile-btn");

function setMessage(el, text, isError = false) {
  el.textContent = text;
  el.className = "message " + (isError ? "error" : "success");
}

function make(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}

(async () => {
  const { data, error } = await client.auth.getSession();
  if (error || !data.session) {
    location.href = "auth.html";
    return;
  }
  currentUser = data.session.user;
  currentName = currentUser.user_metadata?.full_name || currentUser.email?.split("@")[0] || "Student";
  await loadMyProfile();
  await Promise.all([loadPosts(), loadStudents(), loadEvents()]);
})();

async function loadMyProfile() {
  const { data: profile, error } = await client
    .from("profiles")
    .select("full_name,department,semester,bio")
    .eq("id", currentUser.id)
    .maybeSingle();

  if (error) {
    console.warn("Profile load warning:", error.message);
    profName.value = currentName;
    welcome.textContent = "Hi, " + currentName;
    return;
  }

  currentName = profile?.full_name || currentName;
  profName.value = profile?.full_name || currentName;
  profDept.value = profile?.department || "";
  profSem.value = profile?.semester || "";
  profBio.value = profile?.bio || "";
  welcome.textContent = "Hi, " + currentName;
}

profileForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const full_name = profName.value.trim();
  const department = profDept.value.trim();
  const semester = profSem.value.trim();
  const bio = profBio.value.trim();

  if (!full_name) {
    setMessage(profileMessage, "Please enter your full name.", true);
    return;
  }

  saveProfileBtn.disabled = true;
  saveProfileBtn.textContent = "Saving...";

  const { error } = await client
    .from("profiles")
    .upsert(
      { id: currentUser.id, full_name, department, semester, bio },
      { onConflict: "id" }
    );

  if (error) {
    setMessage(profileMessage, "Could not save profile: " + error.message, true);
  } else {
    currentName = full_name;
    welcome.textContent = "Hi, " + currentName;
    setMessage(profileMessage, "Profile updated.");
    await Promise.all([loadPosts({ silent: true }), loadStudents(), loadEvents()]);
  }

  saveProfileBtn.disabled = false;
  saveProfileBtn.textContent = "Save profile";
});

document.getElementById("logout").addEventListener("click", async () => {
  await client.auth.signOut();
  location.href = "auth.html";
});

async function loadStudents() {
  if (!studentsEl) return;

  const heading = make("div");
  heading.append(make("div", "eyebrow", "DIRECTORY"), make("h2", "", "Students"));

  const { data: profiles, error } = await client
    .from("profiles")
    .select("id,full_name,department,semester,bio")
    .order("full_name", { ascending: true })
    .limit(100);

  if (error) {
    studentsEl.replaceChildren(heading, make("p", "empty", "Couldn't load students: " + error.message));
    return;
  }

  const list = profiles || [];
  if (!list.length) {
    studentsEl.replaceChildren(heading, make("p", "empty", "No student profiles found yet."));
    return;
  }

  const grid = make("div", "students-grid");
  for (const s of list) {
    const name = s.full_name || "Campus member";
    const card = make("div", "student-card");
    const av = make("div", "avatar", name.slice(0, 2).toUpperCase());
    const info = make("div");
    const meta = [s.department, s.semester ? `Sem ${s.semester}` : ""].filter(Boolean).join(" · ") || "Campus member";
    info.append(make("b", "", name), make("small", "", meta));
    if (s.bio) info.append(make("small", "", s.bio));
    card.append(av, info);
    grid.append(card);
  }

  studentsEl.replaceChildren(heading, grid);
}

async function loadEvents() {
  if (!eventsListEl) return;
  eventsListEl.replaceChildren(make("p", "empty", "Loading campus events..."));

  const { data: rawEvents, error } = await client
    .from("events")
    .select("id,creator_id,title,event_date,location,description,created_at")
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    eventsListEl.replaceChildren(make("p", "empty", "Couldn't load events: " + error.message));
    return;
  }

  const list = rawEvents || [];
  if (!list.length) {
    eventsListEl.replaceChildren(make("p", "empty", "No upcoming events yet. Add the first one above!"));
    return;
  }

  const creatorIds = [...new Set(list.map((ev) => ev.creator_id).filter(Boolean))];
  const creatorMap = new Map();
  if (creatorIds.length) {
    const { data: profiles } = await client
      .from("profiles")
      .select("id,full_name")
      .in("id", creatorIds);
    for (const p of profiles || []) creatorMap.set(p.id, p.full_name);
  }

  const frag = document.createDocumentFragment();
  for (const ev of list) {
    const card = make("article", "event-card");
    const title = make("h3", "", ev.title);
    const meta = make("small", "event-meta", `${ev.event_date} · ${ev.location} · By ${creatorMap.get(ev.creator_id) || "Campus member"}`);
    card.append(title, meta);
    if (ev.description) card.append(make("p", "", ev.description));
    if (ev.creator_id === currentUser.id) {
      const del = make("button", "delete-btn", "Delete");
      del.type = "button";
      del.addEventListener("click", () => deleteEvent(ev.id));
      card.append(del);
    }
    frag.append(card);
  }
  eventsListEl.replaceChildren(frag);
}

eventForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = eventTitle.value.trim();
  const event_date = eventDate.value.trim();
  const location = eventLocation.value.trim();
  const description = eventDesc.value.trim();

  if (!title || !event_date || !location) return;
  createEventBtn.disabled = true;
  createEventBtn.textContent = "Adding...";

  const { error } = await client
    .from("events")
    .insert({ creator_id: currentUser.id, title, event_date, location, description });

  if (error) {
    setMessage(eventMessage, "Could not add event: " + error.message, true);
  } else {
    eventTitle.value = "";
    eventDate.value = "";
    eventLocation.value = "";
    eventDesc.value = "";
    setMessage(eventMessage, "Event published.");
    await loadEvents();
  }

  createEventBtn.disabled = false;
  createEventBtn.textContent = "Add event";
});

async function deleteEvent(id) {
  if (!confirm("Delete this event?")) return;
  const { error } = await client.from("events").delete().eq("id", id);
  if (error) setMessage(eventMessage, "Delete failed: " + error.message, true);
  else {
    setMessage(eventMessage, "Event deleted.");
    await loadEvents();
  }
}

async function loadPosts(options = {}) {
  const { silent = false } = options;
  if (!silent) {
    postsEl.replaceChildren(make("p", "empty", "Loading community posts..."));
  }

  const { data: rawPosts, error: postsError } = await client
    .from("posts")
    .select("id,author_id,content,created_at")
    .order("created_at", { ascending: false })
    .limit(50);

  if (postsError) {
    if (!silent) {
      postsEl.replaceChildren(make("p", "empty", "Couldn't load posts: " + postsError.message));
    } else {
      setMessage(feedMessage, "Couldn't refresh feed: " + postsError.message, true);
    }
    return;
  }

  const basePosts = rawPosts || [];
  if (!basePosts.length) {
    posts = [];
    renderPosts();
    return;
  }

  const postIds = basePosts.map((p) => p.id);

  // Fetch likes
  const likesByPost = new Map();
  if (postIds.length) {
    const { data: likes, error: likesError } = await client
      .from("post_likes")
      .select("post_id,user_id")
      .in("post_id", postIds);

    if (likesError) console.warn("Likes fetch warning:", likesError.message);
    for (const row of likes || []) {
      if (!likesByPost.has(row.post_id)) likesByPost.set(row.post_id, []);
      likesByPost.get(row.post_id).push({ user_id: row.user_id });
    }
  }

  // Fetch comments
  const commentsByPost = new Map();
  let commentAuthorIds = [];
  if (postIds.length) {
    const { data: comments, error: commentsError } = await client
      .from("post_comments")
      .select("id,post_id,author_id,content,created_at")
      .in("post_id", postIds)
      .order("created_at", { ascending: true });

    if (commentsError) console.warn("Comments fetch warning:", commentsError.message);
    for (const c of comments || []) {
      if (!commentsByPost.has(c.post_id)) commentsByPost.set(c.post_id, []);
      commentsByPost.get(c.post_id).push(c);
      if (c.author_id) commentAuthorIds.push(c.author_id);
    }
  }

  // Fetch all needed profiles (post authors + comment authors)
  const authorIds = [...new Set([...basePosts.map((p) => p.author_id).filter(Boolean), ...commentAuthorIds])];
  const profileMap = new Map();
  if (authorIds.length) {
    const { data: profiles, error: profError } = await client
      .from("profiles")
      .select("id,full_name,department,semester")
      .in("id", authorIds);

    if (profError) console.warn("Profiles fetch warning:", profError.message);
    for (const prof of profiles || []) {
      profileMap.set(prof.id, prof);
    }
  }

  posts = basePosts.map((p) => ({
    ...p,
    profiles: profileMap.get(p.author_id) || { full_name: "Campus member" },
    post_likes: likesByPost.get(p.id) || [],
    post_comments: (commentsByPost.get(p.id) || []).map((c) => ({
      ...c,
      author_name: profileMap.get(c.author_id)?.full_name || "Campus member",
    })),
  }));

  renderPosts();
}

function renderPosts() {
  postsEl.replaceChildren();
  if (!posts.length) {
    postsEl.append(make("p", "empty", "No updates yet. Be the first to share something!"));
    return;
  }
  for (const post of posts) {
    const card = make("article", "post-card"),
      top = make("div", "post-top");
    const prof = post.profiles || {};
    const author = prof.full_name || "Campus member";
    const subParts = [prof.department, prof.semester ? `Sem ${prof.semester}` : "", new Date(post.created_at).toLocaleString()].filter(Boolean);
    const av = make("div", "avatar", author.slice(0, 2).toUpperCase());
    const meta = make("div"),
      b = make("b", "", author),
      small = make("small", "", subParts.join(" · "));
    meta.append(b, small);
    top.append(av, meta);

    const body = make("p", "", post.content);
    const liked = (post.post_likes || []).some((x) => x.user_id === currentUser.id);
    const like = make("button", "like-btn", (liked ? "♥" : "♡") + " " + (post.post_likes || []).length + " Likes");
    like.type = "button";
    like.addEventListener("click", () => toggleLike(post, liked, like));

    card.append(top, body, like);
    if (post.author_id === currentUser.id) {
      const del = make("button", "delete-btn", "Delete");
      del.type = "button";
      del.addEventListener("click", () => deletePost(post.id));
      card.append(del);
    }

    // Comments section
    const commentsWrap = make("div", "comments-section");
    const commentsList = make("div", "comments-list");
    for (const c of post.post_comments || []) {
      const row = make("div", "comment-item");
      const textWrap = make("div", "comment-body");
      textWrap.append(make("b", "", c.author_name), make("span", "", c.content));
      row.append(textWrap);
      if (c.author_id === currentUser.id) {
        const cDel = make("button", "comment-del", "×");
        cDel.type = "button";
        cDel.title = "Delete comment";
        cDel.addEventListener("click", () => deleteComment(c.id));
        row.append(cDel);
      }
      commentsList.append(row);
    }

    const cForm = make("form", "comment-form");
    const cInput = make("input", "comment-input");
    cInput.type = "text";
    cInput.maxLength = 500;
    cInput.placeholder = "Write a comment...";
    cInput.required = true;
    const cBtn = make("button", "comment-btn", "Post");
    cBtn.type = "submit";
    cForm.append(cInput, cBtn);
    cForm.addEventListener("submit", (e) => addComment(e, post.id, cInput, cBtn));

    commentsWrap.append(commentsList, cForm);
    card.append(commentsWrap);
    postsEl.append(card);
  }
}

async function addComment(e, postId, input, button) {
  e.preventDefault();
  const content = input.value.trim();
  if (!content) return;
  button.disabled = true;
  button.textContent = "...";
  const { error } = await client
    .from("post_comments")
    .insert({ post_id: postId, author_id: currentUser.id, content });
  if (error) {
    setMessage(feedMessage, "Comment failed: " + error.message, true);
    button.disabled = false;
    button.textContent = "Post";
  } else {
    input.value = "";
    await loadPosts({ silent: true });
  }
}

async function deleteComment(id) {
  const { error } = await client.from("post_comments").delete().eq("id", id);
  if (error) setMessage(feedMessage, "Could not delete comment: " + error.message, true);
  else await loadPosts({ silent: true });
}

async function toggleLike(post, liked, button) {
  button.disabled = true;
  const action = liked
    ? client.from("post_likes").delete().eq("post_id", post.id).eq("user_id", currentUser.id)
    : client.from("post_likes").insert({ post_id: post.id, user_id: currentUser.id });
  const { error } = await action;
  if (error) {
    setMessage(feedMessage, "Like update failed: " + error.message, true);
    button.disabled = false;
  } else {
    await loadPosts({ silent: true });
  }
}

async function deletePost(id) {
  if (!confirm("Delete this post?")) return;
  const { error } = await client.from("posts").delete().eq("id", id);
  if (error) setMessage(feedMessage, "Delete failed: " + error.message, true);
  else {
    setMessage(feedMessage, "Post deleted.");
    await loadPosts({ silent: true });
  }
}

document.getElementById("post-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = document.getElementById("post-text"),
    button = document.getElementById("publish-btn"),
    content = input.value.trim();
  if (!content) return;
  button.disabled = true;
  button.textContent = "Publishing...";
  const { error } = await client.from("posts").insert({ author_id: currentUser.id, content });
  if (error) setMessage(feedMessage, "Could not publish: " + error.message, true);
  else {
    input.value = "";
    setMessage(feedMessage, "Your post is now shared with the campus.");
    await loadPosts({ silent: true });
  }
  button.disabled = false;
  button.textContent = "Publish post";
});
