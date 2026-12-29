// إرسال سور القرآن صوتاً في الخاص من mp3quran.net
const SUWAR = require('./suwar.json');
const BASE = 'https://cdn.mp3quran.net/audio';
const RECITERS = [
    ['مشاري العفاسي', 'mishary-alafasy/r1'],
    ['عبدالرحمن السديس', 'abdulrahman-sudais/r1'],
    ['ماهر المعيقلي', 'maher-muaiqly/r1'],
    ['سعد الغامدي', 'saad-ghamdi/r1'],
    ['سعود الشريم', 'saud-shuraim/r1'],
    ['محمد صديق المنشاوي', 'muhammad-minshawi/r1'],
    ['محمود خليل الحصري', 'mahmoud-husary/r1'],
    ['عبدالباسط عبدالصمد (ورش)', 'abdulbasit-abdulsamad/r2'],
    ['عمر القزابري (ورش)', 'omar-kazabri/r1']
];
const CHOICE_TTL = 15 * 60 * 1000;
const MAX_AUDIO_BYTES = 16 * 1024 * 1024; // الأكبر يُرسل كملف

const normalize = (text) => text
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/[.,!?؟،🥺🤍❤️]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const NAMES = SUWAR.map(normalize);
// طلب صريح فقط: «سورة الكهف»، «ابعثيلي سورة يس من فضلك»
const REQUEST = /^(?:(?:ريحانه|من فضلك|عافاك|ممكن|نحب|حابه|اريد|ابغي|ابعثي|ابعثيلي|ارسلي|ارسليلي|هاتي|عطيني|اعطيني|نسمع|لي) )*سوره (.+?)(?: (?:من فضلك|عافاك|يعيشك|بصوت .*))*$/;

function findSurah(text) {
    const match = normalize(text).match(REQUEST);
    return match ? NAMES.indexOf(match[1]) : -1;
}

const reciterList = (surah) =>
    `📖 *سورة ${SUWAR[surah]}*\n\nاختاري القارئ، ابعثي الرقم برك:\n\n` +
    RECITERS.map(([name], i) => `${i + 1}. ${name}`).join('\n');

async function sendSurah(sock, chatId, surah, reciter) {
    const [name, path] = RECITERS[reciter];
    const url = `${BASE}/${path}/${String(surah + 1).padStart(3, '0')}.mp3`;
    try {
        const head = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(20000) });
        if (!head.ok) throw new Error(`HTTP ${head.status}`);
        const big = Number(head.headers.get('content-length')) > MAX_AUDIO_BYTES;
        await sock.sendMessage(chatId, { text: '⏳ راني نجيب فيها، استني شوية' });
        await sock.sendMessage(chatId, big
            ? { document: { url }, mimetype: 'audio/mpeg', fileName: `سورة ${SUWAR[surah]} - ${name}.mp3` }
            : { audio: { url }, mimetype: 'audio/mpeg' });
    } catch (err) {
        console.error('❌ تعذر إرسال السورة:', url, err.message);
        await sock.sendMessage(chatId, { text: 'سمحيلي، ما قدرتش نجيب السورة ضرك. عاودي من بعد 🤍' }).catch(() => {});
    }
}

const pending = new Map(); // المحادثة -> السورة المطلوبة

// ترجع true إذا كانت الرسالة تخص القرآن وتمت معالجتها
async function handleQuran(sock, chatId, text) {
    const surah = findSurah(text);
    if (surah >= 0) {
        pending.set(chatId, { surah, at: Date.now() });
        await sock.sendMessage(chatId, { text: reciterList(surah) });
        return true;
    }

    const request = pending.get(chatId);
    const number = normalize(text);
    if (!request || Date.now() - request.at > CHOICE_TTL || !/^\d{1,2}$/.test(number) || !RECITERS[number - 1]) {
        return false;
    }
    pending.delete(chatId);
    sendSurah(sock, chatId, request.surah, number - 1); // بدون انتظار حتى لا تتوقف بقية الردود
    return true;
}

module.exports = { handleQuran, findSurah, RECITERS, BASE };
