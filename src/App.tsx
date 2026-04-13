import React, { useState, useEffect, useRef } from "react";
import { GoogleGenAI, Type } from "@google/genai";
import { 
  Mic, 
  Square, 
  Upload, 
  Save, 
  Search, 
  Languages, 
  History, 
  Play, 
  Pause,
  Loader2,
  Trash2,
  ChevronRight,
  Info,
  ChevronDown,
  ChevronUp,
  Edit2,
  X,
  Check
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

// Initialize Gemini API
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

interface Entry {
  id: number;
  language: string;
  audio_path: string;
  transcription: string;
  translation: string;
  explanation: string;
  created_at: string;
}

interface ProcessedResult {
  transcription: string;
  translation: string;
  explanation: string;
}

const formatDuration = (seconds: number) => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
};

const ArchiveAudioPlayer = ({ src }: { src: string }) => {
  const [playbackRate, setPlaybackRate] = useState(1);
  const audioRef = useRef<HTMLAudioElement>(null);

  const handleRateChange = (rate: number) => {
    setPlaybackRate(rate);
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
  };

  return (
    <div className="space-y-2">
      <audio ref={audioRef} src={src} controls className="h-8 w-full" />
      <div className="flex items-center gap-2">
        <span className="text-[9px] font-bold text-stone-400 uppercase">Speed:</span>
        {[0.5, 1, 1.5, 2].map((rate) => (
          <button
            key={rate}
            onClick={() => handleRateChange(rate)}
            className={`text-[9px] font-bold px-1.5 py-0.5 rounded transition-all ${
              playbackRate === rate ? "bg-olive text-white" : "bg-stone-100 text-stone-500 hover:bg-stone-200"
            }`}
          >
            {rate}x
          </button>
        ))}
      </div>
    </div>
  );
};

