// The 8 campaign songs, picked exactly the way game.js picks them (FNV hash of the path, one per album, instrumentals only)
import fs from 'fs';
const all = JSON.parse(fs.readFileSync(process.argv[2] || 'songs.json'));
const songs = all.some(s => s.inst) ? all.filter(s => s.inst) : all;
const hs = (t) => { let h = 2166136261; for (const ch of t) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };
const pool = songs.filter(s => s.path).slice().sort((a, b) => hs('ctr' + (a.orig || a.path)) - hs('ctr' + (b.orig || b.path))), seen = new Set(), out = [];
for (const s of pool) { if (out.length >= 8) break; if (seen.has(s.album)) continue; seen.add(s.album); out.push(s); }
console.log(JSON.stringify(out));
