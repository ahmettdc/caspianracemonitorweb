/* ============================================================
   STRATEJİ MOTORU — saf hesap mantığı (React/Firebase bağımsız)
   Le Mans Ultimate endurance stint/yakıt/hava planlaması.
   App.jsx buradan içe aktarır; birim testleri (engine.test.js)
   doğrudan bu modülü test eder.
   ============================================================ */

/* ---------- zaman & tur ayrıştırma / biçimleme ---------- */
export const parseHMS = (s) => {
  if (!s) return 0;
  const p = String(s).trim().split(":").map((x) => parseFloat(x.replace(",", ".")) || 0);
  if (p.length === 3) return p[0] * 3600 + p[1] * 60 + p[2];
  if (p.length === 2) return p[0] * 60 + p[1];
  return p[0] || 0;
};
/* Yarışın "Geçmiş Yarışlar"a düşeceği an (ms). Lobi partition'u bunu kullanır.
   ESKİDEN sabit 6h başlangıçtan ölçülüyordu (yarış SÜRESİ yok sayılıyordu) → 4 saatlik
   yarış bittikten ~2h sonra hâlâ "Sonraki Yarış"ta kalıyor, 24h yarış ise başlangıçtan
   6h sonra (hâlâ sürerken) yanlışlıkla Geçmiş'e düşüyordu. Artık gerçek bitişe (başlangıç +
   yarış süresi) küçük bir tampon eklenir; raceTime yoksa eski 6h davranışına düşer. */
export const RACE_PAST_BUFFER_MS = 30 * 60e3;   // planlı bitişten sonra 30 dk pay
export function raceEndsBy(r) {
  const start = r?.startsAt || 0;
  const durMs = parseHMS(r?.raceTime || "") * 1000;
  return durMs > 0 ? start + durMs + RACE_PAST_BUFFER_MS : start + 6 * 3600e3;
}
export const isRacePast = (r, now) => raceEndsBy(r) < now;

