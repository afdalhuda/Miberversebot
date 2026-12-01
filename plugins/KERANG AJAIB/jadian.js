import mess from "../../strings.js";
import { getGroupMetadata } from "../../lib/cache.js";
import { sendMessageWithMention, logTracking } from "../../lib/utils.js";

async function handle(sock, messageInfo) {
  const { remoteJid, message, isGroup, sender, senderType } = messageInfo;

  if (!isGroup) {
    return sock.sendMessage(
      remoteJid,
      { text: mess.game.isGroup },
      { quoted: message }
    );
  }

  try {
    logTracking(`jadian.js - groupMetadata (${remoteJid})`);
    const groupMetadata = await getGroupMetadata(sock, remoteJid);

    if (!groupMetadata) {
      console.error("❌ Gagal mendapatkan metadata grup");
      return;
    }

    const participants = groupMetadata?.participants || [];

    // ✅ Cek apakah ada yang di-tag
    const mentioned =
      messageInfo.mentionedJid ||
      message?.message?.extendedTextMessage?.contextInfo?.mentionedJid ||
      [];

    // Kalau ada tag -> pakai yang di-tag, kalau tidak -> pakai pengirim
    const targetJid = mentioned[0] || sender;

    const isSame = (p, jid) => p.id === jid || p.phoneNumber === jid;

    const firstParticipant = participants.find((p) => isSame(p, targetJid));

    // Kalau yang di-tag bukan anggota grup
    if (mentioned[0] && !firstParticipant) {
      return sock.sendMessage(
        remoteJid,
        { text: "Orang yang kamu tag bukan anggota grup ini." },
        { quoted: message }
      );
    }

    // ✅ Pool random: semua peserta kecuali orang pertama
    const pool = participants.filter((p) => !isSame(p, targetJid));

    if (pool.length === 0) {
      return sock.sendMessage(
        remoteJid,
        { text: "Tidak ada anggota lain untuk dijodohkan." },
        { quoted: message }
      );
    }

    const randomParticipant = pool[Math.floor(Math.random() * pool.length)];

    const jid1 = firstParticipant
      ? firstParticipant.phoneNumber || firstParticipant.id
      : targetJid;
    const jid2 = randomParticipant.phoneNumber || randomParticipant.id;

    const getNumber = (jid) =>
      typeof jid === "string" ? jid.split("@")[0] : "unknown";

    const randomMessages = [
      "Cocok banget, jodoh sejati! 😍💖 Jangan lupa kasih tau teman-teman kalian yang lagi cari jodoh!",
      "Hati-hati, jangan sampai kalian baper ya! 😜",
      "Wah, ini sih pasangan yang bikin iri banyak orang! 💕",
      "Saling cocok, jangan sampai lepas! 💘",
      "Kalian cocok banget, siap-siap jadi couple goals! 🔥",
      "Jangan lupa ngajak mereka jalan bareng ya! 🚶‍♂️🚶‍♀️",
      "Buat kalian yang jomblo, jangan khawatir! Mungkin jodoh masih nunggu! 😂",
    ];

    const randomMessage =
      randomMessages[Math.floor(Math.random() * randomMessages.length)];

    const jadianMessage = `@${getNumber(jid1)} ❤️ @${getNumber(jid2)}\n\n${randomMessage}`;

    await sendMessageWithMention(sock, remoteJid, jadianMessage, message, senderType, {
      mentions: [jid1, jid2],
    });
  } catch (error) {
    console.error("❌ Error saat mengambil metadata grup:", error);
    await sock.sendMessage(
      remoteJid,
      { text: "Terjadi kesalahan saat mengambil data grup." },
      { quoted: message }
    );
  }
}

export default {
  handle,
  Commands: ["jadian"],
  OnlyPremium: false,
  OnlyOwner: false,
};
