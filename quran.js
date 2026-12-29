// إرسال سور القرآن صوتاً في الخاص من mp3quran.net
const SUWAR = require('./suwar.json');
// لقطة من قائمة قراء mp3quran.net (الأرقام ثابتة)
const RECITERS = require('./reciters.json');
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

// «القراء» أو «القرآن» تفتح القائمة بدون سورة محددة
const MENU = /^(?:(?:ريحانه|من فضلك|ممكن|نحب|حابه|اريد|ابعثيلي|عطيني) )*(?:القراء|قائمه القراء|القران|القران الكريم|سوره)$/;

const reciterList = () =>
    `📖 *القراء*\n\nاختاري القارئ، ابعثي الرقم برك:\n\n` +
    RECITERS.map((r, i) => `${i + 1}. ${r.name}`).join('\n');

const ASK_SURAH = 'شنو هي السورة اللي تريدين أختي الكريمة؟ 🤍';

async function sendSurah(sock, chatId, surah, reciter) {
    const { name, server } = RECITERS[reciter];
    const url = `${server}${String(surah + 1).padStart(3, '0')}.mp3`;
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

const pending = new Map(); // المحادثة -> { surah?, reciter?, at }

// اسم السورة وحده يكفي بعد ما تسألها ريحانة
function surahName(text) {
    const direct = findSurah(text);
    return direct >= 0 ? direct : NAMES.indexOf(normalize(text));
}

// ترجع true إذا كانت الرسالة تخص القرآن وتمت معالجتها
async function handleQuran(sock, chatId, text) {
    const saved = pending.get(chatId);
    const request = saved && Date.now() - saved.at < CHOICE_TTL ? saved : null;
    const plain = normalize(text);
    const say = (message) => sock.sendMessage(chatId, { text: message });

    let reciter = request?.reciter;
    let surah = reciter === undefined ? findSurah(text) : surahName(text);

    if (request && /^\d{1,3}$/.test(plain) && RECITERS[plain - 1]) {
        reciter = plain - 1;
        surah = request.surah ?? -1;
    } else if (surah < 0) {
        if (!MENU.test(plain)) return false;
        pending.set(chatId, { at: Date.now() });
        await say(reciterList());
        return true;
    }

    if (reciter === undefined) {
        pending.set(chatId, { surah, at: Date.now() });
        await say(reciterList());
    } else if (surah < 0) {
        pending.set(chatId, { reciter, at: Date.now() });
        await say(`اخترتي: ${RECITERS[reciter].name}\n\n${ASK_SURAH}`);
    } else if (!RECITERS[reciter].surahs.includes(surah + 1)) {
        pending.set(chatId, { surah, at: Date.now() });
        await say(`سمحيلي، سورة ${SUWAR[surah]} ماكانش عند هذا القارئ. اختاري رقم قارئ آخر 🤍`);
    } else {
        pending.delete(chatId);
        sendSurah(sock, chatId, surah, reciter); // بدون انتظار حتى لا تتوقف بقية الردود
    }
    return true;
}

module.exports = { handleQuran, findSurah, RECITERS };
