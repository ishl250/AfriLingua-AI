import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import multer from "multer";
import Database from "better-sqlite3";
import fs from "fs";
import cors from "cors";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

// Database setup
const db = new Database("afrilingua.db");
db.exec(`
  CREATE TABLE IF NOT EXISTS entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    language TEXT,
    audio_path TEXT,
    transcription TEXT,
    translation TEXT,
    explanation TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

// Multer setup for audio uploads
const uploadDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir);
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, file.fieldname + "-" + uniqueSuffix + path.extname(file.originalname));
  },
});

const upload = multer({ storage });

app.use(cors());
app.use(express.json());
app.use("/uploads", express.static(uploadDir));

// API Endpoints

// 1. Audio Upload API
app.post("/api/upload-audio", upload.single("audio"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No audio file uploaded" });
  }
  res.json({ filePath: `/uploads/${req.file.filename}` });
});

// 2. Save Results API
app.post("/api/save-entry", (req, res) => {
  const { language, audio_path, transcription, translation, explanation } = req.body;
  
  try {
    const stmt = db.prepare(`
      INSERT INTO entries (language, audio_path, transcription, translation, explanation)
      VALUES (?, ?, ?, ?, ?)
    `);
    const result = stmt.run(language, audio_path, transcription, translation, explanation);
    res.json({ id: result.lastInsertRowid });
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: "Failed to save entry" });
  }
});

// 3. Fetch Data API
app.get("/api/entries", (req, res) => {
  const { search } = req.query;
  try {
    let entries;
    if (search) {
      const stmt = db.prepare("SELECT * FROM entries WHERE language LIKE ? ORDER BY created_at DESC");
      entries = stmt.all(`%${search}%`);
    } else {
      const stmt = db.prepare("SELECT * FROM entries ORDER BY created_at DESC");
      entries = stmt.all();
    }
    res.json(entries);
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: "Failed to fetch entries" });
  }
});

// 4. Update Entry API
app.put("/api/entries/:id", (req, res) => {
  const { id } = req.params;
  const { transcription, translation, explanation } = req.body;
  
  try {
    const stmt = db.prepare(`
      UPDATE entries 
      SET transcription = ?, translation = ?, explanation = ?
      WHERE id = ?
    `);
    const result = stmt.run(transcription, translation, explanation, id);
    
    if (result.changes > 0) {
      res.json({ success: true });
    } else {
      res.status(404).json({ error: "Entry not found" });
    }
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: "Failed to update entry" });
  }
});

// Vite middleware setup
async function setupVite() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

setupVite();
