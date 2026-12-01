import mess from "../../strings.js";
import { getGroupMetadata } from "../../lib/cache.js";
import { sendMessageWithMention, logTracking } from "../../lib/utils.js";

async function handle(sock, messageInfo) {
  const { remoteJid, message, isGroup, senderType } = messageInfo;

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

    if (participants.length < 2) {
      return sock.sendMessage(
        remoteJid,
        { text: "Anggota grup kurang dari 2 orang, tidak bisa dijodohkan." },
        { quoted: message }
      );
    }

    // ✅ Ambil 2 peserta acak yang berbeda
    const pool = [...participants];
    const pickRandom = () =>
      pool.splice(Math.floor(Math.random() * pool.length), 1)[0];

    const person1 = pickRandom();
    const person2 = pickRandom();

    const jid1 = person1.phoneNumber || person1.id;
    const jid2 = person2.phoneNumber || person2.id;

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