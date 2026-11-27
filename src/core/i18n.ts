import type { Lang } from './types';

/**
 * The few sentences the device says by itself (microphone / connection problems). Everything said during a
 * conversation, and the status lines, come from the backend (backend/app/dialog/replies.py) so app and web match.
 */
const SPOKEN: Record<'hi' | 'en', Record<string, string>> = {
  en: {
    unclear: "Sorry, I didn't understand. Could you repeat that?",
    ack: 'Yes?',
    micDenied: 'Microphone permission was denied.',
    noMic: 'No microphone was found.',
    noSupport: 'Voice recognition is not available here.',
    network: 'There is a connection problem.',
    serverDown: 'I cannot reach the DriveSafe server.',
    noticeFallback: 'Switched to the free browser speech engine.',
  },
  hi: {
    unclear: 'माफ़ कीजिए, समझ नहीं आया। फिर से बोलिए।',
    ack: 'जी?',
    micDenied: 'माइक्रोफ़ोन की अनुमति नहीं मिली।',
    noMic: 'माइक्रोफ़ोन नहीं मिला।',
    noSupport: 'यहाँ आवाज़ पहचान उपलब्ध नहीं है।',
    network: 'इंटरनेट की समस्या है।',
    serverDown: 'ड्राइवसेफ़ सर्वर से जुड़ नहीं पा रहा।',
    noticeFallback: 'मुफ़्त ब्राउज़र इंजन पर स्विच किया।',
  },
};

export function t(lang: Lang, key: string): string {
  return SPOKEN[lang === 'en' ? 'en' : 'hi'][key] ?? SPOKEN.en[key] ?? key;
}

/** Screen text (design: Hindi first, English second, same on every screen). */
export const UI = {
  youSaid: 'आपने कहा · You said',
  idle: 'बोलिए… कहाँ जाना है?',
  off: 'DriveSafe बंद है',
  offHint: 'Turn on, then speak · Chrome or Edge · no sign-up',
  listening: 'सुन रहा हूँ · Listening',
  thinking: 'समझ रहा हूँ · Understanding',
  speaking: 'बोल रहा हूँ · Speaking',
  noMicHint: 'No mic? Click a phrase to try it.',
  trySaying: 'ऐसे बोलें · Try saying',
  opens: 'Opens',
  blocked: 'Your browser blocked the new tab. Tap the green button. To open Maps by itself next time: click the blocked pop-up icon in the address bar → Always allow.',
  micReady: 'Mic ready',
  micBlocked: 'Mic blocked',
  micAsk: 'Mic · allow when ON',
  keyNotSet: 'Sarvam AI: key not set · free voice',
  keyOn: 'Sarvam AI voice',
  serverDown: 'Server offline · run docker compose up',
  https: 'The microphone only works on https:// or http://localhost.',
  noSpeech: 'This browser cannot recognise speech. Use Chrome or Edge, or click a phrase.',
};
