// handle/menu.js

import { loadMenuOnce } from '../database/menu.js';

import { readFileAsBuffer } from '../lib/fileHelper.js';

import { reply, style, getCurrentDate, readMore } from '../lib/utils.js';

import { isOwner, isPremiumUser } from '../lib/users.js';


/* =========================
   CONFIG
========================= */

const GROUP_LINK = 'https://www.whatsapp.com/channel/0029VaDSRuf05MUekJbazP1D';

const MENU_MEDIA_FILE = '@assets/allmenu.png';

/* =========================
   USER ROLE
========================= */

function getUserRole(sender, senderLid) {
  if (isOwner(senderLid) || isOwner(sender)) {
    return 'Owner';
  }

  if (isPremiumUser(sender)) {
    return 'Premium';
  }

  return 'User';
}

/* =========================
   MENU FORMAT
========================= */

function formatMenu(title, items) {
  const formattedItems = items.map((item) => {
    if (typeof item === 'string') {
      return `┣⌬ ${item}`;
    }

    if (typeof item === 'object' && item.command && item.description) {
      return `┣⌬ ${item.command} ${item.description}`;
    }

    return '┣⌬ [Invalid item]';
  });

  return `┏━『 *${title.toUpperCase()}* 』
┃
${formattedItems.join('\n')}
┗━━━━━━━◧`;
}

const MENU_OWNER_ONLY = new Set(['admin', 'owner', 'more']);

function filterMenuByRole(menuData, ownerRequest) {
  if (ownerRequest) return menuData;
  return Object.fromEntries(
    Object.entries(menuData).filter(([category]) => !MENU_OWNER_ONLY.has(category.toLowerCase())),
  );
}

function buildMainMenu(menuData) {
  return `
┏━『 *MENU UTAMA* 』
┃
${Object.keys(menuData)
  .map((key) => `┣⌬ ${key}`)
  .join('\n')}
┗━━━━━━━◧

_Ketik nama kategori untuk melihat isinya._
_Contoh: *.menu ai* atau *.allmenu* untuk menampilkan semua menu_`;
}

function buildAllMenu(pushName, roleUser, date, menuData) {
  return `
╭─────────────
│ ᴺᵃᵐᵉ  : *${pushName || 'Unknown'}*
│ ˢᵗᵃᵗᵘˢ : *${roleUser}*
│ ᴰᵃᵗᵉ   : *${date}*
├────
╰──────────────

${readMore()}

${Object.keys(menuData)
  .map((key) => formatMenu(key, menuData[key]))
  .join('\n\n')}`;
}

/* =========================
   MAIN HANDLER
========================= */

async function handle(sock, messageInfo) {
  const { m, remoteJid, pushName, sender, senderLid, content, command, message } = messageInfo;

  const ownerRequest = isOwner(senderLid) || isOwner(sender);
  const roleUser = getUserRole(sender, senderLid);

  const date = getCurrentDate();

  const category = (content || '').toLowerCase();

  const allMenuData = await loadMenuOnce();
  const menuData = filterMenuByRole(allMenuData, ownerRequest);

  /* =========================
     CATEGORY MENU
  ========================= */

  if (category && menuData[category]) {
    const response = formatMenu(category, menuData[category]);

    await reply(m, style(response));
  } else if (command === 'menu') {
    /* =========================
     MENU UTAMA
  ========================= */
    const response = buildMainMenu(menuData);

    await reply(m, style(response));
  } else if (command === 'allmenu') {
    const response = buildAllMenu(pushName, roleUser, date, menuData);

    const buffer = await readFileAsBuffer(MENU_MEDIA_FILE);

    const caption = `
${style(response)}

──────────────────

`;

    const msg = {
      caption,
    };

    const lowerFile = MENU_MEDIA_FILE.toLowerCase();

    if (lowerFile.endsWith('.mp4')) {
      msg.video = buffer;
    } else if (lowerFile.endsWith('.gif')) {
      msg.video = buffer;
      msg.gifPlayback = true;
    } else {
      msg.image = buffer;
    }

    await sock.sendMessage(remoteJid, msg, {
      quoted: message,
    });
  }
}

/* =========================
   EXPORT
========================= */

export default {
  Commands: ['menu', 'allmenu'],

  OnlyPremium: false,

  OnlyOwner: false,

  handle,
};
