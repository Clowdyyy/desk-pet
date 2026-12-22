// The first meeting: he flies in, says hello and asks four short things. Here are the order and the words,
// the same for GNOME, Windows and macOS; meet.js (and app/ui/meet.js) put them on the screen.
import {tr} from './i18n.js';

export const STEPS = ['name', 'look', 'mind', 'voice'];
export const VOICE_COMMAND = './install.sh --voice';

// nobody has used him on this computer yet (versions before 1.0.0 did not write lastVersion)
export function isNew(s) {
    return !s.lastVersion && !s.pos && !s.wakeVariants?.length && !Number.isFinite(s.lastMailUid);
}

// -> {title, text, no, yes, more}: the question, a line below it and the names of the buttons
export function words(step, {name = '', has = false, can = true} = {}) {
    const on = tr('Дальше', 'Next', "Keyingisi"), skip = tr('Пропустить', 'Skip', "O'tkazib yuborish");
    switch (step) {
    case 'hi':
        return {title: tr('Бу! Я твой новый призрак', 'Boo! I am your new ghost', "Bu! Men sening yangi arvohingman"), text: tr('Давай познакомимся? Это четыре коротких вопроса', 'Shall we get to know each other? Four short questions', "Tanishamizmi? To'rtta qisqa savol"),
            no: tr('Потом', 'Later', "Keyinroq"), yes: tr('Давай', 'Let’s go', "Qani, boshladik")};
    case 'name':
        return {title: tr('Как меня будут звать?', 'What will you call me?', "Meni nima deb chaqirasan?"), no: skip, yes: on};
    case 'look':
        return {title: tr('Как мне выглядеть?', 'How should I look?', "Qanday ko'rinishda bo'lay?"), text: tr('Жми, пока не понравится. Всё остальное есть в настройках', 'Press until you like it. Everything else is in the settings', "Yoqmaguncha bosaver. Qolgan hammasi sozlamalarda bor"),
            no: tr('Как был', 'As before', "Avvalgidek"), more: tr('Удиви меня', 'Surprise me', "Meni hayron qoldir"), yes: on};
    case 'mind':
        return has ? {title: tr('Ключ ИИ на месте', 'The AI key is in place', "AI kaliti joyida"), text: tr('Отвечать на вопросы я уже умею', 'I can already answer questions', "Savollarga javob berishni allaqachon bilaman"), yes: on}
            : {title: tr('Научить меня отвечать на вопросы?', 'Teach me to answer questions?', "Savollarga javob berishni o'rgatasanmi?"),
                text: tr('Нужен ключ ИИ. Открой страницу Google Gemini, создай ключ, скопируй его и вернись ко мне', 'I need an AI key. Open the Google Gemini page, create a key, copy it and come back to me', "AI kaliti kerak. Google Gemini sahifasini och, kalit yarat, uni nusxala va menga qaytib kel"),
                no: skip, more: tr('Открыть', 'Open', "Ochish"), yes: tr('Вставить ключ', 'Paste the key', "Kalitni qo'yish")};
    case 'voice':
        return !can ? {title: tr('Меня можно звать голосом', 'You can call me by voice', "Meni ovoz bilan chaqirsa bo'ladi"),
            text: tr(`Для этого запусти в папке, откуда ты меня ставил:\n${VOICE_COMMAND}`, `For that, run this in the folder you installed me from:\n${VOICE_COMMAND}`, `Buning uchun meni o'rnatgan papkangda buni ishga tushir:\n${VOICE_COMMAND}`), yes: on}
            : {title: tr('Звать меня голосом?', 'Call me by voice?', "Meni ovoz bilan chaqirasanmi?"),
                text: tr(`Скажешь «Привет, ${name}», и я прилечу. Имя слушает только этот компьютер`, `Say “Hey, ${name}” and I will come. Only this computer listens for the name`, `«Salom, ${name}» desang, uchib kelaman. Ismni faqat shu kompyuter tinglaydi`),
                no: skip, yes: has ? tr('Научить имени', 'Teach the name', "Ismni o'rgatish") : tr('Включить', 'Switch on', "Yoqish")};
    case 'tips':
        return {title: tr('Вот и познакомились!', 'Now we know each other!', "Mana, tanishib oldik!"),
            text: tr('Щёлкни по мне, чтобы спросить. Правая кнопка открывает меню. А ещё меня можно таскать', 'Click me to ask. The right button opens the menu. And you can carry me around', "Savol berish uchun ustimga bos. O'ng tugma menyuni ochadi. Yana meni sudrab yursang ham bo'ladi"), yes: tr('Понятно', 'Got it', "Tushunarli")};
    default: // put off
        return {title: tr('Хорошо! Захочешь познакомиться, нажми на меня правой кнопкой', 'All right! To meet me later, right-click me', "Mayli! Tanishmoqchi bo'lsang, ustimga o'ng tugma bilan bos")};
    }
}

export const MENU = () => tr('Познакомиться заново', 'Meet me again', "Qaytadan tanishish");
