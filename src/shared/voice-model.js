// Scorpion Voice: which model it talks with by itself. LFM3 1.7B wherever it answers well (scripts/voice-check.mjs: all twelve spoken tasks right,
// about 1.1 seconds each on a 4 GB graphics card that other apps were using too; it needs 1.1 GB, so it stays on the card where the 4B falls back
// to the processor). Qwen3.5 4B for the other languages: LFM3 does not know Haitian Creole, and may answer Arabic and Japanese in English.
export const LFM3_LANGUAGES = new Set(['en', 'fr', 'es', 'de', 'it', 'pt', 'zh', 'ko', 'hi', 'ru', 'vi', 'th', 'id', 'pl']);

// What a new copy downloads. The 4B is slow on a processor alone, so there only Haitian Creole gets it.
export function voiceTalkModelId(hw, language) {
  if (!language || LFM3_LANGUAGES.has(language)) return 'lfm3-1.7b';
  return ['metal', 'vulkan', 'cuda'].includes(hw?.gpu) || language === 'ht' ? 'qwen3.5-4b' : 'lfm3-1.7b';
}
