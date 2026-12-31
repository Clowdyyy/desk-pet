<p><a href="../README.uz.md">← Arvohcha</a></p>

# Arvohcha Linux uchun (GNOME)

## O'rnatish

Senga Wayland'da **GNOME Shell 48, 49, 50 yoki 51** kerak (Ubuntu 26.04 va GNOME 50 da yaratilgan; qolgan versiyalar Fedora'da ekransiz GNOME Shell'da sinab ko'riladi).

```bash
git clone https://github.com/Clowdyyy/desk-pet.git
cd desk-pet
./install.sh
```

Tizimdan chiqib, qaytadan kir: u uchib keladi, salom beradi va hammasini sozlashga yordam beradi (ism, ko'rinish, AI uchun kalit, ovoz). Har bir savolni o'tkazib yuborsa bo'ladi, menyusidagi **Qaytadan tanishish** ularni qaytaradi. Menyuni ochish uchun ustiga o'ng tugma bilan bos. Sozlamalar alohida ilovada, **Arvohcha**, u ilovalar ro'yxatingda bor.

Qo'shimchalar, hozir yoki keyin qo'shsang bo'ladi:

| Buyruq | Nima qo'shadi |
|---|---|
| `./install.sh --voice` | uni ismi bilan chaqirish, sozlamalaridagi tilda (ingliz, rus yoki o'zbek), taxminan 100 MB; o'zbek tili uchun `--voice=uz` |
| `./install.sh --mail` | o'qilmagan Gmail xatlari haqida xabar, GNOME sozlamalaridagi Google hisobi orqali |

Yangi versiya chiqsa, u o'zi uchib kelib so'raydi. **Yangilash** tugmasini bos: u yuklanish chizig'ini ko'rsatadi va bir necha soniyada yangi bo'lib qaytadi, tizimdan chiqish shart emas. Agar uni `--link` bilan o'rnatgan bo'lsang, o'rniga `git pull` ishlat. O'chirib tashlash: `./uninstall.sh`.

## Agar u ismini eshitmasa

Ustiga o'ng tugma bilan bos, **Menga ismimni o'rgat**ni tanla va to'rt marta «Salom, Boo» deb ayt. U bu sening ovozingda qanday eshitilishini eslab qoladi. Yonida baland musiqa yoki televizor bo'lsa, baribir qiyinroq bo'ladi.

## Yuklama

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="load.en.dark.svg">
  <img src="load.en.light.svg" width="760" alt="Protsessor: bitta yadroning 0,6 dan 3,4% gacha. Xotira: 5 MB, ovoz bilan yana 120 MB">
</picture>

| Nima ishlayapti | Protsessor, bitta yadroning foizi | Xotira |
|---|---|---|
| Arvoh turibdi, havoda suzmayapti | 0,7% | taxminan 5 MB |
| Ravon suzadi, sekundiga 30 kadr | 2,7–3,3% | o'sha 5 MB |
| Tejamkor suzadi (batareyada o'zi yoqadi) | 0,6% | o'sha 5 MB |
| Ismini kutadi (ovoz, ixtiyoriy) | 2,6–3,4% | 120 MB |

Gemini'ning odatiy ishdagi javobi: yozilgan qisqa savolga 1–3 soniya, ovoz bilan 3–6 soniya. Shu noutbukda, videokartasiz, `qwen3:4b-instruct` bilan Ollama: birinchi savolga 90 soniya, keyingilariga 12–36 soniya. Oddiy buyruqlar («balandroq», «YouTube'ni och») AI'siz, darhol bajariladi.

**Nimada sinalgan:** noutbuk, Intel Core i5-1335U (10 yadro, 12 oqim), Intel Iris Xe grafikasi, 16 GB xotira, Ubuntu 26.04.1, Linux 7.0, GNOME Shell 50.1, Wayland, Python 3.14. Boshqa kompyuterlarda hali o'lchanmagan.

**Qanday o'lchangan:** havoda suzish va xotira alohida GNOME Shell'da, 1920×1080 ekran, 60 Hz, har bir rejimga 7 soniya, arvohsiz xuddi shu GNOME bilan solishtirib (uning o'zi 0–0,3% oladi). Ovoz oddiy ish stolida. Bir nechta monitor bo'lsa, havoda suzish qimmatroq tushishi mumkin. Takrorlash uchun: `tests/shell/run-headless.sh tests/shell/wtest-load.js /tmp/load`.

## Avtopilot

U dasturda sen uchun ish bajara oladi: "Telegramda Azizga uchrashuv bekor qilindi deb yoz". Oynaga qaraydi, kerakli joyga uchib boradi, bosadi va yozadi, istalgan tilda, kirill va o'zbek harflarida ham. "Pastga tushir", "keyingi vkladka", "orqaga" yoki "Telegramni och" kabi oddiy ishlarni AI siz, darhol qiladi.

**Qanday yoqiladi:** unga o'ng tugma bilan bos, **Sozlamalar**, **Yordamchi**, **Avtopilot**. Birinchi marta u dasturlar uchun maxsus imkoniyatlarni yoqishni so'raydi: shunda u ularning tugma va maydonlarini nomi bilan o'qiy oladi, ekran o'quvchisi yoqilmaydi. Rad etsang, ekran rasmlariga qarab ishlaydi, bu sekinroq. Hozir ochiq dasturlar buni qayta ishga tushgandan keyin, Telegram va boshqa Qt dasturlari esa tizimga qayta kirgandan keyin ko'radi. Uni o'chirib tashlaganingda, o'zi yoqqan narsani qaytadan o'chiradi.

**Yordamning uch usuli** (o'sha joyda yoki so'rovdagi so'zlar bilan tanlanadi):

- **O'zi qiladi:** bosadi va yozadi.
- **Qayerni bosishni ko'rsatadi:** joyni ramka bilan o'rab, nimani bosishni aytadi, lekin o'zi hech narsani bosmaydi. "Qayerni bosishni ko'rsat…" yoki "qanday qilishni ko'rsat…" deb so'ra.
- **Avval rejani ko'rsatadi:** qadamlarni sanab, "ha" deyishingni kutadi. "Nima qilarding…" deb so'ra.

**Avval so'raydi:**

- Xabar yuborishdan yoki oyna, vkladka yoki dasturni yopishdan oldin nima qilmoqchi ekanini ko'rsatadi va 5 soniya sanaydi. **Bekor qilish** to'xtatadi, **Hozir** darhol bajaradi. Sichqonchani qimirlatsang, sanash tugmangni kutadi.
- Biror narsani o'chirish, parol kiritish yoki to'lovdan oldin **Ha** ni kutadi. Jim tursang, demak yo'q.
- Parol maydonida nima yozilganini hech qachon o'qimaydi.

**Darhol to'xtatish:** bir soniya ichida Esc ni ikki marta bos, sichqoncha bilan bos yoki istalgan tugmani bos, yoki "to'xtat" de (ovoz yoqilgan bo'lsa). Sichqonchani shunchaki qimirlatish uni to'xtatmaydi.

**AI ga nima ketadi:** har bir qadamda so'roving, dastur nomi, oyna sarlavhasi, uning 150 tagacha tugma va maydonlarining nomlari, turlari va joylari, ichidagi matn bilan, va bajarilgan qadamlar. Oyna rasmi faqat dastur o'z tugmalarini nomlamasa ketadi. Parol maydonlari hech qachon ketmaydi.

**Tezlik** (pastdagi noutbukda, test GNOME Shell'da): oynaga qarash 15–80 ms, bosish AI qatoridan 43 ms keyin, Gemini Flash-Lite'ning birinchi qatori taxminan 1 soniyada.

## Faqat shu versiyada bor

Avtopilot, ovoz va chaqirganda kelish, ekranga qarash, fayllarni topish va o'qish, terminaldagi buyruqlar (har biri sening «Bajarish» tugmangni kutadi), pochta, musiqa chalinganda quloqchin. U [`extension/`](../extension) papkasida yashaydi.
