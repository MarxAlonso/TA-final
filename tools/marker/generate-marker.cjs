// Genera la imagen marcador: mucho detalle, alto contraste y sin patrones repetitivos
// (requisitos para un buen seguimiento por imagen en MindAR).
const sharp = require('sharp');
const path = require('path');
const out = process.argv[2];
let seed = 20261202;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const W = 1600, H = 1100;
const el = [];
el.push(`<rect width="${W}" height="${H}" fill="#ffffff"/>`);
// Marco grueso asimétrico
el.push(`<rect x="24" y="24" width="${W-48}" height="${H-48}" fill="none" stroke="#0b0e13" stroke-width="22"/>`);
el.push(`<rect x="24" y="24" width="300" height="90" fill="#0b0e13"/>`);
el.push(`<rect x="${W-420}" y="${H-110}" width="396" height="86" fill="#1565c0"/>`);
// Rejilla de fondo irregular
for (let i = 0; i < 140; i++) {
  const x = 60 + rnd() * (W - 120), y = 140 + rnd() * (H - 260);
  const s = 6 + rnd() * 26;
  const c = ['#0b0e13', '#1565c0', '#e65100', '#2e7d32', '#6a1b9a'][Math.floor(rnd() * 5)];
  el.push(rnd() > 0.5
    ? `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${s.toFixed(1)}" height="${(s * (0.4 + rnd())).toFixed(1)}" fill="${c}" opacity="${(0.25 + rnd() * 0.5).toFixed(2)}" transform="rotate(${(rnd()*90).toFixed(0)} ${x.toFixed(0)} ${y.toFixed(0)})"/>`
    : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(s/2).toFixed(1)}" fill="none" stroke="${c}" stroke-width="${(2+rnd()*4).toFixed(1)}" opacity="0.6"/>`);
}
// Topología de red: nodos y enlaces
const nodes = Array.from({ length: 22 }, (_, i) => ({ x: 120 + rnd() * (W - 240), y: 170 + rnd() * (H - 330), i }));
for (const a of nodes) {
  const near = nodes.filter((b) => b !== a).sort((p, q) => Math.hypot(p.x-a.x,p.y-a.y) - Math.hypot(q.x-a.x,q.y-a.y)).slice(0, 2);
  for (const b of near) el.push(`<line x1="${a.x.toFixed(0)}" y1="${a.y.toFixed(0)}" x2="${b.x.toFixed(0)}" y2="${b.y.toFixed(0)}" stroke="#0b0e13" stroke-width="${(3+rnd()*5).toFixed(1)}"/>`);
}
for (const n of nodes) {
  const w = 54 + rnd() * 40, h = 34 + rnd() * 20;
  const fill = ['#0b0e13', '#1565c0', '#e65100', '#2e7d32'][n.i % 4];
  el.push(`<rect x="${(n.x - w/2).toFixed(0)}" y="${(n.y - h/2).toFixed(0)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}" rx="6" fill="${fill}"/>`);
  for (let k = 0; k < 4; k++) el.push(`<rect x="${(n.x - w/2 + 8 + k*11).toFixed(0)}" y="${(n.y - 5).toFixed(0)}" width="7" height="10" fill="#ffffff"/>`);
  el.push(`<text x="${n.x.toFixed(0)}" y="${(n.y + h/2 + 22).toFixed(0)}" font-family="Arial, sans-serif" font-size="18" font-weight="700" text-anchor="middle" fill="#0b0e13">${['SW','RT','FW','AP','SRV','NAS'][n.i % 6]}-${String(n.i+1).padStart(2,'0')}</text>`);
}
// Rack estilizado a la izquierda
el.push(`<rect x="70" y="180" width="230" height="560" fill="#0b0e13"/>`);
for (let r = 0; r < 9; r++) {
  el.push(`<rect x="88" y="${200 + r*58}" width="194" height="44" fill="${r%3===0?'#1565c0':'#37474f'}"/>`);
  for (let p = 0; p < 8; p++) if (rnd() > 0.25) el.push(`<rect x="${98 + p*22}" y="${212 + r*58}" width="14" height="${8+Math.floor(rnd()*14)}" fill="${rnd()>0.8?'#ff5252':'#69f0ae'}"/>`);
}
// Textos
el.push(`<text x="48" y="90" font-family="Arial Black, Arial, sans-serif" font-size="52" font-weight="900" fill="#ffffff">NetTwin</text>`);
el.push(`<text x="338" y="92" font-family="Arial Black, Arial, sans-serif" font-size="60" font-weight="900" fill="#1565c0">AR</text>`);
el.push(`<text x="460" y="86" font-family="Arial, sans-serif" font-size="26" fill="#0b0e13">MARCADOR DE RACK · RK-01 · DATA CENTER LAB</text>`);
el.push(`<text x="${W-400}" y="${H-52}" font-family="Arial, sans-serif" font-size="30" font-weight="700" fill="#ffffff">ESCANEA CON LA APP</text>`);
el.push(`<text x="70" y="${H-52}" font-family="Courier New, monospace" font-size="24" fill="#0b0e13">VLAN 10/20/30 · 10.0.0.0/24 · UPLINK SFP+ 10G · CAT6 T568B</text>`);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${el.join('')}</svg>`;
(async () => {
  await sharp(Buffer.from(svg)).png().toFile(path.join(out, 'rack-marker.png'));
  await sharp(Buffer.from(svg)).resize(480).jpeg({ quality: 80 }).toFile(path.join(out, 'rack-marker-thumb.jpg'));
  console.log('ok');
})();
