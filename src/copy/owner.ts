// Register A (spec v1.14): the owner's pages, Bahasa Indonesia and English. Text is verbatim; screens split a message into its first
// sentence (heading) and the rest (body) without changing a word (handoff §9.4).
export type Lang = 'id' | 'en';
type Pair = Record<Lang, string>;

export const OWNER: Record<string, Pair> = {
  'MSG-02': { en: 'Connect {number} to {network}. You keep your number and your app.', id: 'Hubungkan {number} ke {network}. Nomor dan aplikasi Anda tetap sama.' },
  'MSG-03': {
    en: 'Before you start: 1. Update WhatsApp Business to the latest version. 2. Keep this phone with you. To finish, you will scan a QR code or enter a code in WhatsApp Business. 3. Your contacts and business profile will be shared with {network}. In WhatsApp Business you choose whether to also share up to 6 months of one-to-one chats; you cannot change this choice after connecting. Group chats are never shared. 4. Linked devices will be signed out; you can link them again afterwards. 5. Open the app at least once every 14 days to stay connected.',
    id: 'Sebelum memulai: 1. Perbarui WhatsApp Business ke versi terbaru. 2. Siapkan ponsel ini. Untuk menyelesaikan, Anda akan memindai kode QR atau memasukkan kode di WhatsApp Business. 3. Kontak dan profil bisnis Anda akan dibagikan kepada {network}. Di WhatsApp Business, Anda bisa memilih apakah percakapan pribadi hingga 6 bulan terakhir juga dibagikan; pilihan ini tidak bisa diubah setelah terhubung. Percakapan grup tidak pernah dibagikan. 4. Perangkat tertaut akan dikeluarkan; Anda bisa menautkannya kembali setelah selesai. 5. Buka aplikasi minimal sekali setiap 14 hari agar tetap terhubung.',
  },
  'MSG-04': {
    en: 'I agree that the contacts and business profile of this number, its one-to-one chats from now on and, if I choose to share them, up to 6 months of past one-to-one chats, are shared with {network} and processed by 3Dolphins for {network}.',
    id: 'Saya setuju kontak dan profil bisnis nomor ini, percakapan pribadi mulai sekarang, serta percakapan pribadi hingga 6 bulan terakhir jika saya memilih untuk membagikannya, dibagikan kepada {network} dan diproses oleh 3Dolphins untuk {network}.',
  },
  'MSG-06': { en: 'This link is no longer valid. Ask {network} for a new one, or contact {support}.', id: 'Link ini sudah tidak berlaku. Silakan hubungi {network} untuk mendapatkan link baru, atau hubungi {support}.' },
  'MSG-07': { en: '{number} is connected. Keep using WhatsApp Business as usual. Open the app at least once every 14 days, or the connection ends.', id: '{number} sudah terhubung. Silakan gunakan WhatsApp Business seperti biasa. Buka aplikasi minimal sekali setiap 14 hari agar koneksi tidak terputus.' },
  'MSG-08': { en: 'The connection of {number} could not be completed in time. In WhatsApp Business, open Settings, Account, Business Platform and choose Disconnect Account. Then start again with the new link we will send you.', id: 'Koneksi {number} tidak bisa diselesaikan tepat waktu. Di WhatsApp Business, buka Pengaturan, Akun, Platform Bisnis, lalu pilih Putuskan Akun. Setelah itu, silakan mulai lagi dengan link baru yang akan kami kirimkan.' },
  'MSG-56': { en: "Finish the steps in Meta's window. Keep this page open.", id: 'Silakan selesaikan langkah di jendela Meta. Jangan tutup halaman ini.' },
  'MSG-57': { en: 'The connection was not finished. Try again when you are ready.', id: 'Koneksi belum selesai. Silakan coba lagi saat Anda siap.' },
  'MSG-57.button': { en: 'Try again', id: 'Coba lagi' },
  'MSG-58': { en: 'Your number could not be connected. Try again, or contact {network} or {support}.', id: 'Nomor Anda belum berhasil terhubung. Silakan coba lagi, atau hubungi {network} atau {support}.' },
  'MSG-58.ref': { en: 'Reference: {ref}', id: 'Kode referensi: {ref}' },
  'MSG-59': { en: "Meta's window did not open. Allow pop-ups for this page, then try again.", id: 'Jendela Meta tidak terbuka. Silakan izinkan pop-up untuk halaman ini, lalu coba lagi.' },
  'MSG-60': { en: 'This page could not load. Check your internet connection, then try again.', id: 'Halaman ini tidak bisa dimuat. Silakan periksa koneksi internet Anda, lalu coba lagi.' },
  'MSG-61': { en: 'Active after you tick the consent', id: 'Aktif setelah persetujuan dicentang' },
  'MSG-62': { en: 'Connect your WhatsApp Business number to {network}. You keep your number and your app.', id: 'Hubungkan nomor WhatsApp Business Anda ke {network}. Nomor dan aplikasi Anda tetap sama.' },
  'MSG-63': { en: 'Your WhatsApp Business number is connected. Keep using WhatsApp Business as usual. Open the app at least once every 14 days, or the connection ends.', id: 'Nomor WhatsApp Business Anda sudah terhubung. Silakan gunakan WhatsApp Business seperti biasa. Buka aplikasi minimal sekali setiap 14 hari agar koneksi tidak terputus.' },
  'MSG-64': { en: 'Finishing the connection. Keep this page open.', id: 'Sedang menyelesaikan koneksi. Jangan tutup halaman ini.' },
  'MSG-65': { en: 'Your consent was not saved. Check your internet connection, then try again.', id: 'Persetujuan belum tersimpan. Silakan periksa koneksi internet Anda, lalu coba lagi.' },
  'MSG-66.connect': { en: 'Connect WhatsApp Business · 3Dolphins', id: 'Hubungkan WhatsApp Business · 3Dolphins' },
  'MSG-66.connected': { en: 'Connected · 3Dolphins', id: 'Terhubung · 3Dolphins' },
  'MSG-67': { en: 'This link is no longer valid. Contact {support}.', id: 'Link ini sudah tidak berlaku. Silakan hubungi {support}.' },
  'MSG-117': { en: 'Connect WhatsApp Business', id: 'Hubungkan WhatsApp Business' },
  'MSG-118': { en: 'Statement', id: 'Pernyataan' },
  'MSG-119': { en: 'Ready to connect.', id: 'Siap dihubungkan.' },
  loading: { en: 'Loading', id: 'Memuat' },
};

/** MSG-152: the same in both languages, each language named in itself. */
export const SWITCH_NAMES = { group: 'Bahasa / Language', id: 'Bahasa Indonesia', en: 'English' };

export function t(id: string, lang: Lang, vars: Record<string, string> = {}): string {
  const m = OWNER[id];
  if (!m) throw new Error(`no owner text ${id}`);
  return m[lang].replace(/\{(\w+)\}/g, (w, k: string) => (vars[k] ?? w));
}

/** First sentence and the rest, cut at the first ". " (handoff §9.4: no word changes). */
export function splitFirst(text: string): [string, string] {
  const i = text.indexOf('. ');
  return i < 0 ? [text, ''] : [text.slice(0, i + 1), text.slice(i + 2)];
}

/** MSG-03 as its lead ("Before you start:") and the five numbered points. */
export function checklist(text: string): { lead: string; items: string[] } {
  const [lead, rest] = text.split(/:\s(?=1\.)/);
  return { lead: `${lead}:`, items: rest.split(/\s?\d\.\s/).filter(Boolean).map((s) => s.trim()) };
}
