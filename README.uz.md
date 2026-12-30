<p align="center"><img src="docs/hero.png" alt="Har xil rang, shakl va bosh kiyimdagi piksel arvohlar" width="100%"></p>

<h1 align="center"><img src="data/icon.svg" width="96" alt=""><br> Arvohcha</h1>

<p align="center">Windows, macOS yoki Linux ish stolingda yashaydigan, senga hamroh bo'ladigan va aytganingni qiladigan kichkina nurli arvoh.<br>
<a href="https://clowdy.is-a.dev/desk-pet/uz/">Sayt</a> · <a href="README.md">In English</a> · <a href="README.ru.md">По-русски</a></p>

<p align="center"><img src="docs/demo.en.gif" alt="Arvoh salomlashadi, ish stoli bo'ylab uchadi, sehrgar qalpog'ini kiyadi va mushukka aylanadi" width="800"></p>

## O'z versiyangni tanla

| | Qayerda ishlaydi | Qanday olish mumkin |
|---|---|---|
| **Windows** | Windows 10 va 11, 64 bit | [o'rnatuvchini yuklab ol](https://github.com/Clowdyyy/desk-pet/releases/latest) · [batafsil](docs/windows.uz.md) |
| **macOS** | macOS 11 va yangisi, Apple va Intel | [.dmg ni yuklab ol](https://github.com/Clowdyyy/desk-pet/releases/latest) · [batafsil](docs/macos.uz.md) |
| **Linux** | GNOME Shell 48 dan 51 gacha, Wayland | `./install.sh` · [batafsil](docs/linux.uz.md) |

Arvoh, uning ko'rinishi va oddiy buyruqlar hamma joyda bir xil. Kompyuterda nima qila olishi farq qiladi:

| | Linux | Windows | macOS |
|---|---|---|---|
| Uchish, kiyimlar, olovchalar, eslatmalar | ha | ha | ha |
| AI ga yozib berilgan savollar | ha | ha | ha |
| Dasturlar, papkalar va saytlarni ochadi; musiqa, ovoz, qulflash | ha | ha | ha |
| Hisob-kitob, birliklar, sanalar, taymerlar, budilniklar, qaydlar, parollar, kompyuter holati | ha | ha | ha |
| Oynalar: yig'ish, qaytarish, almashtirish, yopish | ha | ha | dasturlarni yashiradi, qaytaradi va yopadi |
| Qorong'i mavzu, skrinshotlar, qayta ishga tushirish va o'chirish | ha | ha | skrinshotsiz |
| Wi-Fi, Bluetooth, tungi yorug'lik, bezovta qilmaslik | ha | sozlamalarni ochadi | sozlamalarni ochadi |
| O'zini o'zi yangilaydi | ha, tizimdan chiqmasdan | ha | ha |
| Ovoz va chaqirganda kelish | ha | ha | ha |
| Ekranni ko'radi, fayllarni topadi, buyruqlarni bajaradi, pochtani o'qiydi | ha | hozircha yo'q | hozircha yo'q |

## U nimalar qiladi

- **O'zini tanishtiradi.** Birinchi ishga tushganda uchib keladi, salom beradi va sozlashga yordam beradi: ism, ko'rinish, AI uchun kalit, ovoz. Istalgan savolni o'tkazib yuborish mumkin.
- **Ish stolida yashaydi.** Havoda suzadi, ko'z qisadi, sichqoncha ko'rsatkichiga qaraydi, u yoqdan bu yoqqa uchadi, sen ketganda uxlab qoladi, musiqa chalinsa quloqchin taqib oladi. Hamma monitorlaringga mehmonga borishi mumkin. Uni istalgan joyga sudrab qo'y, sila, turtib qo'y.
- **Oddiy ishlarni darhol qiladi.** "Balandroq", "yuklanmalarni och", "pauza", "20 daqiqadan keyin choy ichishni eslat": internetsiz, kalitsiz, kutmasdan. Bitta so'rovda bir nechta ish ham bo'ladi: "hamma oynalarni yig' va musiqa qo'y".
- **O'zi hisoblaydi.** Hisob-kitob, foizlar, ildizlar, darajalar, sinus va logarifmlar, birliklar va sanalar: "√144", "sin 30°", "250 ning 18 foizi". AI dan so'ralmaydi, shuning uchun hech narsa turmaydi.
- **Savollarga javob beradi** bepul Gemini kaliti bilan yoki Claude, OpenAI, OpenRouter, Groq yoki Ollama orqali. Dasturlar va saytlarni ochadi, musiqa qo'yadi; Linux'da ekraningga qarashi va fayllarni topishi ham mumkin.
- **Dasturlarda ish bajaradi** (Linux): "Telegramda Azizga uchrashuv bekor qilindi deb yoz", u chatni o'zi topadi, yozadi va yuboradi. Faqat qayerni bosishni ko'rsatishi yoki avval rejasini ko'rsatishi ham mumkin. Yuborish va o'chirishdan oldin so'raydi, Esc ni ikki marta bossang to'xtaydi. [Qanday ishlaydi](docs/linux.uz.md#avtopilot).
- **Chaqirsang keladi.** "Salom, Boo" de (yoki unga qanday ism bersang). Ism kompyuteringning o'zida, internetsiz taniladi.
- **Senga g'amxo'rlik qiladi.** Tanaffus, suv, tushlik, ko'zlarga dam, uxlash vaqti. Har bir eslatmani o'chirib qo'yish mumkin.
- **Yengil.** Linux'da havoda suzish bitta protsessor yadrosining taxminan 3% ini oladi. [Aniq raqamlar](docs/linux.uz.md#yuklama).
- **Ikkita olovcha ko'rsatadi.** Olovcha qancha katta bo'lsa, shuncha ko'p qolgan.

| So'ra | Javob ol |
|---|---|
| <img src="docs/ask.en.png" alt="Arvoh ustidagi yozish maydoni"> | <img src="docs/answer.en.png" alt="Pufakchadagi javob"> |
| **Biror narsani o'zgartirishdan oldin so'raydi** | **Tafsilotlar uchun olovchaga ko'rsatkichni olib bor** |
| <img src="docs/confirm.en.png" alt="Buyruq va Bekor qilish hamda Bajarish tugmalari bor kartochka"> | <img src="docs/flames.en.png" alt="Pufakchadagi Claude limitlari"> |

## Olovchalar kompyuteringga moslashadi

| Senda bor | Olovchalar ko'rsatadi |
|---|---|
| Claude Code va Codex | ikkala limitdan qancha qolgani |
| ulardan faqat bittasi | o'shanisini |
| hech qaysi, noutbukda | batareya va bo'sh xotira |
| hech qaysi, oddiy kompyuterda | protsessor va bo'sh xotira |

Har bir olovchani o'zing ham tanlashing mumkin (Claude, Codex, batareya, protsessor, xotira, disk) yoki o'chirib qo'yishing mumkin.

## Uni o'zingniki qil

Boshida u klassik arvoh. Keyin tanlash mumkin: 5 shakl, 10 tana rangi, 10 nur, 6 xil ko'z, 17 bosh kiyim, yuz va bo'yin uchun narsalar, 4 o'lcham, fe'l-atvori, qanchalik ko'p gapirishi, uchganda uchqunlar. Yoki **Meni hayron qoldir** tugmasini bos.

<p align="center"><img src="docs/looks.png" alt="Barcha shakllar, ranglar, bosh kiyimlar va kayfiyatlar" width="800"></p>
<p align="center"><img src="docs/settings.en.png" alt="Jonli ko'rinishli sozlamalar oynasi" width="440"> <img src="docs/menu.en.png" alt="O'ng tugma menyusi" width="360"></p>

## AI ulash

Oddiy buyruqlarni u o'zi bajaradi. Savollar uchun sozlamalarda, Yordamchi sahifasida AI tanla:

| AI | Kalit | Ovozingni eshitadi | Ekranni ko'radi (Linux) |
|---|---|---|---|
| **Gemini** (boshida shu tanlangan) | [bepul](https://aistudio.google.com/apikey) | ha | ha |
| **Claude** | [pullik](https://platform.claude.com/settings/keys) | kompyuter orqali* | ha |
| **OpenAI** | [pullik](https://platform.openai.com/api-keys) | ha | ha |
| **OpenRouter** | [bepul modellari bor](https://openrouter.ai/settings/keys) | kompyuter orqali* | modelga bog'liq |
| **Groq** | [bepul so'rovlari bor](https://console.groq.com/keys) | ha | ha |
| **Ollama** | kerak emas, hammasi kompyuteringda qoladi | kompyuter orqali* | modelga bog'liq |
| **Boshqa server**, OpenAI kabi API bilan | agar so'rasa | kompyuter orqali* | modelga bog'liq |

\* Nutqni kompyuteringning o'zi taniydi. Linux'da buning uchun `./install.sh --voice` kerak. Windows va macOS'da yozuvni faqat Gemini oladi, qolganlari uchun nutqni kompyuter taniydi. Windows va macOS'da o'zbekcha nutqni faqat Gemini tushunadi.

<p align="center"><img src="docs/assistant.en.png" alt="Yordamchi sahifasi: qaysi AI javob beradi, uning kaliti va modeli" width="440"></p>

Kalitni nusxala, arvohni sichqonchaning o'ng tugmasi bilan bos va **AI kalitini buferdan qo'yish** ni tanla: kimning kaliti ekanini u odatda o'zi biladi. Yoki uni sozlamalarga qo'y. O'z modelingni ham yozishing mumkin. ChatGPT yoki Claude obunasi kalit emas. Musiqani nomi bo'yicha faqat Gemini topadi; qolganlarida Spotify qidiruvi ochiladi.

Nima tekshirilgan: Gemini va Ollama haqiqatda, qolganlari ularning hujjatlariga amal qiladigan test serverida va haqiqiy serverlarda kalit tekshiruvigacha. Biror narsa noto'g'ri bo'lsa, iltimos, Issues bo'limida yoz.

## Unga nima deyish mumkin

| | |
|---|---|
| "ovozni 30 ga qo'y", "ovozni o'chir", "keyingi qo'shiq" | "YouTubeni och", "yuklanmalarni och" |
| "10 daqiqadan keyin onamga qo'ng'iroq qilishni eslat" | "wifini o'chir", "ekranni qulfla" |
| "toj kiy", "mushukka aylan" | "soat necha?", "batareya qancha?" |
| "3000 ning 15 foizi", "2 ning 10-darajasi" | "10 daqiqaga taymer qo'y", "yozib qo'y: sut olish" |
| "hamma oynalarni yig'", "Firefoxga o't" | "qorong'i mavzu", "kompyuter qalay?" |
| "ekrandagi bu xato nimani anglatadi?" | "taqdimotimni top" |

U ingliz, rus va o'zbek tillarida gapiradi (sozlamalarda tanla) va uchalasini ham tushunadi, hatto bitta gapda aralash bo'lsa ham.

Yozish uchun uni bos. Linux'da uni bosib turib gapirsang ham bo'ladi.

## Maxfiylik

- Ismini eshitish uchun mikrofon **faqat kompyuteringda** ishlanadi. Ismini eshitmaguncha hech narsa yozilmaydi. Ovozni o'zing yoqmaguningcha u o'chiq.
- U so'rovni o'zi bajara olmasa, sen tanlagan AI ga (boshida Google Gemini) quyidagilar boradi: savoling (matn yoki yozuv), oxirgi bir nechta xabar va javob uchun bir nechta ma'lumot: vaqt, batareya, diskdagi joy, eslatmalar, Claude va Codex limitlari, nechta vazifa va o'qilmagan xabaring borligi. Skrinshot yoki bufer faqat so'rovga kerak bo'lsagina boradi. Agar u senga yordam berish uchun buyruq bajarsa, fayl o'qisa yoki oynalar ro'yxatini olsa, natija ham o'sha yerga boradi. Bepul kalitlar uchun Google shartlari amal qiladi, shuning uchun sirlarni yuborma.
- Kalit faqat kompyuteringda saqlanadi: Linux'da `~/.config/desk-pet/<AI>.key` da, Windows va macOS'da ilovaning sozlamalar papkasida. U faqat o'zi tegishli bo'lgan AI ga yuboriladi.
- Avtopilot (sen yoqmaguningcha o'chiq) har bir qadamda oynadagi tugma va maydonlarning nomlarini ichidagi matn bilan yuboradi, oyna rasmini esa faqat dastur o'z tugmalarini nomlamasa. Parol maydonlari hech qachon ketmaydi. [Batafsil](docs/linux.uz.md#avtopilot).
- Ollama bilan savollaring kompyuterdan chiqmaydi.
- Biror narsani o'zgartirishi mumkin bo'lgan buyruqlar sening **Bajarish** tugmangni kutadi. Kalit yoki parolga o'xshagan fayllarni u o'zicha ochmaydi; ularga tegadigan buyruq har doim avval so'raydi.
- Claude va Codex limitlari bu dasturlar o'zi saqlaydigan fayllardan o'qiladi. Claude limitlari Anthropic dan sening o'z loginging bilan, limitlaringni sarflamasdan so'raladi.
- Pochta faqat o'qiladi. Faqat jo'natuvchilarning ismlari va o'qilmagan xabarlar soni saqlanadi, kompyuteringda.
- U GitHub'da yangi versiyalarni qidiradi va ularni faqat sen rozi bo'lganingdan keyin, faqat imzosi to'g'ri bo'lsa o'rnatadi. Buni o'chirib qo'yish mumkin.
- Hech qanday analitika yo'q, mening serverim ham yo'q.

## Dasturchilar uchun

| Papka | U yerda nima bor |
|---|---|
| [`extension/`](extension) | Linux versiyasi: JavaScript'dagi GNOME kengaytmasi va Python'dagi yordamchilar |
| [`app/`](app) | Windows va macOS versiyasi: [Tauri](https://tauri.app), JavaScript'dagi oyna va Rust'dagi dastur |
| `extension/desk-pet@clowdy/sprites.js`, `options.js`, `quick.js`, `logic.js`, `asklogic.js`, `i18n.js` | hammasi uchun umumiy: rasmlar, ko'rinishlar, oddiy buyruqlar. `app/` ularni yig'ilayotganda oladi, shuning uchun yangi bosh kiyim hamma joyda paydo bo'ladi |

Linux:

```bash
./install.sh --link                        # shu papkaning o'zidan ishlatish
gjs -m tests/run.js                        # mantiq va ko'rinishlar
python3 -m unittest discover -s tests      # yordamchilar, o'rnatuvchi, maxfiylik tekshiruvi
tests/shell/run-headless.sh tests/shell/wtest-look.js /tmp/pet   # ekransiz haqiqiy GNOME Shell
tools/pictures.sh /tmp/pet-pictures        # yuqoridagi rasmlar
```

Windows va macOS (Node.js va [Rust](https://tauri.app/start/prerequisites/) kerak):

```bash
cd app && npm ci
npm test                                   # AI bilan gaplashish va umumiy fayllar
npx tauri dev                              # shu papkaning o'zidan ishlatish
```

Har bir push haqiqiy Windows va haqiqiy macOS'da sinab ko'riladi: robot eski versiyani o'rnatadi, bosadi, yozadi, arvohni sudraydi va unga o'zini yangilashga ruxsat beradi. Reliz qilish uchun: `tools/release.sh`.

Arvoh kod bilan chizilgan (`sprites.js`), rasm fayllari yo'q. Bosh kiyim qo'shish uchun u yerga bir necha qator piksel va `options.js` ga nom qo'sh.

## Minnatdorchilik

Ovoz: [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (Apache 2.0), rus modeli [Alpha Cephei](https://huggingface.co/alphacep/vosk-model-small-streaming-ru) dan (Apache 2.0), ingliz modeli [Kroko](https://huggingface.co/Banafo/Kroko-ASR) dan (CC BY-SA), o'zbek modeli va [Vosk](https://github.com/alphacep/vosk-api) [Alpha Cephei](https://alphacephei.com/vosk/models) dan (Apache 2.0). Modellar ovozni yoqqaningda yuklab olinadi va bu repozitoriyga kirmaydi.

Kod [MIT litsenziyasi](LICENSE) ostida. Bu havaskorlik loyihasi, Google, Anthropic, OpenAI, GNOME, Microsoft yoki Apple bilan bog'liq emas.
