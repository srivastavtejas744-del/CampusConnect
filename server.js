require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const path = require("path");

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI;
const JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "admin@campusconnect.com").trim().toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  role: { type: String, enum: ["student", "admin"], default: "student" }
}, { timestamps: true });

const eventSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  description: { type: String, default: "" },
  date: { type: Date, required: true },
  venue: { type: String, required: true, trim: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" }
}, { timestamps: true });

const registrationSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  event: { type: mongoose.Schema.Types.ObjectId, ref: "Event", required: true }
}, { timestamps: true });

registrationSchema.index({ student: 1, event: 1 }, { unique: true });

const User = mongoose.model("User", userSchema);
const Event = mongoose.model("Event", eventSchema);
const Registration = mongoose.model("Registration", registrationSchema);

function createToken(user) {
  return jwt.sign(
    { id: user._id.toString(), role: user.role, email: user.email },
    JWT_SECRET,
    { expiresIn: "7d" }
  );
}

function auth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: "Please log in first." });

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ message: "Session expired. Please log in again." });
  }
}

function adminOnly(req, res, next) {
  if (req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required." });
  }
  next();
}

async function seedAdmin() {
  if (!ADMIN_PASSWORD) {
    throw new Error("ADMIN_PASSWORD is missing in .env");
  }

  const hashedPassword = await bcrypt.hash(ADMIN_PASSWORD, 12);

  // Upsert guarantees this configured account has admin role even if it
  // was previously registered through the student signup form.
  await User.findOneAndUpdate(
    { email: ADMIN_EMAIL },
    {
      $set: {
        name: "CampusConnect Admin",
        email: ADMIN_EMAIL,
        password: hashedPassword,
        role: "admin"
      }
    },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );

  console.log(`Admin account ready: ${ADMIN_EMAIL}`);
}

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", database: mongoose.connection.readyState === 1 ? "connected" : "disconnected" });
});

app.post("/api/auth/register", async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ message: "Name, email and password are required." });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters." });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // The configured admin address must never be created as a student.
    if (normalizedEmail === ADMIN_EMAIL) {
      return res.status(403).json({ message: "This email is reserved for the administrator." });
    }

    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) return res.status(409).json({ message: "An account with this email already exists." });

    const hashedPassword = await bcrypt.hash(password, 12);
    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: "student"
    });

    res.status(201).json({
      message: "Account created successfully.",
      token: createToken(user),
      user: { id: user._id, name: user.name, email: user.email, role: user.role }
    });
  } catch (error) {
    console.error("Register error:", error);
    res.status(500).json({ message: "Could not create account." });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ message: "Email and password are required." });

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) return res.status(401).json({ message: "Invalid email or password." });

    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) return res.status(401).json({ message: "Invalid email or password." });

    const token = createToken(user);
    res.json({
      message: "Login successful.",
      token,
      user: { id: user._id, name: user.name, email: user.email, role: user.role }
    });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ message: "Could not log in." });
  }
});

app.get("/api/auth/me", auth, async (req, res) => {
  const user = await User.findById(req.user.id).select("name email role");
  if (!user) return res.status(404).json({ message: "User not found." });
  res.json({ user: { id: user._id, name: user.name, email: user.email, role: user.role } });
});

app.get("/api/events", auth, async (req, res) => {
  const events = await Event.find().sort({ date: 1 });
  res.json({ events });
});

app.post("/api/events", auth, adminOnly, async (req, res) => {
  try {
    const { title, description, date, venue } = req.body;
    if (!title || !date || !venue) {
      return res.status(400).json({ message: "Title, date and venue are required." });
    }
    const event = await Event.create({
      title: title.trim(),
      description: description || "",
      date: new Date(date),
      venue: venue.trim(),
      createdBy: req.user.id
    });
    res.status(201).json({ message: "Event created successfully.", event });
  } catch (error) {
    console.error("Create event error:", error);
    res.status(500).json({ message: "Could not create event." });
  }
});

app.delete("/api/events/:id", auth, adminOnly, async (req, res) => {
  try {
    const event = await Event.findByIdAndDelete(req.params.id);
    if (!event) return res.status(404).json({ message: "Event not found." });
    await Registration.deleteMany({ event: event._id });
    res.json({ message: "Event deleted successfully." });
  } catch {
    res.status(400).json({ message: "Invalid event ID." });
  }
});

app.post("/api/events/:id/register", auth, async (req, res) => {
  try {
    if (req.user.role !== "student") {
      return res.status(403).json({ message: "Only students can register for events." });
    }
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ message: "Event not found." });

    const registration = await Registration.findOneAndUpdate(
      { student: req.user.id, event: event._id },
      { $setOnInsert: { student: req.user.id, event: event._id } },
      { upsert: true, new: true }
    );
    res.json({ message: "Registration successful.", registration });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "You are already registered for this event." });
    console.error("Registration error:", error);
    res.status(500).json({ message: "Could not register for event." });
  }
});

app.get("/api/registrations/mine", auth, async (req, res) => {
  const registrations = await Registration.find({ student: req.user.id })
    .populate("event")
    .sort({ createdAt: -1 });
  res.json({ registrations });
});

app.get("/api/registrations", auth, adminOnly, async (req, res) => {
  const registrations = await Registration.find()
    .populate("student", "name email")
    .populate("event", "title date venue")
    .sort({ createdAt: -1 });
  res.json({ registrations });
});

async function start() {
  if (!MONGO_URI || !MONGO_URI.startsWith("mongodb")) {
    throw new Error("MONGO_URI is missing or invalid in .env");
  }
  if (!JWT_SECRET) throw new Error("JWT_SECRET is missing in .env");

  await mongoose.connect(MONGO_URI);
  console.log("MongoDB connected successfully");

  await seedAdmin();

  app.listen(PORT, () => {
    console.log(`CampusConnect running on http://localhost:${PORT}`);
  });
}

start().catch((error) => {
  console.error("Startup failed:", error.message);
  process.exit(1);
});
