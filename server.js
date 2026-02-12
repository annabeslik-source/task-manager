require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { createClient } = require("@supabase/supabase-js");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

// Build a per-request Supabase client authorized with the user's JWT.
function createAuthorizedClient(token) {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    global: {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  });
}

// Require a valid Bearer token, then attach user/role/db client to req.auth.
async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: "Missing authorization token" });
  }

  const userClient = createAuthorizedClient(token);
  const { data: userData, error: userError } = await userClient.auth.getUser(token);

  if (userError || !userData?.user) {
    return res.status(401).json({ error: "Invalid or expired token" });
  }

  const { data: profile } = await userClient
    .from("profiles")
    .select("role")
    .eq("id", userData.user.id)
    .maybeSingle();

  req.auth = {
    token,
    user: userData.user,
    role: profile?.role || "user",
    db: userClient
  };

  next();
}

// Gate route access to users with admin role.
function requireAdmin(req, res, next) {
  if (req.auth?.role !== "admin") {
    return res.status(403).json({ error: "Admin access required" });
  }

  next();
}

// Resolve { userId -> email } for assignee display in API responses.
async function getProfileEmailMap(db, userIds) {
  const uniqueIds = [...new Set((userIds || []).filter(Boolean))];
  if (!uniqueIds.length) return new Map();

  const { data, error } = await db
    .from("profiles")
    .select("id, email")
    .in("id", uniqueIds);

  if (error) {
    return new Map();
  }

  return new Map((data || []).map((profile) => [profile.id, profile.email || null]));
}

// Enrich task objects with assigned_email derived from profiles.
function withAssignedEmail(tasks, emailMap) {
  return (tasks || []).map((task) => ({
    ...task,
    assigned_email: task.assigned_to ? emailMap.get(task.assigned_to) || null : null
  }));
}

// Register
app.post("/register", async (req, res) => {
  const { email, password } = req.body;

  const { data, error } = await supabase.auth.signUp({
    email,
    password
  });

  if (error) return res.status(400).json({ error: error.message });

  res.json(data);
});

// Login
app.post("/login", async (req, res) => {
  const { email, password } = req.body;

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password
  });

  if (error) return res.status(400).json({ error: error.message });

  res.json(data);
});

app.get("/me", requireAuth, async (req, res) => {
  res.json({
    id: req.auth.user.id,
    email: req.auth.user.email,
    role: req.auth.role
  });
});

// Admin routes
app.get("/tasks", requireAuth, requireAdmin, async (req, res) => {
  const { data, error } = await req.auth.db
    .from("tasks")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) return res.status(400).json({ error: error.message });

  const emailMap = await getProfileEmailMap(req.auth.db, data.map((task) => task.assigned_to));
  res.json(withAssignedEmail(data, emailMap));
});

app.post("/tasks", requireAuth, requireAdmin, async (req, res) => {
  const { title, description, assigned_to } = req.body;

  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: "Title is required" });
  }

  const payload = {
    title: String(title).trim(),
    description: description ? String(description).trim() : null,
    assigned_to: assigned_to || null,
    created_by: req.auth.user.id,
    status: "pending"
  };

  const { data, error } = await req.auth.db
    .from("tasks")
    .insert(payload)
    .select("*")
    .single();

  if (error) return res.status(400).json({ error: error.message });

  res.status(201).json(data);
});

app.get("/users", requireAuth, requireAdmin, async (req, res) => {
  const { data, error } = await req.auth.db
    .from("profiles")
    .select("id, email, role")
    .neq("role", "admin")
    .order("email", { ascending: true });

  if (error) {
    if (String(error.message || "").toLowerCase().includes("email")) {
      return res.status(400).json({
        error: "profiles.email column is required to show emails. Add it in Supabase and fill values."
      });
    }
    return res.status(400).json({ error: error.message });
  }

  res.json(data || []);
});

// User routes
app.get("/my-tasks", requireAuth, async (req, res) => {
  const { data, error } = await req.auth.db
    .from("tasks")
    .select("*")
    .eq("assigned_to", req.auth.user.id)
    .order("created_at", { ascending: false });

  if (error) return res.status(400).json({ error: error.message });

  const emailMap = await getProfileEmailMap(req.auth.db, data.map((task) => task.assigned_to));
  res.json(withAssignedEmail(data, emailMap));
});

app.patch("/tasks/:id", requireAuth, async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  if (!["pending", "done"].includes(status)) {
    return res.status(400).json({ error: "Status must be pending or done" });
  }

  const query = req.auth.db
    .from("tasks")
    .update({ status })
    .eq("id", id);

  const scopedQuery = req.auth.role === "admin"
    ? query
    : query.eq("assigned_to", req.auth.user.id);

  const { data, error } = await scopedQuery.select("*").maybeSingle();

  if (error) return res.status(400).json({ error: error.message });
  if (!data) return res.status(404).json({ error: "Task not found or access denied" });

  res.json(data);
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
