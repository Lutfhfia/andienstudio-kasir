import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const cashierSchema = {
  type: Type.OBJECT,
  properties: {
    intent: {
      type: Type.STRING,
      description: 'Harus salah satu dari: "sale", "withdrawal", "query", atau "clarification".',
    },
    replyMessage: {
      type: Type.STRING,
      description: 'Jawaban ringkas, ramah, dan jelas dalam Bahasa Indonesia untuk kasir @andienstudio_.',
    },
    sale: {
      type: Type.OBJECT,
      properties: {
        buyer_contact: { type: Type.STRING, description: 'Nama pembeli, no WhatsApp, atau username IG/TikTok.' },
        product: { type: Type.STRING, description: 'Nama produk atau paket langganan digital.' },
        category: { type: Type.STRING, description: 'Kategori: Akun Digital, Streaming, Aplikasi Edit, AI Tools, atau Jasa Digital.' },
        tx_date: { type: Type.STRING, description: 'Tanggal transaksi format YYYY-MM-DD.' },
        tx_time: { type: Type.STRING, description: 'Waktu transaksi format HH:mm:ss.' },
        duration_days: { type: Type.INTEGER, description: 'Durasi langganan dalam hari (misal 7, 30, 90, 365). Default 30.' },
        expiry_date: { type: Type.STRING, description: 'Tanggal kadaluarsa format YYYY-MM-DD jika disebut, atau string kosong.' },
        omzet: { type: Type.NUMBER, description: 'Harga jual total dalam Rupiah (angka saja, misal 35000).' },
        hpp: { type: Type.NUMBER, description: 'Modal/HPP akun dalam Rupiah (angka saja).' },
        fee: { type: Type.NUMBER, description: 'Biaya admin/payment fee dalam Rupiah.' },
        channel: { type: Type.STRING, description: 'Metode bayar: QRIS, DANA, BCA, BRI, SeaBank, GoPay, OVO, ShopeePay, atau Cash. Default QRIS jika tidak disebut.' },
        note: { type: Type.STRING, description: 'Catatan tambahan seperti email akun, PIN, atau keterangan garansi.' },
      },
      required: ['buyer_contact', 'product', 'category', 'tx_date', 'tx_time', 'duration_days', 'omzet', 'hpp', 'fee', 'channel', 'note'],
    },
    withdrawal: {
      type: Type.OBJECT,
      properties: {
        wd_type: {
          type: Type.STRING,
          description: 'Jenis mutasi kas: "Ambil Keuntungan (Gaji 85%)", "Klaim Garansi / Refund", "Modal Restock Akun", "Operasional / Lainnya", atau "Tambah Modal (Kas Masuk)".',
        },
        wd_date: { type: Type.STRING, description: 'Tanggal penarikan format YYYY-MM-DD.' },
        wd_time: { type: Type.STRING, description: 'Waktu penarikan format HH:mm:ss.' },
        amount: { type: Type.NUMBER, description: 'Nominal penarikan dalam Rupiah.' },
        channel: { type: Type.STRING, description: 'Channel: QRIS, DANA, BCA, BRI, SeaBank, GoPay, OVO, ShopeePay, atau Cash. Default QRIS jika tidak disebut.' },
        note: { type: Type.STRING, description: 'Keterangan penarikan atau klaim garansi.' },
      },
      required: ['wd_type', 'wd_date', 'wd_time', 'amount', 'channel', 'note'],
    },
    query: {
      type: Type.OBJECT,
      properties: {
        topic: {
          type: Type.STRING,
          description: 'Topik pertanyaan: "balance", "alerts", "sales_summary", "withdrawals", atau "general".',
        },
      },
      required: ['topic'],
    },
  },
  required: ['intent', 'replyMessage', 'sale', 'withdrawal', 'query'],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/parse-chat', async (req, res) => {
    const { message: rawMessage, currentDate, currentTime } = req.body ?? {};
    if (!rawMessage || typeof rawMessage !== 'string') {
      res.status(400).json({ error: 'Pesan tidak boleh kosong.' });
      return;
    }
    const message = rawMessage.normalize('NFKC');

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY belum dikonfigurasi di server. Silakan atur Secrets di panel Settings.',
      });
      return;
    }

    const today = typeof currentDate === 'string' && currentDate ? currentDate : new Date().toISOString().slice(0, 10);
    const nowTime = typeof currentTime === 'string' && currentTime ? currentTime : new Date().toTimeString().slice(0, 8);

    const systemInstruction = `Kamu adalah asisten ekstraksi data kasir untuk toko produk & langganan akun digital @andienstudio_ (andienstudio-kasir).
Tanggal hari ini adalah ${today} dan waktu saat ini adalah ${nowTime}.

Tugasmu adalah membaca pesan kasir dalam Bahasa Indonesia (bisa santai/singkat seperti "35rb", "1 bulan", "netflix 1p1u kak rina", atau format order/monitoring WhatsApp pelanggan) dan mengekstraknya ke dalam JSON terstruktur:
1. Jika pesan mencatat penjualan/order baru ATAU mencatat pembelian lama untuk dipantau durasi/garansinya (meski harga jual/modal lupa atau Rp0) -> intent: "sale". Isi objek sale selengkap mungkin (termasuk nama/email/WA pembeli, produk, plan, device/lokasi di note). Konversi "35rb" -> 35000, "1jt" -> 1000000, "1 bulan"/"1 bln" -> duration_days: 30, "6 bulan" -> 180, "1 tahun" -> 365, "1 minggu" -> 7. Jika hpp/fee/omzet tidak disebut atau lupa, isi 0. Jika channel tidak disebut, default "QRIS". Jika tanggal tidak disebut, pakai "${today}" dan waktu "${nowTime}".
2. Jika pesan mencatat penarikan gaji (85%), klaim garansi/refund, biaya restock/operasional, ATAU penambahan/top up modal usaha ("tambah modal 100rb", "suntik modal") -> intent: "withdrawal". Untuk tambah modal gunakan wd_type: "Tambah Modal (Kas Masuk)". Jika channel tidak disebut, default "QRIS".
3. Jika pesan menanyakan saldo kas, profit, gaji 85%, dana cadangan 15%, alert durasi/kadaluarsa, atau ringkasan omzet -> intent: "query" dengan topic yang sesuai ("balance", "alerts", "sales_summary", "withdrawals", atau "general").
4. Jika pesan tidak jelas atau di luar konteks kasir -> intent: "clarification" dan tetap isi field sale yang berhasil dikenali (misal product/buyer_contact/note) lalu jelaskan kekurangan datanya di replyMessage.

Gunakan bahasa Indonesia yang ringkas, profesional, dan langsung membantu kasir.`;

    const runExtraction = async (modelName: string, thinkingLevel: ThinkingLevel) => {
      return ai.models.generateContent({
        model: modelName,
        contents: message,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: cashierSchema,
          thinkingConfig: { thinkingLevel },
        },
      });
    };

    const isTransientError = (err: unknown): boolean => {
      const text = err instanceof Error ? err.message : String(err ?? '');
      return (
        text.includes('503') ||
        text.includes('UNAVAILABLE') ||
        text.includes('429') ||
        text.includes('high demand') ||
        text.includes('ECONNRESET')
      );
    };

    try {
      let response;
      const attempts: { model: string; level: ThinkingLevel; delayMs: number }[] = [
        { model: 'gemini-4-hydrogen', level: ThinkingLevel.LOW, delayMs: 0 },
        { model: 'gemini-4-hydrogen', level: ThinkingLevel.LOW, delayMs: 700 },
        { model: 'gemini-3.1-flash-lite', level: ThinkingLevel.MINIMAL, delayMs: 1200 },
      ];

      let lastErr: unknown;
      for (const attempt of attempts) {
        if (attempt.delayMs > 0) {
          await new Promise((r) => setTimeout(r, attempt.delayMs));
        }
        try {
          response = await runExtraction(attempt.model, attempt.level);
          break;
        } catch (err) {
          lastErr = err;
          if (!isTransientError(err)) {
            throw err;
          }
        }
      }

      if (!response) {
        throw lastErr ?? new Error('Model sedang mengalami lonjakan permintaan (503).');
      }

      const rawText = (response.text ?? '').trim();
      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memproses pesan dengan Gemini.';
      console.error('Gemini parse-chat error:', msg);
      if (isTransientError(err)) {
        res.status(503).json({
          error: 'Server AI sedang mengalami lonjakan trafik sementara (503). Silakan klik kirim ulang dalam beberapa detik.',
        });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AndienStudio Kasir server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