export default function App() {
  const [isRecording, setIsRecording] = useState(false);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [language, setLanguage] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState<ProcessedResult | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isExplanationExpanded, setIsExplanationExpanded] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState({ transcription: "", translation: "", explanation: "" });
  const [isUpdating, setIsUpdating] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    fetchEntries();
  }, []);

  const fetchEntries = async (query = "") => {
    try {
      const response = await fetch(`/api/entries${query ? `?search=${query}` : ""}`);
      const data = await response.json();
      setEntries(data);
    } catch (error) {
      console.error("Error fetching entries:", error);
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: "audio/wav" });
        setAudioBlob(blob);
        setAudioUrl(URL.createObjectURL(blob));
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingDuration(0);
      timerRef.current = setInterval(() => {
        setRecordingDuration(prev => prev + 1);
      }, 1000);
    } catch (error) {
      console.error("Error starting recording:", error);
      alert("Could not access microphone. Please check permissions.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop());
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      setAudioBlob(file);
      setAudioUrl(URL.createObjectURL(file));
    }
  };

  const processAudio = async () => {
    if (!audioBlob || !language) {
      alert("Please provide an audio file and specify the language.");
      return;
    }

    setIsProcessing(true);
    setResult(null);
    setIsExplanationExpanded(false);

    try {
      // Convert blob to base64
      const reader = new FileReader();
      const base64Promise = new Promise<string>((resolve) => {
        reader.onloadend = () => {
          const base64String = (reader.result as string).split(",")[1];
          resolve(base64String);
        };
      });
      reader.readAsDataURL(audioBlob);
      const base64Data = await base64Promise;

      const prompt = `
        You are an expert in African languages and linguistics. 
        I am providing an audio recording in ${language}.
        Please:
        1. Transcribe the audio in its original language.
        2. Translate the transcription into English.
        3. Provide a brief explanation of the meaning, cultural context, or linguistic nuances.
        
        Return the result in JSON format with the following keys:
        - transcription
        - translation
        - explanation
      `;

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: audioBlob.type || "audio/wav",
                  data: base64Data,
                },
              },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              transcription: { type: Type.STRING },
              translation: { type: Type.STRING },
              explanation: { type: Type.STRING },
            },
            required: ["transcription", "translation", "explanation"],
          },
        },
      });

      const processedData = JSON.parse(response.text || "{}");
      setResult(processedData);
    } catch (error) {
      console.error("Error processing audio:", error);
      alert("Failed to process audio with AI. Please try again.");
    } finally {
      setIsProcessing(false);
    }
  };

  const saveEntry = async () => {
    if (!result || !audioBlob || !language) return;

    setIsSaving(true);
    try {
      // 1. Upload audio file
      const formData = new FormData();
      formData.append("audio", audioBlob, "recording.wav");
      
      const uploadResponse = await fetch("/api/upload-audio", {
        method: "POST",
        body: formData,
      });
      const { filePath } = await uploadResponse.json();

      // 2. Save entry to database
      const saveResponse = await fetch("/api/save-entry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language,
          audio_path: filePath,
          transcription: result.transcription,
          translation: result.translation,
          explanation: result.explanation,
        }),
      });

      if (saveResponse.ok) {
        fetchEntries();
        setResult(null);
        setAudioBlob(null);
        setAudioUrl(null);
        setLanguage("");
        alert("Entry saved successfully!");
      }
    } catch (error) {
      console.error("Error saving entry:", error);
      alert("Failed to save entry.");
    } finally {
      setIsSaving(false);
    }
  };

  const startEditing = (entry: Entry) => {
    setEditingId(entry.id);
    setEditForm({
      transcription: entry.transcription,
      translation: entry.translation,
      explanation: entry.explanation
    });
  };

  const cancelEditing = () => {
    setEditingId(null);
  };

  const updateEntry = async (id: number) => {
    setIsUpdating(true);
    try {
      const response = await fetch(`/api/entries/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editForm),
      });

      if (response.ok) {
        fetchEntries(searchQuery);
        setEditingId(null);
      } else {
        alert("Failed to update entry.");
      }
    } catch (error) {
      console.error("Error updating entry:", error);
      alert("An error occurred while updating.");
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <div className="min-h-screen pb-20">
      {/* Hero Section */}
      <header className="pt-12 pb-8 px-6 max-w-4xl mx-auto text-center">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-olive/10 text-olive text-xs font-semibold uppercase tracking-wider mb-4"
        >
          <Languages size={14} />
          Preserving African Heritage
        </motion.div>
        <motion.h1 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="text-5xl md:text-7xl font-bold text-stone-900 mb-6 leading-tight"
        >
          AfriLingua <span className="text-olive italic">AI</span>
        </motion.h1>
        <motion.p 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="text-lg text-stone-600 max-w-2xl mx-auto font-serif italic"
        >
          An intelligent bridge between generations. Transcribe, translate, and preserve the rich oral traditions of the African continent.
        </motion.p>
      </header>

      <main className="max-w-4xl mx-auto px-6 grid gap-8">
        {/* Action Card */}
        <section className="bg-warm-white rounded-[32px] p-8 shadow-sm border border-stone-200/50">
          <div className="grid md:grid-cols-2 gap-8">
            {/* Left: Input */}
            <div className="space-y-6">
              <div>
                <label className="block text-xs font-bold uppercase tracking-widest text-stone-400 mb-2">
                  1. Select Language
                </label>
                <input
                  type="text"
                  placeholder="e.g. Swahili, Yoruba, Zulu..."
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl bg-stone-50 border border-stone-200 focus:outline-none focus:ring-2 focus:ring-olive/20 focus:border-olive transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-widest text-stone-400 mb-2">
                  2. Capture Audio
                </label>
                <div className="flex gap-3">
                  <button
                    onClick={isRecording ? stopRecording : startRecording}
                    className={`flex-1 flex items-center justify-center gap-2 py-4 rounded-2xl font-semibold transition-all ${
                      isRecording 
                        ? "bg-red-500 text-white animate-pulse" 
                        : "bg-olive text-white hover:bg-olive-light"
                    }`}
                  >
                    {isRecording ? <Square size={20} /> : <Mic size={20} />}
                    {isRecording ? `Stop (${formatDuration(recordingDuration)})` : "Start Recording"}
                  </button>
                  <label className="flex items-center justify-center p-4 rounded-2xl bg-stone-100 text-stone-600 hover:bg-stone-200 cursor-pointer transition-all">
                    <Upload size={20} />
                    <input type="file" accept="audio/*" onChange={handleFileUpload} className="hidden" />
                  </label>
                </div>
              </div>

              {audioUrl && (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="p-4 rounded-2xl bg-olive/5 border border-olive/10 flex items-center gap-4"
                >
                  <div className="w-10 h-10 rounded-full bg-olive/20 flex items-center justify-center text-olive">
                    <Play size={18} fill="currentColor" />
                  </div>
                  <div className="flex-1">
                    <p className="text-xs font-bold text-olive uppercase tracking-tight">Audio Ready</p>
                    <audio src={audioUrl} controls className="h-8 w-full mt-1" />
                  </div>
                </motion.div>
              )}

              <button
                onClick={processAudio}
                disabled={isProcessing || !audioBlob || !language}
                className="w-full py-4 rounded-2xl bg-stone-900 text-white font-bold flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-stone-800 transition-all shadow-lg shadow-stone-900/10"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="animate-spin" size={20} />
                    AI is Listening...
                  </>
                ) : (
                  <>
                    <Languages size={20} />
                    Process with AI
                  </>
                )}
              </button>
            </div>

            {/* Right: Results */}
            <div className="bg-stone-50 rounded-3xl p-6 border border-stone-100 min-h-[300px] flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold uppercase tracking-widest text-stone-400">AI Analysis</h3>
                {result && (
                  <button 
                    onClick={saveEntry}
                    disabled={isSaving}
                    className="flex items-center gap-1 text-xs font-bold text-olive hover:text-olive-light transition-colors"
                  >
                    {isSaving ? <Loader2 className="animate-spin" size={14} /> : <Save size={14} />}
                    Save to Archive
                  </button>
                )}
              </div>

              <div className="flex-1">
                <AnimatePresence mode="wait">
                  {result ? (
                    <motion.div
                      key="result"
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -20 }}
                      className="space-y-6"
                    >
                      <div>
                        <p className="text-[10px] font-bold text-stone-400 uppercase mb-1">Transcription ({language})</p>
                        <p className="text-stone-800 font-serif text-lg leading-relaxed">{result.transcription}</p>
                      </div>
                      <div className="h-px bg-stone-200" />
                      <div>
                        <p className="text-[10px] font-bold text-stone-400 uppercase mb-1">English Translation</p>
                        <p className="text-stone-800 font-serif text-lg leading-relaxed">{result.translation}</p>
                      </div>
                      <div className="h-px bg-stone-200" />
                      <div>
                        <p className="text-[10px] font-bold text-stone-400 uppercase mb-1">Cultural Context</p>
                        <div className="relative">
                          <p className="text-stone-600 text-sm leading-relaxed italic">
                            {result.explanation.length > 200 && !isExplanationExpanded 
                              ? `${result.explanation.substring(0, 100)}...` 
                              : result.explanation}
                          </p>
                          {result.explanation.length > 200 && (
                            <button 
                              onClick={() => setIsExplanationExpanded(!isExplanationExpanded)}
                              className="text-[10px] font-bold text-olive hover:underline flex items-center gap-0.5 mt-1"
                            >
                              {isExplanationExpanded ? (
                                <>Read Less <ChevronUp size={10} /></>
                              ) : (
                                <>Read More <ChevronDown size={10} /></>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="placeholder"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="h-full flex flex-col items-center justify-center text-center p-8"
                    >
                      <div className="w-16 h-16 rounded-full bg-stone-200/50 flex items-center justify-center text-stone-300 mb-4">
                        <Info size={32} />
                      </div>
                      <p className="text-stone-400 text-sm italic font-serif">
                        Upload or record audio to see the AI magic happen.
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </section>

        {/* Archive Section */}
        <section className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-stone-900 text-white flex items-center justify-center">
                <History size={20} />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-stone-900">Language Archive</h2>
                <p className="text-xs text-stone-500 font-medium">Preserved recordings and translations</p>
              </div>
            </div>

            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" size={16} />
              <input
                type="text"
                placeholder="Search by language..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  fetchEntries(e.target.value);
                }}
                className="pl-10 pr-4 py-2 rounded-xl bg-warm-white border border-stone-200 focus:outline-none focus:ring-2 focus:ring-olive/20 w-full md:w-64 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-4">
            {entries.length > 0 ? (
              entries.map((entry) => (
                <motion.div
                  layout
                  key={entry.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-warm-white rounded-3xl p-6 border border-stone-200/50 hover:border-olive/30 transition-all group"
                >
                  <div className="flex flex-col md:flex-row gap-6">
                    <div className="md:w-1/4">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="px-2 py-0.5 rounded-md bg-olive/10 text-olive text-[10px] font-bold uppercase">
                          {entry.language}
                        </span>
                        <span className="text-[10px] text-stone-400 font-medium">
                          {new Date(entry.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      <ArchiveAudioPlayer src={entry.audio_path} />
                    </div>
                    
                    <div className="flex-1 grid md:grid-cols-3 gap-6">
                      <div>
                        <p className="text-[9px] font-bold text-stone-400 uppercase mb-1">Transcription</p>
                        {editingId === entry.id ? (
                          <textarea
                            value={editForm.transcription}
                            onChange={(e) => setEditForm({ ...editForm, transcription: e.target.value })}
                            className="w-full p-2 text-sm font-serif border border-stone-200 rounded-lg focus:ring-1 focus:ring-olive focus:outline-none"
                            rows={3}
                          />
                        ) : (
                          <p className="text-stone-800 text-sm font-serif line-clamp-2">{entry.transcription}</p>
                        )}
                      </div>
                      <div>
                        <p className="text-[9px] font-bold text-stone-400 uppercase mb-1">Translation</p>
                        {editingId === entry.id ? (
                          <textarea
                            value={editForm.translation}
                            onChange={(e) => setEditForm({ ...editForm, translation: e.target.value })}
                            className="w-full p-2 text-sm font-serif border border-stone-200 rounded-lg focus:ring-1 focus:ring-olive focus:outline-none"
                            rows={3}
                          />
                        ) : (
                          <p className="text-stone-800 text-sm font-serif line-clamp-2">{entry.translation}</p>
                        )}
                      </div>
                      <div>
                        <p className="text-[9px] font-bold text-stone-400 uppercase mb-1">Explanation</p>
                        {editingId === entry.id ? (
                          <textarea
                            value={editForm.explanation}
                            onChange={(e) => setEditForm({ ...editForm, explanation: e.target.value })}
                            className="w-full p-2 text-[11px] font-serif border border-stone-200 rounded-lg focus:ring-1 focus:ring-olive focus:outline-none"
                            rows={3}
                          />
                        ) : (
                          <p className="text-stone-600 text-[11px] leading-relaxed italic line-clamp-2">{entry.explanation}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      {editingId === entry.id ? (
                        <>
                          <button 
                            onClick={() => updateEntry(entry.id)}
                            disabled={isUpdating}
                            className="p-2 rounded-xl bg-olive text-white hover:bg-olive-light transition-all disabled:opacity-50"
                            title="Save Changes"
                          >
                            {isUpdating ? <Loader2 className="animate-spin" size={18} /> : <Check size={18} />}
                          </button>
                          <button 
                            onClick={cancelEditing}
                            className="p-2 rounded-xl bg-stone-100 text-stone-400 hover:bg-stone-200 transition-all"
                            title="Cancel"
                          >
                            <X size={18} />
                          </button>
                        </>
                      ) : (
                        <button 
                          onClick={() => startEditing(entry)}
                          className="p-2 rounded-xl bg-stone-50 text-stone-400 hover:bg-stone-100 hover:text-stone-600 transition-all"
                          title="Edit Entry"
                        >
                          <Edit2 size={18} />
                        </button>
                      )}
                    </div>
                  </div>
                </motion.div>
              ))
            ) : (
              <div className="text-center py-12 bg-stone-100/50 rounded-[32px] border border-dashed border-stone-200">
                <p className="text-stone-400 italic font-serif">No entries found in the archive.</p>
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="mt-20 py-12 border-t border-stone-200 text-center">
        <p className="text-stone-400 text-xs font-medium uppercase tracking-widest">
          AfriLingua AI &copy; 2026 • Powered by Google Gemini
        </p>
      </footer>
    </div>
  );
}