export const parseLap = (s) => {
  // "3:59.50", "3:59,50" veya Avrupa nokta yazımı "3.59.50" → saniye
  if (!s) return 0;
  const t = String(s).trim().replaceAll(",", ".");
  const p = t.split(":");
  if (p.length === 2) return (parseFloat(p[0]) || 0) * 60 + (parseFloat(p[1]) || 0);
  /* "2.21.0" (dakika.saniye.salise — MoTeC/Avrupa yazımı) ':' içermediğinden
     parseFloat'a düşüp 2.21 SANİYE sanılıyordu → 21 turluk stint 46 sn çıkıp
     plan daha 1. stint bitmeden 2.'ye atlıyordu. İki noktalı biçimi dakika
     olarak tanı (orta grup 00-59 → tur süresi; değilse eski davranış). */
  const m = t.match(/^(\d+)\.([0-5]\d)\.(\d+)$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]) + Number(`0.${m[3]}`);
  return parseFloat(t) || 0;
};
export const fmtHMS = (sec) => {
  const neg = sec < 0;
  let s = Math.abs(Math.round(sec));
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60); s -= m * 60;
  return `${neg ? "-" : ""}${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};
export const msToLocalInput = (ms) => {
  // epoch → izleyicinin yerel saatinde datetime-local metni (YYYY-MM-DDTHH:MM)
  if (!ms || isNaN(ms)) return "";
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
export const fmtLap = (sec) => {
  /* Tek noktada yuvarla (santisaniye) → saniye 60'a taşarsa dakikaya geçer
     ("1:60.00" hatası yok); işaret ayrı ele alınır (negatif delta doğru gösterilir). */
  const neg = sec < 0;
  const cs = Math.round(Math.abs(sec) * 100);   // toplam santisaniye
  const m = Math.floor(cs / 6000);
  const s = (cs - m * 6000) / 100;               // 0..59.99 — taşma olmaz
  return `${neg ? "-" : ""}${m}:${s.toFixed(2).padStart(5, "0")}`;
};

/* Kısa süre biçimi (işaretsiz): "12.3" (<60 sn) veya "1:02.3".
   fmtLap ile aynı teknik: TEK noktada yuvarla (desisaniye) → saniye 60'a taşarsa
   dakikaya geçer ("1:60.0" hatası yok). Geçersiz/sıfır/negatif → "—".
   TEK KAYNAK: canlı timing gap/aralık ve strateji rozetleri bunu kullanır — yerel
   kopyalar aynı taşma hatasını üç ayrı yerde tekrarlıyordu. */
export const fmtDur = (sec) => {
  if (!(sec > 0)) return "—";
  const ds = Math.round(sec * 10);              // toplam desisaniye
  if (ds < 600) return (ds / 10).toFixed(1);
  const m = Math.floor(ds / 600);
  const s = (ds - m * 600) / 10;                 // 0..59.9 — taşma olmaz
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
};
/* Gap/aralık: fmtDur + "+" öneki (geçersizde "—"). */
export const fmtGap = (sec) => (sec > 0 ? `+${fmtDur(sec)}` : "—");
/* Virtual Energy % → tek ondalık metin ("84.5"; eksik/geçersizde null).
   v2.5.4: arayüz değeri Math.round ile TAM SAYIYA yuvarlıyordu (84.5 → "%84"),
   oysa köprü zaten 1 ondalık gönderiyor (lmu_api.py round(v, 1)) — yarım puanlık
   bilgi ekranda kayboluyor, pilotun oyun içi Fuel ekranıyla (83.89%) yaptığı elle
   yakıt hesabı kayıyordu. Eksik değer "0" DEĞİL null döner: çağıran "—" basar
   (§1 — Number(null) === 0 tuzağı; karşılaştırma tepsisi eskiden "%0" uyduruyordu).
   Ondalık ayırıcı nokta: oyunun kendi ekranı ve tablodaki diğer sayılar gibi. */
export const fmtVE = (v) => (typeof v === "number" && Number.isFinite(v) ? v.toFixed(1) : null);

/* ---------- varsayılan durum (Excel'deki mevcut değerler) ---------- */
export const DEFAULT_STATE = {
  raceTime: "2:24:00",
  avgLap: "3:59.50",
  strategies: { A: 8, B: 9, C: 10, D: 11 },
  chosen: "D",
  multiclass: false,   // multiclass yarış — lider bitiş modeli devrede
  leaderClass: "hypercar", // multiclass'ta en hızlı sınıf
  streamUrl: "",       // canlı yayın (YouTube) linki
  weather: "dry",      // en güncel hava (seçici vurgusu için; asıl kaynak weatherLog)
  weatherLog: [],      // kronolojik hava: [{ t: yarış-göreli sn, w }] — boş = tüm dry
  leaderLap: "",       // lider tur zamanı (competitive) — yarış sonu bayrağı bundan
  pitLaneTime: 22,
  fuelTime: 42,
  actualPits: [], // gerçekleşen pit giriş zamanları (ms) — canlı plan düzeltme
  pitRepairs: [], // işaretli pit başına manuel tamir süresi (sn) — plan pit süresine eklenir
  autoOvr: [],    // pit tuşuyla otomatik yazılan override'ların işareti (geri al/sıfırla için)
  // --- pist & araç seçimi ---
  track: "",        // TRACKS id
  carClass: "",     // "hypercar" | "gt3"
  car: "",          // CARS[carClass] id
  // --- Virtual Energy sistemi (LMU) ---
  // Depo her zaman %100 VE'dir. Gerçek yakıt = VE% × fuelRatio.
  // Örn: ratio 0.84 → %100 = 84.0 L taşınan yakıt.
  fuelRatio: 0.86,     // L / %1 — gerçek yakıt karşılığı
  consumption: 8.97,   // %/tur — virtual energy tüketimi
  extraLap: 1,
  /* v2.5.3 — Yakıt sekmesi senaryo girdileri {base, plan?, save?, push?} (dahili %).
     null = tüketimden türet. Ayrıntı: fuelScen.js. */
  fuelScen: null,
  lastStintCountdown: "0:08:10",
  code80TimeLeft: "1:48:30",
  code80LastStint: "0:18:11",
  // Faz 3 — lastik stratejisi
  tyreLimit: 26,
  tyreQual: ["1", "2", "3", "4"],
  tyreStints: Array.from({ length: 14 }, () => ["", "", "", ""]),
  /* v2.3.0 — diş ve değişim süresi modeli (TinyPedal tyre_strategy_planner deseni).
     tyreWearPerStint: stint başına aşınan diş YÜZDESİ. TinyPedal bunu hamur başına
     kullanıcıya yazdırır; bizde canlı telemetriden ÖLÇÜLEN değer önerilir.
     Değişim süresi eşiği 2/3'te: bir tarafı değiştirmek dört lastikten ucuz. */
  tyreWearPerStint: 30,
  /* v2.3.1 tasarım fişi — aşınma artık TUR başına ve KÖŞE başına (FL FR RL RR).
     Boş bırakılırsa tyreWearPerStint köşe eğilimiyle ölçeklenip tura bölünür
     (TyreTab TY_WEAR_BIAS); 8'in üstündeki değer eski stint-bazlı kayıttır. */
  tyreWearC: [],
  /* v2.5.3 — Qual'da başlangıç setiyle atılan tur. Diş hesabı Qual satırını bu
     turla aşındırır; eskiden S1'in tur sayısıyla aşındırıyordu (Qual'da 3 tur
     atılan set "27 tur koşmuş" görünüyordu). Oyun bunu planlamada vermez. */
  tyreQualLaps: 3,
  /* Patlak işaretleri: {"satır:köşe": true} — satır 0 = Qual. İşaretli hücrede
     set yarış içinde patlamıştır, yeniden kullanılamaz. */
  tyrePop: {},
  tyreChangeT12: 4.5,
  tyreChangeT34: 12,
  // Faz 3 — pilotlar
  raceStartMs: Math.floor(Date.now() / 60000) * 60000, // mutlak epoch — her istemci kendi yerelinde gösterir
  roster: [],
  driverAssign: Array.from({ length: 14 }, () => ""),
  // stint başına pit ayarları (index 0 = 1. pit)
  pits: Array.from({ length: 14 }, () => ({
    fuel: true, lane: true, tyres: [false, false, false, false],
  })),
  overrides: Array.from({ length: 14 }, () => ""), // opsiyonel stint süresi "hh:mm:ss"
  stintLaps: Array.from({ length: 14 }, () => ""), // opsiyonel stint ort. tur "m:ss.00"
  // Faz 4 — telemetri (MoTeC)
  telemetry: { A: null, B: null, C: null, D: null },
  /* v2.4.0 — Strateji Karşılaştırma (yarış ÖNCESİ hesap aracı).
     stratLaps "" bırakılırsa UI plandan öneri gösterir ama KENDİLİĞİNDEN
     yazmaz: tur sayısı tempo teriminin çarpanıdır, kullanıcı onaylamalı.
     stratTeams satırlarında sayısal alanlar "" (girilmedi) — 0 değil; ikisinin
     farkı stratComp.js'in tüm hesabını taşıyor (CLAUDE.md §1). */
  stratLaps: "",
  stratTeams: [],
  stratA: 0,   // karşılaştırmada sol takım (stratTeams indeksi)
  stratB: 1,   // sağ takım
  /* Pist + sınıf seçimi: yeni satırda pit yolu (PIT_LANE_TIMES) ve ortalama tur
     (lmuData) otomatik gelsin diye. Boş bırakılırsa öneri yok — kullanıcı yine
     elle girer. Sınıf "" ise pit yolu yine gelir, ortalama tur gelmez. */
  stratTrack: "",
  stratClass: "",
};

/* ---------- pit & lastik sabitleri ---------- */
export const EMPTY_PIT = { fuel: true, lane: true, tyres: [0, 0, 0, 0] };
export const TYRE_2_SEC = 5;  // 1-2 lastik değişim süresi (LMU, sabit)
export const TYRE_4_SEC = 12; // 3-4 lastik değişim süresi (LMU, sabit)
export const MAX_STINTS = 64; // güvenlik tavanı (24h+ yarışlar için yeterli)

/* ---------- hava modeli ---------- */
export const WEATHER = {
  dry:   { lbl: "Dry",           ico: "☀️", lap: 1.00, fuel: 1.00, col: "#F5C84C" },
  damp:  { lbl: "Damp",          ico: "🌦", lap: 1.03, fuel: 1.00, col: "#8FD0E8" },
  slwet: { lbl: "Slightly Wet",  ico: "🌧", lap: 1.08, fuel: 0.96, col: "#4D9FFF" },
  wet:   { lbl: "Wet",           ico: "⛈", lap: 1.10, fuel: 0.92, col: "#7B8FF7" },
  /* Tur çarpanları kullanıcı tarafından ayarlandı (v1.4.106): damp 1.03 · slwet 1.08 ·
     wet 1.10 · xwet 1.15. Yakıt çarpanları korunur. */
  xwet:  { lbl: "Extremely Wet", ico: "🌊", lap: 1.15, fuel: 0.88, col: "#5C6BC0" },
};

/* ---------- oyunun KELİMELERİ: yüzde → kademe adı ----------
   Paylaşımlı bellek yalnız 0..1 sayı verir (mAvgPathWetness / mRaining); oyunun
   arayüzünde gördüğümüz isimler veride YOK → eşlemeyi burada kuruyoruz. Eşikler tek
   yerde adlandırılmış sabit: sahada kayarsa yalnız bu tablolar düzeltilir. */

/* Zemin ıslaklığı % → WEATHER id (plan kademeleriyle AYNI dil: canlı satır ile
   strateji planı ve öneri çipi hep aynı kelimeyi söyler).
   Eşikler OYUNDAN DOĞRULANDI (kullanıcı ölçtü, v1.4.76) — aralıklar dahil:
   dry %0-4 · damp %5-11 · slightly wet %12-39 · wet %40-99 · extremely wet %100.
   Değerler her kademenin ALT sınırı; karşılaştırma `>=` (üst uçlar bir sonraki
   kademenin alt sınırından türer; "extremely wet" yalnız tam %100'de). */
export const WETNESS_STEPS = [
  [100, "xwet"], [40, "wet"], [12, "slwet"], [5, "damp"],
];
/* Veri YOK ile 0 farklı şeydir: köprü alanı hiç göndermediyse kademe uydurmayız
   ("Dry"/"No Rain" demek de bir iddia). Number(null)===0 olduğu için ayrı süzülür. */
export const wxPct = (pct) => (pct == null || pct === "" ? NaN : Number(pct));

export function wetnessLevel(pct) {
  const v = wxPct(pct);
  if (!Number.isFinite(v)) return null;
  for (const [min, id] of WETNESS_STEPS) if (v >= min) return id;
  return "dry";
}

/* Yağış şiddeti % → kademe (zemin durumundan AYRI: yağmur diner ama pist ıslak kalır) */
export const RAIN_LEVELS = [
  [70, { id: "heavy",   lbl: "Heavy Rain", ico: "🌧️" }],
  [40, { id: "rain",    lbl: "Rain",       ico: "🌧" }],
  [15, { id: "light",   lbl: "Light Rain", ico: "🌦" }],
  [2,  { id: "drizzle", lbl: "Drizzle",    ico: "💧" }],
];
export const RAIN_NONE = { id: "none", lbl: "No Rain", ico: "☀️" };
export function rainLevel(pct) {
  const v = wxPct(pct);
  if (!Number.isFinite(v)) return null;
  for (const [min, lv] of RAIN_LEVELS) if (v > min) return lv;
  return RAIN_NONE;
}

/* ---------- Tutuş (rubber/kauçuk kaplama) tahmini — TinyPedal modeli ----------
   DÜRÜST NOT: gerçek track-grip okuması paylaşımlı bellekte/REST'te YOK. TinyPedal
   de "Dry 31%" derken bunu TURLARDAN modelliyor (laps_to_rubber). Aynı formülleri
   birebir uyguluyoruz — modellenmiş tahmin, gerçek ölçüm değil. */
const lapsToRubber = (v, m = 2000) =>
  v > m * 2 ? 1 : v > m ? 0.75 + (v - m) / m / 4 : v > 0 ? (v * 0.75) / m : 0;
const rubberToLaps = (v, m = 2000) =>
  v >= 1 ? m * 2 : v > 0.75 ? m + (v - 0.75) * m * 4 : v > 0 ? (v * m) / 0.75 : 0;
/* sessionType (bkz. köprü _session_type): Test/Antrenman → başlangıç 0.25, diğer
   (Sıralama/Isınma/Yarış) → 0.5. totalLaps = sahadaki TÜM araçların tur toplamı
   (TinyPedal module_vehicles). rubber_scale = 1. Döner: 0..100 (yuvarlanmış). */
export function rubberPct(sessionType, totalLaps) {
  const start = (sessionType === "Test" || sessionType === "Antrenman") ? 0.25 : 0.5;
  const laps = rubberToLaps(start) + Math.max(0, Number(totalLaps) || 0);
  return Math.round(lapsToRubber(laps) * 100);
}
/* Bir WEATHER nesnesinden id'sini bul (WetIcon ikon sistemi için — wxAtRel/WX nesne
   döndürür, ikon id ister). Bulunamazsa "dry". */
export const wxId = (wx) => Object.keys(WEATHER).find((k) => WEATHER[k] === wx) || "dry";
export const wxLog = (st) => (st.weatherLog || []).slice().sort((a, b) => a.t - b.t);
export const wxAtRel = (log, rel) => {  // rel saniyedeki hava (kronolojik log)
  let cur = WEATHER.dry;
  for (const e of log) { if (e.t <= rel + 1e-6) cur = WEATHER[e.w] || cur; else break; }
  return cur;
};
export const WX = (st) => {  // en güncel (mevcut/gelecek) hava — UI ve son stint için
  const log = wxLog(st);
  return log.length ? (WEATHER[log[log.length - 1].w] || WEATHER.dry) : WEATHER.dry;
};
export const effLapSec = (st) => parseLap(st.avgLap) * WX(st).lap;
export const effCons = (st) => st.consumption * WX(st).fuel;

/* lastik köşe durumu: 0 taşı · 1 yeni kuru (sarı) · 2 Qual'a dön (mavi) · 3 wet (yeşil)
   · 4 eski kuru tekrar (siyah). Eski odalarda boolean olabilir → tyState normalize eder. */
export const tyState = (v) => (v === true ? 1 : v === false ? 0 : Number(v) || 0);

/* Makul en kısa tur (sn) — LMU'da 30 sn'nin altında tur atılabilen pist yok.
   Altındaki "tur süresi" yazım hatasıdır (ör. "2.21" → 2.21 sn sanılıp 21 turluk
   stinti 46 saniyeye indiriyor, plan daha 1. stint bitmeden 2.'ye atlıyordu). */
export const MIN_LAP_SEC = 30;

export function computePlan(st, mode /* "race" | "code80" */) {
  const raceSec = mode === "race" ? parseHMS(st.raceTime) : parseHMS(st.code80TimeLeft);
  const rawLap = parseLap(st.avgLap);
  const baseLap = rawLap >= MIN_LAP_SEC ? rawLap : 0;   // makul değilse plan üretme (invalid)
  const baseCons = st.consumption;
  const log = wxLog(st);
  const wxAt = (rel) => wxAtRel(log, rel);
  const endWx = wxAt(raceSec);                 // yarış sonu havası (bayrak/son stint)
  const lapSec = baseLap * endWx.lap;          // gelecek/end temposu (pct için)
  const cons = baseCons * endWx.fuel;
  const laps = st.strategies[st.chosen] || 0;
  /* bir stintin tur-tur yürüyen hesabı: cumStart'tan başlayıp her turun havasını
     o anki zamandan alır → süre + toplam % VE (karma hava doğru) */
  /* fixLap: o stint için elle girilen ortalama tur süresi (sn).
     Girildiğinde hava çarpanı UYGULANMAZ — kullanıcı zaten o koşulun turunu yazıyor.
     Yakıt tarafında hava çarpanı korunur (ıslakta tüketim fiziksel olarak düşer). */
  /* consLap: o stintin %/tur VE tüketimi — stinte özel override varsa onun, yoksa
     yarış datasındaki baseCons. Hava çarpanı (wx.fuel) tur-tur yine uygulanır
     (ıslakta tüketim fiziksel olarak düşer), tıpkı fixLap'te olduğu gibi. */
  const walkFull = (cumStart, nLaps, fixLap, consLap) => {
    let sec = 0, fuel = 0;
    for (let L = 0; L < nLaps; L++) {
      const wx = wxAt(cumStart + sec);
      sec += fixLap > 0 ? fixLap : baseLap * wx.lap;
      fuel += consLap * wx.fuel;
    }
    return { sec, laps: nLaps, fuel };
  };
  const walkByTime = (cumStart, dur, addBayrak, fixLap, consLap) => {
    let sec = 0, fuel = 0, L = 0;
    while (L < 1000) {
      const wx = wxAt(cumStart + sec);
      const lap = fixLap > 0 ? fixLap : baseLap * wx.lap;
      if (sec + lap > dur + 1e-6) break;
      sec += lap; fuel += consLap * wx.fuel; L++;
    }
    if (addBayrak) { fuel += consLap * wxAt(cumStart + sec).fuel; L += 1; }
    return { laps: L, fuel };
  };
  const tyreSecOf = (cnt) => {
    const base = cnt <= 0 ? 0 : cnt <= 2 ? TYRE_2_SEC : TYRE_4_SEC; // LMU sabit kademe
    return mode === "race" ? base : base / 4; // CODE80: ÷4
  };
  const repairs = st.pitRepairs || [];
  const buildRows = (fuelSecFn) => {
    const rows = [];
    let cum = 0;
    for (let i = 0; i < MAX_STINTS; i++) {
      /* Süre override'ı — İKİ mantıksız girdi yok sayılır (stintLaps'teki "makul
         değilse yok say" deseniyle aynı). Sebep: alan h:mm:ss bekler ama parseHMS
         çıplak sayıyı SANİYE okur; kullanıcı tur sayısı sanıp "31" yazınca 31 sn'lik
         stint çıkıyor, walkByTime 0 tur döndürüyor ve Math.max(1,·) stinti 1 TURA
         düşürüyor. O turlar sonraki stintlere taşınca plan bir satır uzuyor ve TÜM
         stint numaraları kayıyor (kullanıcı 7. stintteyken uygulama 8 diyordu).
           1) İKİ NOKTASIZ değer ("31", "120", "600"): birim belirsiz — saniye demek
              istemez kimse. Sadece "bir turdan kısa" elemesi yetmiyordu: 120 sn bir
              turdan uzun olduğu için geçiyor ve yine 1 turluk stint + kayma yapıyordu.
           2) Bir TURDAN KISA değer ("0:00:31"): iki noktalı ama stint olamaz.
         applyMarkPit'in yazdığı otomatik değerler fmtHMS ile HEP iki noktalıdır ve
         gerçek stint süresidir → etkilenmez. Yok sayılan satır `ovrIgnored` ile
         işaretlenir → tablo uyarır, kullanıcı sessizce yanlış plana bakmaz. */
      const ovrStr = String(st.overrides[i] || "").trim();
      const ovrRaw = parseHMS(ovrStr);
      const ovrIgnored = ovrRaw > 0
        && (!ovrStr.includes(":") || (baseLap > 0 && ovrRaw < baseLap));
      const ovr = ovrIgnored ? 0 : ovrRaw;
      // stinte özel tur süresi — makul değilse (yazım hatası) YOK SAY → yarış ort. kullanılır
      const fixRaw = parseLap(st.stintLaps?.[i] || "") || 0;
      const fixLap = fixRaw >= MIN_LAP_SEC ? fixRaw : 0;
      /* stinte özel VE tüketimi (%/tur): geçerli pozitif değer → onu kullan, yoksa baseCons */
      const consRaw = Number(st.stintCons?.[i]);
      const consLap = consRaw > 0 ? consRaw : baseCons;
      const startLeft = raceSec - cum;                     // stint başında kalan süre
      if (startLeft <= 0) break;
      let stintSec, lapsInStint, fuelUnits, isLast;
      if (ovr > 0) {                                       // manuel override (süre kilidi)
        isLast = ovr >= startLeft - 0.5;
        stintSec = isLast ? startLeft : ovr;
        const wb = walkByTime(cum, stintSec, isLast, fixLap, consLap);
        lapsInStint = Math.max(1, wb.laps); fuelUnits = wb.fuel;
      } else if ((Number(st.lapOverrides?.[i]) || 0) > 0) { // manuel tur sayısı
        const nl = Math.max(1, Math.round(Number(st.lapOverrides[i])));
        const full = walkFull(cum, nl, fixLap, consLap);
        isLast = (cum + full.sec) >= raceSec - 0.5;
        if (isLast) {
          /* İstenen tur yarışa sığmıyor → süre override'ıyla AYNI davranış: stint
             bayrakta biter (yoksa endSec > raceSec, timeLeft negatif ve zaman
             çizelgesi %100'ü aşıyordu). Depodaki lapOverrides değişmez (✕ ile
             otomatiğe dönülür); tablo gerçekte sığan tur sayısını gösterir. */
          stintSec = startLeft;
          const wb = walkByTime(cum, startLeft, true, fixLap, consLap);
          lapsInStint = Math.max(1, wb.laps); fuelUnits = wb.fuel;
        } else {
          stintSec = full.sec; lapsInStint = nl; fuelUnits = full.fuel;
        }
      } else {
        const full = walkFull(cum, laps, fixLap, consLap); // tam stint (tur limitli)
        isLast = full.sec >= startLeft - 0.5;
        if (isLast) {
          stintSec = startLeft;
          const wb = walkByTime(cum, startLeft, true, fixLap, consLap);
          lapsInStint = Math.max(1, wb.laps); fuelUnits = wb.fuel;
        } else {
          stintSec = full.sec; lapsInStint = full.laps; fuelUnits = full.fuel;
        }
      }
      /* Yozlaşmış girdi koruması: "Ort. Tur" boşaltılırsa ya da strateji tur sayısı 0
         olursa stint 0 saniye çıkar, `cum` ilerlemez ve döngü MAX_STINTS'e kadar
         HAYALET satır üretirdi (64 satır, uydurma toplam tur). Geçerli bir stint her
         zaman pozitif sürelidir → burada dur, `truncated` bayrağı UI'da uyarı gösterir. */
      if (!(stintSec > 0)) break;
      const p = st.pits[i] || EMPTY_PIT;
      const tyreCount = p.tyres.reduce((a, v) => a + (tyState(v) > 0 ? 1 : 0), 0);
      const repairSec = Number(repairs[i]) || 0;
      /* pit süresi: LANE her zaman dahil + fuel (doldurduğu sonraki stintin VE %'sine ölçekli) + lastik + tamir */
      const fuelSec = p.fuel ? (fuelSecFn ? fuelSecFn(i) : st.fuelTime) : 0;
      let pitSec = isLast ? 0
        : st.pitLaneTime + fuelSec + tyreSecOf(tyreCount) + repairSec;
      /* SON PİT TAŞMASI KORUMASI: stint + arkasındaki pit yarış bayrağına ulaşıyor/aşıyorsa
         (cum + stint + pit ≥ raceSec) pit'e gerçekte zaman kalmamıştır → bu stint SON stinttir.
         Pit'i kaldır, stinti bayrağa kadar uzat. Elle tur override'lı stintler yarışı tam
         doldurmayınca beliren HAYALET SON PİT'i ve ondan doğan "-00:00:20 plan tamamlanamadı"
         yanlış uyarısını (endSec > raceSec, timeLeft < 0, zaman çizelgesi %100'ü aşar) önler. */
      if (!isLast && cum + stintSec + pitSec >= raceSec - 0.5) {
        isLast = true; pitSec = 0;
        stintSec = startLeft;
        const wb = walkByTime(cum, startLeft, true, fixLap, consLap);
        lapsInStint = Math.max(1, wb.laps); fuelUnits = wb.fuel;
      }
      cum += stintSec;
      const endStint = cum + pitSec;
      rows.push({
        idx: i + 1,
        fixLap,
        ovrIgnored,
        stintSec, pitSec, tyreCount, repairSec,
        endSec: endStint,
        timeLeft: raceSec - endStint,
        lapsInStint,
        isLast,
        fuelNeed: fuelUnits,
      });
      cum = endStint;
      if (isLast) break;
    }
    return rows;
  };
  /* lider bitiş modeli: süre dolunca lider turunu tamamlar (T_flag),
     biz T_flag'ten sonraki ilk geçişte biteriz */
  const leadSec = (st.multiclass ? (parseLap(st.leaderLap) || baseLap) : baseLap) * endWx.lap;
  const flagExtra = leadSec > 0
    ? Math.ceil(raceSec / leadSec - 1e-9) * leadSec - raceSec : 0;
  /* pit dolum süresi = 42s × (doldurulan stintin VE ihtiyacı %). Her pit, kendisinden
     SONRAKİ stintin VE'sini yükler; son stint için extra lap + bayrak payı dahil edilir.
     Pit süreleri son stint sınırını kaydırabildiği için sabitlenene dek yinele. */
  const pctForPit = (rws, i) => {
    const next = rws[i + 1];
    if (!next || lapSec <= 0) return 100;
    if (next.isLast) {
      /* son stintin dolumu: kendi VE override'ı varsa onunla, yoksa yarış tüketimi */
      const cRaw = Number(st.stintCons?.[i + 1]);
      const consNext = (cRaw > 0 ? cRaw : baseCons) * endWx.fuel;
      const cd = rws[i].timeLeft + flagExtra;
      /* Kalan tur sayısı SON STİNTİN kendi tur süresiyle bölünür — yarış
         ortalamasıyla değil. Aynı fonksiyon stinte özel VE tüketimini
         (`stintCons[i+1]`) zaten hesaba katıyordu; tur süresi gözden kaçmıştı.
         Son stinte ortalamadan HIZLI bir tur girildiğinde (ör. 2:24 yarışta
         ort. 3:59.5 iken son stinte 3:00) kalan tur bir eksik sayılıyor ve plan
         BİR TUR EKSİK yakıt söylüyordu — yarışta yakıtsız kalmak demek. Ters
         yönde (yavaş son stint) gereksiz fazla dolum + boşa pit süresi.
         `fixLap` satırda zaten hazır; hava çarpanı fixLap'e UYGULANMAZ
         (kullanıcı o koşulun turunu yazıyor — bkz. satır 270). */
      const lapNext = Number(next.fixLap) > 0 ? Number(next.fixLap) : lapSec;
      const lapsLeft = Math.max(1, Math.ceil(cd / lapNext - 1e-9));
      return Math.min(100, Math.max(0, (lapsLeft + st.extraLap) * consNext));
    }
    return Math.min(100, Math.max(0, next.fuelNeed));
  };
  let rows = buildRows(null);
  let lastRefuelPct = null;
  for (let iter = 0; iter < 5; iter++) {
    const prev = rows;
    rows = buildRows((i) => st.fuelTime * pctForPit(prev, i) / 100);
    const li = rows.length - 2;
    const pct = li >= 0 ? pctForPit(rows, li) : null;
    if (lastRefuelPct !== null && pct !== null && Math.abs(pct - lastRefuelPct) < 0.05) {
      lastRefuelPct = pct; break;
    }
    lastRefuelPct = pct;
  }
  const fullStints = rows.length;
  const totalLaps = rows.reduce((a, r) => a + r.lapsInStint, 0);
  /* totalFuel: satırların tur-tur (gerçek havayla) yürütülmüş VE toplamı. KPI'ı
     `effCons × totalLaps` ile hesaplamak karma havada saparıydı (yalnız EN GÜNCEL
     hava çarpanı uygulanıyordu) — tek havada iki formül birebir aynı sonucu verir. */
  const totalFuel = rows.reduce((a, r) => a + r.fuelNeed, 0);
  /* Plan bayrağa ulaşamadıysa (64 stint tavanı ya da yozlaşmış girdi) satırlarda
     FINISH yok, son satırın Time Left'i pozitif kalır → sessizce yarım plan.
     UI bu bayraklarla uyarır. */
  const invalid = !(raceSec > 0) || !(baseLap > 0) || !(laps > 0);
  /* truncated: plan bayrağa ULAŞAMADI. Yalnızca gerçekten POZİTİF planlanmamış süre
     varken uyar (64 stint tavanı / yozlaşmış girdi). Plan bayrağa değer ya da aşarsa
     (timeLeft ≤ 0) plan tamamdır — "tamamlanamadı" uyarısı çıkmaz. */
  const lastRow = rows[rows.length - 1];
  const truncated = rows.length > 0 && !lastRow.isLast && lastRow.timeLeft > 0.5;
  return { rows, raceSec, lapSec, laps, fullStints, totalLaps, totalFuel,
    flagExtra, lastRefuelPct, invalid, truncated };
}

/* eski oda kayıtlarına yeni alanları güvenle ekler */
export const migrate = (s) => {
  const m = { ...DEFAULT_STATE, ...s };
  if (!m.raceStartMs && s && s.raceStart) {
    const t = Date.parse(s.raceStart);
    if (!isNaN(t)) m.raceStartMs = t;
  }
  if (!Array.isArray(m.lapOverrides)) m.lapOverrides = Array(MAX_STINTS).fill("");
  if (!Array.isArray(m.stintLaps)) m.stintLaps = Array(MAX_STINTS).fill("");
  if (!Array.isArray(m.weatherLog)) m.weatherLog = [];
  /* Diziler {...DEFAULT_STATE, ...s} ile kendini onarmaz: eski oda kaydında
     alan YOKSA undefined gelmez (yayılım onu hiç görmez) ama alan BOZUKSA
     (ör. Firebase'den nesne olarak döndüyse) olduğu gibi geçer → .map çöker. */
  if (!Array.isArray(m.stratTeams)) m.stratTeams = [];
  if (!m.weatherLog.length && s && s.weather && s.weather !== "dry")
    m.weatherLog = [{ t: 0, w: s.weather }]; // eski "tüm yarış" seçimi
  return m;
};

export function lastStintFuel(countdownStr, st, flagExtra = 0) {
  const lapSec = effLapSec(st);
  const cd = parseHMS(countdownStr) + flagExtra; // lider bayrağına kadar geçen ek süre
  const lapsRaw = lapSec > 0 ? cd / lapSec : 0;
  const lapsLeft = Math.ceil(lapsRaw - 1e-6);  // ondalık tur yukarı yuvarlanır (trafik riski payı)
  const refuel = (lapsLeft + st.extraLap) * effCons(st);   // % VE
  const refuelL = refuel * st.fuelRatio;                      // gerçek litre
  return { lapsLeft, lapsRaw, refuel, refuelL };
}
