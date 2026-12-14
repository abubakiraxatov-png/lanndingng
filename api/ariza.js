const MAX_BODY_BYTES = 16 * 1024;
const ALLOWED_SERVICES = new Set([
  "Biznes uchun virtual raqam",
  "Qo'ng'iroqlarni yo'naltirish",
  "Ovozli menyu va yozib olish",
]);

function sendJson(res, statusCode, payload) {
  if (typeof res.status === "function" && typeof res.json === "function") {
    return res.status(statusCode).json(payload);
  }
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  if (req.body && typeof req.body === "object") {
    return Promise.resolve(req.body);
  }

  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];

    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("BODY_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });

    req.on("error", (err) => reject(err));
  });
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return sendJson(res, 405, { ok: false, message: "Faqat POST so'rovi qabul qilinadi." });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    if (err.message === "BODY_TOO_LARGE") {
      return sendJson(res, 413, { ok: false, message: "So'rov hajmi juda katta." });
    }
    return sendJson(res, 400, { ok: false, message: "Noto'g'ri JSON ma'lumot." });
  }

  // Ko'rinmas tuzoq maydon (honeypot): botlar to'ldirsa, jimgina muvaffaqiyatli javob qaytaramiz
  if (typeof body.website === "string" && body.website.trim() !== "") {
    return sendJson(res, 200, { ok: true, message: "Arizangiz qabul qilindi." });
  }

  const ism = typeof body.ism === "string" ? body.ism.trim() : "";
  const telefon = typeof body.telefon === "string" ? body.telefon.trim() : "";
  const xizmat = typeof body.xizmat === "string" ? body.xizmat.trim() : "";
  const izoh = typeof body.izoh === "string" ? body.izoh.trim() : "";

  if (ism.length < 2 || ism.length > 80) {
    return sendJson(res, 400, {
      ok: false,
      message: "Ism 2 dan 80 tagacha belgidan iborat bo'lishi kerak.",
    });
  }

  const digits = telefon.replace(/\D/g, "");
  if (
    telefon.length < 7 ||
    telefon.length > 25 ||
    !/^[\d+\-\s()]+$/.test(telefon) ||
    digits.length < 7 ||
    digits.length > 15
  ) {
    return sendJson(res, 400, {
      ok: false,
      message: "Iltimos, to'g'ri telefon raqamini kiriting.",
    });
  }

  if (!ALLOWED_SERVICES.has(xizmat)) {
    return sendJson(res, 400, {
      ok: false,
      message: "Iltimos, ro'yxatdagi xizmat turini tanlang.",
    });
  }

  if (izoh.length > 500) {
    return sendJson(res, 400, {
      ok: false,
      message: "Izoh 500 ta belgidan oshmasligi kerak.",
    });
  }

  const botToken = process.env.BOT_TOKEN;
  const chatId = process.env.CHAT_ID;

  if (!botToken || !chatId) {
    return sendJson(res, 500, {
      ok: false,
      message: "Server sozlamalari to'liq emas (.env tekshiring).",
    });
  }

  const text = [
    "Yangi ariza",
    "",
    `Ism: ${ism}`,
    `Telefon: ${telefon}`,
    `Xizmat: ${xizmat}`,
    `Izoh: ${izoh || "Ko'rsatilmagan"}`,
  ].join("\n");

  try {
    const tgResponse = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
      }),
    });

    if (!tgResponse.ok) {
      return sendJson(res, 502, {
        ok: false,
        message: "Telegramga yuborishda xatolik yuz berdi.",
      });
    }

    return sendJson(res, 200, {
      ok: true,
      message: `Rahmat, ${ism}! Arizangiz muvaffaqiyatli yuborildi.`,
    });
  } catch {
    return sendJson(res, 502, {
      ok: false,
      message: "Telegram bilan bog'lanib bo'lmadi.",
    });
  }
}
