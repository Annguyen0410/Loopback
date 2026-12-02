/* Seed a throwaway Loopback profile with a realistic chat history so memory
 * numbers reflect a used app (bubbles + decoded images), not an empty one.
 * Usage: node scripts/seed-profile.cjs <profileDir> [messages] [withImages]
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const dir = process.argv[2];
const count = Number(process.argv[3] || 600);
const withImages = Number(process.argv[4] || 120);
if (!dir) { console.error('usage: node seed-profile.cjs <profileDir> [messages] [withImages]'); process.exit(1); }

fs.mkdirSync(path.join(dir, 'files'), { recursive: true });

const shot = path.join(__dirname, '..', 'website', 'assets', 'shots', 'chat-dark.jpg');
const shotSize = fs.statSync(shot).size;

const chats = [
  { id: 'chat-notes', name: 'Notes to Self', pinned: true, createdAt: Date.now() - 86400000 },
  { id: 'chat-ideas', name: 'Ideas', pinned: false, createdAt: Date.now() - 80000000 },
  { id: 'chat-tasks', name: 'Tasks', pinned: false, createdAt: Date.now() - 70000000 },
];

const messages = [];
for (let i = 0; i < count; i++) {
  const chat = chats[i % 3];
  const files = [];
  if (i < withImages) {
    const storedName = `seed-${i}.jpg`;
    fs.copyFileSync(shot, path.join(dir, 'files', storedName));
    files.push({ name: `shot-${i}.jpg`, size: shotSize, storedName, category: 'image' });
  }
  messages.push({
    id: `seed-${i}`, chatId: chat.id,
    text: `Seed note ${i} — some realistic text so the bubble has real height and wrapping.`,
    files,
    createdAt: Date.now() - (count - i) * 60000,
    read: true, reactions: {}, pinned: false, edited: false,
  });
}

fs.writeFileSync(path.join(dir, 'messages.json'), JSON.stringify({ chats, messages, activeChatId: 'chat-notes' }));
fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ darkMode: true, theme: 'blue' }));
console.log(`seeded ${count} messages (${withImages} with images) into ${dir}`);
